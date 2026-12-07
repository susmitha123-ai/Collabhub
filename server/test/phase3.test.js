import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import request from 'supertest';
import fs from 'node:fs/promises';
import path from 'node:path';

const mocks=vi.hoisted(()=>({latestCode:undefined,mail:vi.fn(async()=>{}),ocr:vi.fn(async()=> 'Recognized text from image'),file:undefined}));
process.env.JWT_SECRET='test-secret-longer-than-32-characters';process.env.OTP_HASH_SECRET='test-otp-secret';process.env.CLIENT_ORIGIN='http://localhost:5173';process.env.COOKIE_SECURE='false';process.env.NODE_ENV='test';
vi.mock('../src/services/email.js',()=>({sendOtpEmail:vi.fn(async(email,code)=>{mocks.latestCode=code}),sendActivityEmail:(...args)=>mocks.mail(...args)}));
vi.mock('../src/services/ocr.js',()=>({extractImageText:(...args)=>mocks.ocr(...args)}));
const {default:app}=await import('../src/app.js');
const {default:User}=await import('../src/models/User.js');
const {default:Project}=await import('../src/models/Project.js');
const {default:JoinRequest}=await import('../src/models/JoinRequest.js');
const {default:Task}=await import('../src/models/Task.js');
const {default:Notification}=await import('../src/models/Notification.js');
const {default:ProjectFile}=await import('../src/models/ProjectFile.js');
const {default:ResearchReference}=await import('../src/models/ResearchReference.js');
const {setMulterForTests,projectUploadLimits}=await import('../src/middleware/projectUpload.js');
const {inspectFile}=await import('../src/services/fileValidation.js');
const {fetchCrossrefWork,formatApa}=await import('../src/services/crossref.js');
const {emailUser}=await import('../src/services/emailNotifications.js');
const {scheduleDueReminderJob,sendDueTomorrowReminders}=await import('../src/jobs/dueReminderJob.js');

let mongo,baselineFiles=[];
const fakeMulter=options=>{fakeMulter.options=options;return {single:()=> (req,res,next)=>{if(mocks.file)req.file=mocks.file;next();}}};
fakeMulter.memoryStorage=()=>({memory:true});
setMulterForTests(fakeMulter);

async function account(email){
  const password='Password!123';await request(app).post('/auth/register').send({name:'Phase Three Tester',email,password}).expect(201);
  await request(app).post('/auth/login').send({email,password}).expect(200);
  const verified=await request(app).post('/auth/verify-otp').send({email,code:mocks.latestCode}).expect(200);
  const cookie=verified.headers['set-cookie'].map(x=>x.split(';')[0]).join('; ');
  const agent=Object.fromEntries(['get','post','put','delete'].map(method=>[method,url=>request(app)[method](url).set('Cookie',cookie)]));
  const csrf=verified.headers['set-cookie'].find(x=>x.startsWith('collabhub_csrf=')).split(';')[0].split('=')[1];
  return {email,password,agent,csrf,user:verified.body.user};
}
const unsafe=(user,method,url)=>user.agent[method](url).set('x-csrf-token',user.csrf);
async function project(owner){return (await unsafe(owner,'post','/projects').send({title:'Phase Three project',description:'A team project for testing file sharing and research tools.',teamSize:6,requiredSkills:['Research']})).body.project;}
const textUpload=(name='notes.txt',text='CollabHub shared project notes.')=>({originalname:name,mimetype:'text/plain',buffer:Buffer.from(text)});
const pngUpload=(name='chart.png')=>{const buffer=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(buffer);buffer.writeUInt32BE(13,8);buffer.write('IHDR',12);return {originalname:name,mimetype:'image/png',buffer};};
const crossrefRecord=(doi='10.5555/example')=>({message:{DOI:doi,title:['A useful research paper'],author:[{family:'Curie',given:'Marie'},{family:'Lovelace',given:'Ada'}],issued:{'date-parts':[[2024,3,1]]},'container-title':['Journal of Useful Work']}});

beforeAll(async()=>{mongo=await MongoMemoryServer.create();await mongoose.connect(mongo.getUri('collabhub_phase3_test'));await Promise.all([User.init(),Project.init(),JoinRequest.init(),Task.init(),Notification.init(),ProjectFile.init(),ResearchReference.init()]);const directory=path.resolve(process.cwd(),'server','private-uploads');baselineFiles=await fs.readdir(directory).catch(()=>[])});
afterAll(async()=>{await mongoose.disconnect();if(mongo)await mongo.stop();const directory=path.resolve(process.cwd(),'server','private-uploads');for(const name of await fs.readdir(directory).catch(()=>[]))if(!baselineFiles.includes(name))await fs.rm(path.join(directory,name),{force:true});});
beforeEach(async()=>{mocks.file=undefined;mocks.ocr.mockReset();mocks.ocr.mockResolvedValue('Recognized text from image');mocks.mail.mockReset();mocks.mail.mockResolvedValue(undefined);await Promise.all([User.deleteMany({}),Project.deleteMany({}),JoinRequest.deleteMany({}),Task.deleteMany({}),Notification.deleteMany({}),ProjectFile.deleteMany({}),ResearchReference.deleteMany({})]);});

describe('Phase 3 secure project files and OCR',()=>{
  it('uses a 10 MB Multer memory limit and validates supported content, extension, and path names',async()=>{
    expect(projectUploadLimits.fileSize).toBe(10*1024*1024);
    expect(inspectFile(Buffer.from('Subject,Value\nPlan,Share safely'),'records.csv')).toMatchObject({extension:'csv',contentType:'text/csv'});
    expect(()=>inspectFile(Buffer.from('plain text'),'fake.pdf')).toThrow(/contents do not match/);
    expect(()=>inspectFile(Buffer.from('safe'),'../private.txt')).toThrow(/path/);
    expect(()=>inspectFile(Buffer.from('data'),'payload.exe')).toThrow(/Allowed files/);
  });
  it('uploads, lists, downloads and deletes supported files only for project members',async()=>{
    const owner=await account('files-owner@example.com'),outsider=await account('files-outsider@example.com'),p=await project(owner);
    mocks.file=textUpload();
    const created=await unsafe(owner,'post',`/projects/${p._id}/files`).expect(201);
    expect(created.body.file).toMatchObject({originalName:'notes.txt',extension:'txt',contentType:'text/plain',size:Buffer.byteLength('CollabHub shared project notes.')});
    expect(created.body.file).not.toHaveProperty('storedName');expect(created.body.file.uploader.name).toBe('Phase Three Tester');
    const fileId=created.body.file._id;
    expect((await owner.agent.get(`/projects/${p._id}/files`)).body.files).toHaveLength(1);
    await outsider.agent.get(`/projects/${p._id}/files/${fileId}/download`).expect(403);
    await unsafe(outsider,'post',`/projects/${p._id}/files`).expect(403);
    await unsafe(outsider,'delete',`/projects/${p._id}/files/${fileId}`).expect(403);
    const download=await owner.agent.get(`/projects/${p._id}/files/${fileId}/download`).expect(200);
    expect(download.text).toBe('CollabHub shared project notes.');
    await unsafe(owner,'delete',`/projects/${p._id}/files/${fileId}`).expect(204);
    expect(await ProjectFile.countDocuments({project:p._id})).toBe(0);
  });
  it('rejects invalid file bodies, traversal names, and files over 10 MB',async()=>{
    const owner=await account('invalid-files@example.com'),p=await project(owner);
    mocks.file={originalname:'photo.png',mimetype:'image/png',buffer:Buffer.from('not an image')};
    await unsafe(owner,'post',`/projects/${p._id}/files`).expect(400);
    mocks.file=textUpload('../escape.txt');await unsafe(owner,'post',`/projects/${p._id}/files`).expect(400);
    mocks.file={...textUpload('large.txt','x'),buffer:Buffer.alloc(10*1024*1024+1,65)};
    await unsafe(owner,'post',`/projects/${p._id}/files`).expect(413);
    expect(await ProjectFile.countDocuments()).toBe(0);
  });
  it('runs OCR only on member-accessible images, saves text, searches it, and reports OCR failures',async()=>{
    const owner=await account('ocr-owner@example.com'),outsider=await account('ocr-outsider@example.com'),p=await project(owner);
    mocks.file=pngUpload();const upload=await unsafe(owner,'post',`/projects/${p._id}/files`).expect(201);const id=upload.body.file._id;
    const result=await unsafe(owner,'post',`/projects/${p._id}/files/${id}/ocr`).expect(200);expect(result.body.extractedText).toBe('Recognized text from image');
    expect((await ProjectFile.findById(id).select('+extractedText')).extractedText).toBe('Recognized text from image');
    expect((await owner.agent.get(`/projects/${p._id}/files/search`).query({q:'recognized'})).body.files).toHaveLength(1);
    await unsafe(outsider,'post',`/projects/${p._id}/files/${id}/ocr`).expect(403);
    mocks.file=textUpload('readme.txt');const textFile=await unsafe(owner,'post',`/projects/${p._id}/files`).expect(201);
    await unsafe(owner,'post',`/projects/${p._id}/files/${textFile.body.file._id}/ocr`).expect(400);
    mocks.ocr.mockRejectedValueOnce(new Error('worker failed'));
    await unsafe(owner,'post',`/projects/${p._id}/files/${id}/ocr`).expect(422);
    expect((await ProjectFile.findById(id)).ocrStatus).toBe('failed');
  });
});

describe('Phase 3 email notifications and reminders',()=>{
  it('generates join-request and task-assignment email events while keeping in-app notifications',async()=>{
    const owner=await account('mail-owner@example.com'),member=await account('mail-member@example.com'),p=await project(owner);
    const join=await unsafe(member,'post',`/projects/${p._id}/requests`).send({message:'I would like to help this team.'}).expect(201);
    expect(mocks.mail).toHaveBeenCalledWith(owner.email,'New CollabHub join request',expect.stringContaining('requested to join'));
    await unsafe(owner,'put',`/requests/${join.body.request._id}`).send({status:'accepted'}).expect(200);
    expect(mocks.mail).toHaveBeenCalledWith(member.email,'Your CollabHub request was accepted',expect.stringContaining('was accepted'));
    await unsafe(owner,'post',`/projects/${p._id}/tasks`).send({title:'Read the first draft',assignee:member.user.id,deadline:'2030-04-15'}).expect(201);
    expect(mocks.mail).toHaveBeenCalledWith(member.email,'A CollabHub task was assigned to you',expect.stringContaining('Read the first draft'));
    const applicant=await account('mail-rejected@example.com');const rejectedRequest=await unsafe(applicant,'post',`/projects/${p._id}/requests`).send({message:'I would also like to join this project.'}).expect(201);
    await unsafe(owner,'put',`/requests/${rejectedRequest.body.request._id}`).send({status:'rejected'}).expect(200);
    expect(mocks.mail).toHaveBeenCalledWith(applicant.email,'Your CollabHub request was rejected',expect.stringContaining('was rejected'));
    expect(await Notification.countDocuments({user:member.user.id})).toBeGreaterThan(0);
  });
  it('swallows delivery failures and keeps a single reminder per task and due date',async()=>{
    const owner=await account('reminder-owner@example.com'),p=await project(owner),mailError=vi.spyOn(console,'error').mockImplementation(()=>{});
    mocks.mail.mockRejectedValueOnce(new Error('private SMTP credentials must never be logged'));
    expect(await emailUser(owner.user.id,{event:'test',subject:'test',text:'test'})).toBe(false);
    expect(mailError).toHaveBeenCalled();mailError.mockRestore();
    mocks.mail.mockReset();mocks.mail.mockResolvedValue(undefined);
    mocks.mail.mockRejectedValueOnce(new Error('smtp unavailable'));
    const task=await Task.create({project:p._id,title:'Task due tomorrow',assignee:owner.user.id,createdBy:owner.user.id,deadline:new Date('2030-01-02T00:00:00.000Z')});
    const now=new Date('2030-01-01T10:00:00.000Z');
    await sendDueTomorrowReminders({now,timezone:'Asia/Kolkata'});
    await sendDueTomorrowReminders({now,timezone:'Asia/Kolkata'});
    expect(mocks.mail).toHaveBeenCalledTimes(1);
    expect(await Notification.countDocuments({user:owner.user.id,text:/due tomorrow/})).toBe(1);
    expect((await Task.findById(task._id).select('+reminderSentFor')).reminderSentFor).toEqual(new Date('2030-01-02T00:00:00.000Z'));
  });
  it('schedules a daily 8 AM job in the configured time zone',async()=>{
    const schedule=vi.fn((expression,handler,options)=>({expression,handler,options}));const cron={schedule},runner=vi.fn(async()=>{});
    const job=scheduleDueReminderJob(cron,runner,'Asia/Kolkata');
    expect(job.expression).toBe('0 8 * * *');expect(job.options).toMatchObject({timezone:'Asia/Kolkata',noOverlap:true});
    await job.handler();expect(runner).toHaveBeenCalledWith({timezone:'Asia/Kolkata'});
  });
});

describe('Phase 3 Crossref research references',()=>{
  it('validates a DOI, fetches Crossref metadata, and handles unavailable responses',async()=>{
    const good=await fetchCrossrefWork('https://doi.org/10.5555/example',async()=>({ok:true,status:200,json:async()=>crossrefRecord()}));
    expect(good).toMatchObject({doi:'10.5555/example',title:'A useful research paper',year:2024,journal:'Journal of Useful Work',authors:['Curie, Marie','Lovelace, Ada']});
    await expect(fetchCrossrefWork('not-a-doi',vi.fn())).rejects.toMatchObject({status:400});
    await expect(fetchCrossrefWork('10.5555/missing',async()=>({ok:false,status:404}))).rejects.toMatchObject({status:404});
    await expect(fetchCrossrefWork('10.5555/down',async()=>({ok:false,status:503}))).rejects.toMatchObject({status:502});
    expect(formatApa(good)).toContain('Curie, M.');expect(formatApa(good)).toContain('https://doi.org/10.5555/example');
  });
  it('creates, edits, lists, exports and deletes DOI references for team members',async()=>{
    const owner=await account('research-owner@example.com'),outsider=await account('research-outsider@example.com'),p=await project(owner);
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,status:200,json:async()=>crossrefRecord()})));
    await unsafe(outsider,'post',`/projects/${p._id}/references/lookup`).send({doi:'10.5555/example'}).expect(403);
    const lookup=await unsafe(owner,'post',`/projects/${p._id}/references/lookup`).send({doi:'10.5555/example'}).expect(200);
    expect(lookup.body.paper.title).toBe('A useful research paper');
    const created=await unsafe(owner,'post',`/projects/${p._id}/references`).send({doi:'10.5555/example',tags:['methods','review']}).expect(201);
    const id=created.body.reference._id;expect(created.body.reference.status).toBe('to_read');
    await unsafe(owner,'put',`/projects/${p._id}/references/${id}`).send({title:'Updated paper title',status:'reading',tags:['methods']}).expect(200);
    expect((await owner.agent.get(`/projects/${p._id}/references`)).body.references[0]).toMatchObject({title:'Updated paper title',status:'reading',tags:['methods']});
    const exported=await owner.agent.get(`/projects/${p._id}/references/export`).expect(200);expect(exported.text).toContain('Updated paper title');expect(exported.text).toContain('https://doi.org/10.5555/example');
    await unsafe(owner,'delete',`/projects/${p._id}/references/${id}`).expect(204);
    expect(await ResearchReference.countDocuments()).toBe(0);
    vi.unstubAllGlobals();
  });
});
