import { beforeAll,afterAll,beforeEach,describe,expect,it,vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

process.env.JWT_SECRET='test-secret-longer-than-32-characters';
process.env.OTP_HASH_SECRET='test-otp-secret';
process.env.CLIENT_ORIGIN='http://localhost:5173';
process.env.COOKIE_SECURE='false';
process.env.NODE_ENV='test';

let latestCode,latestResetCode;
const emailMockState=vi.hoisted(()=>({failPasswordReset:false}));
vi.mock('../src/services/email.js',()=>({sendOtpEmail:vi.fn(async(email,code,purpose)=>{if(purpose==='password-reset'){if(emailMockState.failPasswordReset)throw new Error('SMTP credential detail must not be returned');latestResetCode=code}else latestCode=code}),sendActivityEmail:vi.fn(async()=>{})}));
const {default:app}=await import('../src/app.js');
const {default:User}=await import('../src/models/User.js');
const {default:Project}=await import('../src/models/Project.js');
const {default:JoinRequest}=await import('../src/models/JoinRequest.js');
const {default:Task}=await import('../src/models/Task.js');
const {default:Notification}=await import('../src/models/Notification.js');
const {default:ProjectFile}=await import('../src/models/ProjectFile.js');
const {default:ResearchReference}=await import('../src/models/ResearchReference.js');
const {requireRole}=await import('../src/middleware/auth.js');
const {AppError}=await import('../src/middleware/errors.js');
let mongo;

async function account(email='person@example.com',password='Password!123') {
  await request(app).post('/auth/register').send({name:'Test Person',email,password}).expect(201);
  await request(app).post('/auth/login').send({email,password}).expect(200);
  const verified=await request(app).post('/auth/verify-otp').send({email,code:latestCode}).expect(200);
  const cookieHeader=verified.headers['set-cookie'].map(c=>c.split(';')[0]).join('; ');
  const agent=Object.fromEntries(['get','post','put','delete'].map(method=>[method,path=>request(app)[method](path).set('Cookie',cookieHeader)]));
  const csrf=verified.headers['set-cookie'].find(c=>c.startsWith('collabhub_csrf=')).split(';')[0].split('=')[1];
  return {email,password,agent,csrf,user:verified.body.user};
}
const unsafe=(agent,method,path,csrf)=>agent[method](path).set('x-csrf-token',csrf);

beforeAll(async()=>{mongo=await MongoMemoryServer.create();await mongoose.connect(mongo.getUri('collabhub_phase1_test'));await Promise.all([User.init(),Project.init(),JoinRequest.init(),Task.init(),Notification.init(),ProjectFile.init(),ResearchReference.init()]);});
afterAll(async()=>{await mongoose.disconnect();if(mongo)await mongo.stop();});
beforeEach(async()=>{emailMockState.failPasswordReset=false;await Promise.all([User.deleteMany({}),Project.deleteMany({}),JoinRequest.deleteMany({}),Task.deleteMany({}),Notification.deleteMany({}),ProjectFile.deleteMany({}),ResearchReference.deleteMany({})]);latestCode=undefined;latestResetCode=undefined;});

async function createProject(owner,{title='A project for collaboration',description='A useful project where people work together on an important idea.',teamSize=4,requiredSkills=['React'],status='open'}={}) {
  return (await unsafe(owner.agent,'post','/projects',owner.csrf).send({title,description,teamSize,requiredSkills,status})).body.project;
}

describe('authentication and authorization foundation',()=>{
  it('keeps reset email delivery failures non-enumerating and consumes reset grants atomically',async()=>{
    await request(app).post('/auth/register').send({name:'SMTP Failure',email:'smtp-failure@example.com',password:'Password!123'}).expect(201);
    emailMockState.failPasswordReset=true;
    const known=await request(app).post('/auth/forgot-password').send({email:'smtp-failure@example.com'}).expect(200);
    const unknown=await request(app).post('/auth/forgot-password').send({email:'smtp-absent@example.com'}).expect(200);
    expect(known.body.message).toBe(unknown.body.message);
    expect(JSON.stringify(known.body)).not.toMatch(/SMTP credential|\d{6}/);
    emailMockState.failPasswordReset=false;
    const user=await User.findOne({email:'smtp-failure@example.com'}).select('+passwordResetOtpLastSentAt');
    user.passwordResetOtpLastSentAt=new Date(Date.now()-61000);await user.save();
    await request(app).post('/auth/forgot-password').send({email:'smtp-failure@example.com'}).expect(200);
    const verified=await request(app).post('/auth/forgot-password/verify').send({email:'smtp-failure@example.com',code:latestResetCode}).expect(200);
    const attempts=await Promise.all([
      request(app).post('/auth/reset-password').send({resetToken:verified.body.resetToken,password:'Changed!456',confirmPassword:'Changed!456'}),
      request(app).post('/auth/reset-password').send({resetToken:verified.body.resetToken,password:'Changed!456',confirmPassword:'Changed!456'})
    ]);
    expect(attempts.map(result=>result.status).sort()).toEqual([200,400]);
  });
  it('changes an email only after verifying a fresh code sent to the new address',async()=>{
    const user=await account('change-before@example.com');
    const sent=await unsafe(user.agent,'post','/users/me/email-change',user.csrf).send({email:'  NEW-ADDRESS@example.com  '}).expect(200);
    expect(sent.body.email).toBe('*******ress@example.com');
    const pending=await User.findById(user.user.id).select('+pendingEmail +emailChangeOtpHash');
    expect(pending.email).toBe('change-before@example.com');expect(pending.pendingEmail).toBe('new-address@example.com');expect(pending.emailChangeOtpHash).not.toBe(latestCode);
    await unsafe(user.agent,'post','/users/me/email-change/verify',user.csrf).send({code:'111111'}).expect(401);
    await unsafe(user.agent,'post','/users/me/email-change/verify',user.csrf).send({code:latestCode}).expect(200);
    expect((await User.findById(user.user.id)).email).toBe('new-address@example.com');
    await user.agent.get('/users/me').expect(401);
    await request(app).post('/auth/register').send({name:'Duplicate',email:'new-address@example.com',password:'Password!123'}).expect(409);
  });
  it('does not allow an email change that is invalid or already registered',async()=>{
    const first=await account('change-first@example.com'),second=await account('change-second@example.com');
    await unsafe(first.agent,'post','/users/me/email-change',first.csrf).send({email:'broken'}).expect(400);
    await unsafe(first.agent,'post','/users/me/email-change',first.csrf).send({email:second.email}).expect(409);
    expect((await User.findById(first.user.id)).email).toBe('change-first@example.com');
  });
  it('registers with normalized unique email and hashes passwords',async()=>{
    await request(app).post('/auth/register').send({name:'Person One',email:'  PERSON@Example.COM ',password:'Password!123'}).expect(201);
    const stored=await User.findOne({email:'person@example.com'}).select('+passwordHash');
    expect(stored.passwordHash).not.toBe('Password!123');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(await request(app).post('/auth/register').send({name:'Person One',email:'person@example.com',password:'Password!123'}).then(r=>r.status)).toBe(409);
    expect((await request(app).post('/auth/register').send({name:'Person Two',email:'person@example.com',password:'Password!123'})).body.message).toBe('An account with this email already exists. Please log in instead.');
    const racing=await Promise.all([1,2].map(()=>request(app).post('/auth/register').send({name:'Race User',email:'race@example.com',password:'Password!123'})));
    expect(racing.map(r=>r.status).sort()).toEqual([201,409]);
  });
  it('rejects malformed email and weak passwords',async()=>{
    expect((await request(app).post('/auth/register').send({name:'Person',email:'wrong',password:'Password!123'})).status).toBe(400);
    expect((await request(app).post('/auth/register').send({name:'Person',email:'p@example.com',password:'weak'})).status).toBe(400);
    expect((await request(app).post('/auth/register').send({name:'Person',email:'bad..dot@example.com',password:'Password!123'})).status).toBe(400);
    expect((await request(app).post('/auth/register').send({name:'Person',email:'space@example.com',password:'Password !123'})).status).toBe(400);
    expect((await request(app).post('/auth/login').send({email:'not-an-email',password:'Password!123'})).status).toBe(400);
  });
  it('reports an unregistered login without sending an OTP and supports secure password resets',async()=>{
    const absent=await request(app).post('/auth/login').send({email:'missing@example.com',password:'Password!123'}).expect(404);
    expect(absent.body.message).toMatch(/No account is registered/);expect(latestCode).toBeUndefined();
    await request(app).post('/auth/register').send({name:'Reset User',email:'reset@example.com',password:'Password!123'}).expect(201);
    await request(app).post('/auth/forgot-password').send({email:'reset@example.com'}).expect(200);
    expect(latestResetCode).toMatch(/^\d{6}$/);
    expect((await User.findOne({email:'reset@example.com'}).select('+passwordResetOtpHash')).passwordResetOtpHash).not.toBe(latestResetCode);
    const verified=await request(app).post('/auth/forgot-password/verify').send({email:'reset@example.com',code:latestResetCode}).expect(200);
    expect(verified.body.resetToken).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
    await request(app).post('/auth/forgot-password/verify').send({email:'reset@example.com',code:latestResetCode}).expect(400);
    const old=await request(app).post('/auth/reset-password').send({resetToken:verified.body.resetToken,password:'Password!123',confirmPassword:'Password!123'}).expect(400);
    expect(old.body.message).toBe('This matches your old password. Try again with a new password');
    const changed=await request(app).post('/auth/reset-password').send({resetToken:verified.body.resetToken,password:'NewPassword!456',confirmPassword:'NewPassword!456'}).expect(200);
    expect(changed.body.message).toMatch(/successfully/);
    await request(app).post('/auth/login').send({email:'reset@example.com',password:'NewPassword!456'}).expect(200);
    await request(app).post('/auth/reset-password').send({resetToken:verified.body.resetToken,password:'OtherPassword!789',confirmPassword:'OtherPassword!789'}).expect(400);
  });
  it('keeps password reset non-enumerating, rate limits resend, caps attempts, and rejects reused codes',async()=>{
    const generic=await request(app).post('/auth/forgot-password').send({email:'absent@example.com'}).expect(200);expect(generic.body.message).toMatch(/If an account/);expect(latestResetCode).toBeUndefined();
    await request(app).post('/auth/register').send({name:'Reset OTP',email:'otp-reset@example.com',password:'Password!123'}).expect(201);
    await request(app).post('/auth/forgot-password').send({email:'otp-reset@example.com'}).expect(200);
    const initial=latestResetCode;await request(app).post('/auth/forgot-password/resend').send({email:'otp-reset@example.com'}).expect(200);expect(latestResetCode).toBe(initial);
    const stored=await User.findOne({email:'otp-reset@example.com'}).select('+passwordResetOtpLastSentAt +passwordResetOtpAttempts');stored.passwordResetOtpLastSentAt=new Date(Date.now()-61000);await stored.save();
    await request(app).post('/auth/forgot-password/resend').send({email:'otp-reset@example.com'}).expect(200);expect(latestResetCode).not.toBe(initial);
    const wrong=latestResetCode==='000000'?'000001':'000000';for(let i=0;i<5;i++)await request(app).post('/auth/forgot-password/verify').send({email:'otp-reset@example.com',code:wrong}).expect(i===4?429:401);
    await request(app).post('/auth/forgot-password/verify').send({email:'otp-reset@example.com',code:latestResetCode}).expect(400);
  });
  it('rejects expired password reset codes',async()=>{
    await request(app).post('/auth/register').send({name:'Expired Reset',email:'expired-reset@example.com',password:'Password!123'}).expect(201);
    await request(app).post('/auth/forgot-password').send({email:'expired-reset@example.com'}).expect(200);
    await User.updateOne({email:'expired-reset@example.com'},{$set:{passwordResetOtpExpiresAt:new Date(Date.now()-1)}});
    await request(app).post('/auth/forgot-password/verify').send({email:'expired-reset@example.com',code:latestResetCode}).expect(400);
  });
  it('rejects incorrect passwords and blocked accounts, and enforces role checks',async()=>{
    await request(app).post('/auth/register').send({name:'Blocked User',email:'blocked@example.com',password:'Password!123'}).expect(201);
    await request(app).post('/auth/login').send({email:'blocked@example.com',password:'incorrect'}).expect(401);
    await User.updateOne({email:'blocked@example.com'},{$set:{isBlocked:true}});
    await request(app).post('/auth/login').send({email:'blocked@example.com',password:'Password!123'}).expect(403);
    let roleError; requireRole('admin')({user:{role:'user'}},{},err=>{roleError=err;});
    expect(roleError).toBeInstanceOf(AppError); expect(roleError.status).toBe(403);
    let passed=false; requireRole('admin')({user:{role:'admin'}},{},()=>{passed=true;}); expect(passed).toBe(true);
  });
  it('requires password then a six digit email code and creates a masked JWT session',async()=>{
    const email='ravi@example.com',password='Password!123';
    await request(app).post('/auth/register').send({name:'Ravi Test',email,password}).expect(201);
    expect((await request(app).post('/auth/login').send({email,password})).body.email).toBe('****@example.com');
    const raw=latestCode; expect(raw).toMatch(/^\d{6}$/);
    const pending=await User.findOne({email}).select('+otpHash +otpExpiry');
    expect(pending.otpHash).not.toBe(raw); expect(pending.otpExpiry.getTime()).toBeGreaterThan(Date.now());
    const verified=await request(app).post('/auth/verify-otp').send({email,code:raw}).expect(200);
    expect(verified.body.user.email).toBe('****@example.com');
    expect(verified.headers['set-cookie'].some(c=>c.startsWith('collabhub_session='))).toBe(true);
    expect((await request(app).get('/users/me').set('Cookie',verified.headers['set-cookie'].map(c=>c.split(';')[0]).join('; '))).status).toBe(200);
    await request(app).post('/auth/verify-otp').send({email,code:'123'}).expect(400);
  });
  it('limits incorrect OTP attempts, expires codes, and applies resend cooldown',async()=>{
    const email='otp@example.com',password='Password!123';
    await request(app).post('/auth/register').send({name:'OTP User',email,password}).expect(201);
    await request(app).post('/auth/login').send({email,password}).expect(200);
    const sent=await request(app).post('/auth/login').send({email,password}).expect(429);
    expect(sent.body.message).toContain('wait');
    const user=await User.findOne({email}).select('+otpExpiry +otpAttempts +otpHash');
    user.otpExpiry=new Date(Date.now()-1000); await user.save();
    await request(app).post('/auth/verify-otp').send({email,code:latestCode}).expect(401);
    user.otpExpiry=new Date(Date.now()+300000);user.otpAttempts=0;await user.save();
    const wrongCode=latestCode==='000000'?'000001':'000000';
    for(let i=0;i<5;i++) await request(app).post('/auth/verify-otp').send({email,code:wrongCode}).expect(i===4?429:401);
    expect((await User.findOne({email}).select('+otpHash')).otpHash).toBeFalsy();
  });
  it('requires a session and a valid CSRF double-submit token for changes',async()=>{
    await request(app).get('/users/me').expect(401);
    const {agent,csrf}=await account();
    await agent.put('/users/me').send({bio:'A bio that should be rejected without the CSRF header.'}).expect(403);
    await unsafe(agent,'put','/users/me',csrf).send({email:'new@example.com'}).expect(400);
    await unsafe(agent,'put','/users/me',csrf).send({links:{github:'javascript:alert(1)'}}).expect(400);
    const updated=await unsafe(agent,'put','/users/me',csrf).send({bio:'Researcher interested in climate science.',skills:['React','Climate']}).expect(200);
    expect(updated.body.user.skills).toEqual(['React','Climate']);
    expect(updated.body.user.email).toBe('**rson@example.com');
  });
  it('clears both session cookies on logout',async()=>{
    const {agent,csrf}=await account();
    const result=await unsafe(agent,'post','/auth/logout',csrf).expect(204);
    expect(result.headers['set-cookie'].some(c=>c.startsWith('collabhub_session=;'))).toBe(true);
  });
  it('deletes a profile only after password confirmation',async()=>{
    const {agent,csrf}=await account('delete@example.com');
    await unsafe(agent,'delete','/users/me',csrf).send({password:'incorrect'}).expect(401);
    await unsafe(agent,'delete','/users/me',csrf).send({password:'Password!123'}).expect(200);
    expect(await User.countDocuments({email:'delete@example.com'})).toBe(0);
    await agent.get('/users/me').expect(401);
  });
});

describe('profile, project ownership, and discovery',()=>{
  it('returns a users own and collaboration projects with independent roles',async()=>{
    const owner=await account('portfolio-owner@example.com'),collabOwner=await account('portfolio-team@example.com');
    const owned=await createProject(owner,{title:'Owned portfolio project'});
    const shared=await createProject(collabOwner,{title:'Joined portfolio project'});
    await Project.updateOne({_id:shared._id},{$addToSet:{members:owner.user.id}});
    const rows=(await owner.agent.get('/projects/mine').expect(200)).body.projects;
    expect(rows.find(p=>String(p._id)===String(owned._id)).role).toBe('owner');
    expect(rows.find(p=>String(p._id)===String(shared._id)).role).toBe('member');
    expect(rows).toHaveLength(2);
  });
  it('allows only project owners or admins to delete and removes all dependent project data',async()=>{
    const owner=await account('project-delete-owner@example.com'),outsider=await account('project-delete-outsider@example.com');
    const project=await createProject(owner,{title:'Delete all related workspace data'});
    const requestDoc=await JoinRequest.create({project:project._id,applicant:outsider.user.id,message:'Please let me join the project.'});
    const task=await Task.create({project:project._id,title:'Task to clean up',assignee:owner.user.id,createdBy:owner.user.id});
    const file=await ProjectFile.create({project:project._id,storedName:'a1b2c3-private.txt',originalName:'notes.txt',contentType:'text/plain',extension:'txt',size:10,uploader:owner.user.id});
    const reference=await ResearchReference.create({project:project._id,doi:'10.1000/delete-project',title:'A saved research reference',addedBy:owner.user.id});
    const ChatMessage=(await import('../src/models/ChatMessage.js')).default;
    const message=await ChatMessage.create({project:project._id,sender:owner.user.id,text:'Private project conversation'});
    const projectLink='/projects/'+project._id+'/workspace';
    await Notification.create({user:outsider.user.id,text:'Project update',link:projectLink});
    await unsafe(outsider.agent,'delete','/projects/'+project._id,outsider.csrf).expect(403);
    expect(await Project.exists({_id:project._id})).toBeTruthy();
    const deleted=await owner.agent.delete('/projects/'+project._id).set('x-csrf-token',owner.csrf).expect(200);
    expect(deleted.body.message).toMatch(/related workspace data/);
    expect(await Project.exists({_id:project._id})).toBeFalsy();
    expect(await Promise.all([Task.exists({_id:task._id}),JoinRequest.exists({_id:requestDoc._id}),ProjectFile.exists({_id:file._id}),ResearchReference.exists({_id:reference._id}),Notification.exists({link:projectLink}),ChatMessage.exists({_id:message._id})])).toEqual([null,null,null,null,null,null]);
    expect((await owner.agent.get('/projects/mine').expect(200)).body.projects).toHaveLength(0);
  });
  it('ignores legacy profile picture URLs and still saves valid GitHub and LinkedIn links',async()=>{
    const person=await account('avatar-profile@example.com');
    const saved=await unsafe(person.agent,'put','/users/me',person.csrf).send({avatarUrl:'https://images.example.com/avatar.png',links:{github:'https://github.com/susmi',linkedin:'https://www.linkedin.com/in/susmi'}}).expect(200);
    expect(saved.body.user.avatarUrl).toBeUndefined();
    expect(saved.body.user.links).toMatchObject({github:'https://github.com/susmi',linkedin:'https://www.linkedin.com/in/susmi'});
    const ignored=await unsafe(person.agent,'put','/users/me',person.csrf).send({avatarUrl:'javascript:alert(1)',bio:'Still able to update the rest of my profile.'}).expect(200);
    expect(ignored.body.user.avatarUrl).toBeUndefined();expect(ignored.body.user.bio).toBe('Still able to update the rest of my profile.');
    await unsafe(person.agent,'put','/users/me',person.csrf).send({links:{github:'https://github.com.evil.test/user'}}).expect(400);
  });
  it('creates, lists, searches, filters, recommends, edits, and closes projects',async()=>{
    const {agent,csrf}=await account('owner@example.com');
    await unsafe(agent,'put','/users/me',csrf).send({skills:['React','Node']}).expect(200);
    const created=await unsafe(agent,'post','/projects',csrf).send({title:'Community garden map',description:'Build a shared map for local community gardens and volunteers.',requiredSkills:['React','Node'],domain:'Climate',teamSize:4}).expect(201);
    const id=created.body.project._id;
    expect((await agent.get('/projects').query({search:'community',skill:'React',domain:'Climate'})).body.projects).toHaveLength(1);
    expect((await agent.get('/projects/recommended')).body.projects).toHaveLength(0);
    await unsafe(agent,'put',`/projects/${id}`,csrf).send({title:'Community garden atlas'}).expect(200);
    await unsafe(agent,'post',`/projects/${id}/close`,csrf).expect(200);
    expect((await Project.findById(id)).status).toBe('closed');
  });
  it('rejects invalid project input and blocks non-owners from editing',async()=>{
    const owner=await account('owner2@example.com'),other=await account('other@example.com');
    await unsafe(owner.agent,'post','/projects',owner.csrf).send({title:'x',description:'tiny',teamSize:0}).expect(400);
    const project=(await unsafe(owner.agent,'post','/projects',owner.csrf).send({title:'Long form study',description:'A study to understand barriers to open science.',teamSize:3,requiredSkills:['Research']})).body.project;
    await unsafe(other.agent,'put',`/projects/${project._id}`,other.csrf).send({title:'Hijacked project'}).expect(403);
    await owner.agent.get(`/projects/${new mongoose.Types.ObjectId()}`).expect(404);
  });
});

describe('Phase 2 recommendations, join requests, workspace tasks, and notifications',()=>{
  it('ranks unique case-insensitive skill overlaps and handles empty or unmatched requirements',async()=>{
    const owner=await account('recommend-owner@example.com');
    const member=await account('recommend-member@example.com');
    await unsafe(member.agent,'put','/users/me',member.csrf).send({skills:['React','NODE','React']}).expect(200);
    await createProject(owner,{title:'Perfect skill match',requiredSkills:['react','Node','REACT']});
    await createProject(owner,{title:'Partial skill match',requiredSkills:['React','Python']});
    await createProject(owner,{title:'No skill overlap',requiredSkills:['Rust']});
    await createProject(owner,{title:'No required skills',requiredSkills:[]});
    const closed=await createProject(owner,{title:'Closed recommendation',requiredSkills:['React']});
    await unsafe(owner.agent,'put',`/projects/${closed._id}`,owner.csrf).send({status:'closed'}).expect(200);
    const joined=await createProject(member,{title:'Already on this project',requiredSkills:['React']});
    const response=await member.agent.get('/projects/recommended').expect(200);
    expect(response.body.projects.slice(0,2).map(p=>p.title)).toEqual(['Perfect skill match','Partial skill match']);
    expect(response.body.projects[0]).toMatchObject({matchScore:1,matchPercent:100,matchingSkills:['react','Node']});
    expect(response.body.projects[1]).toMatchObject({matchScore:0.5,matchPercent:50,matchingSkills:['React']});
    expect(response.body.projects.slice(2).map(p=>p.matchPercent)).toEqual([0,0]);
    expect(response.body.projects.slice(2).every(p=>p.matchingSkills.length===0)).toBe(true);
    expect(response.body.projects.some(p=>String(p._id)===String(joined._id))).toBe(false);
  });

  it('prevents duplicate pending requests and allows only the project owner to reject',async()=>{
    const owner=await account('join-owner@example.com'),applicant=await account('join-applicant@example.com'),outsider=await account('join-outsider@example.com');
    const project=await createProject(owner);
    const selfRequest=await JoinRequest.create({project:project._id,applicant:owner.user.id,message:'I request to join my own project.'});
    await unsafe(owner.agent,'put',`/requests/${selfRequest._id}`,owner.csrf).send({status:'accepted'}).expect(403);
    await JoinRequest.deleteOne({_id:selfRequest._id});
    const created=await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'I have relevant research experience.'}).expect(201);
    await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'Please add a second pending request.'}).expect(409);
    const incoming=await owner.agent.get(`/projects/${project._id}/requests`).expect(200);
    expect(incoming.body.requests).toHaveLength(1);
    await unsafe(outsider.agent,'put',`/requests/${created.body.request._id}`,outsider.csrf).send({status:'rejected'}).expect(403);
    const rejected=await unsafe(owner.agent,'put',`/requests/${created.body.request._id}`,owner.csrf).send({status:'rejected'}).expect(200);
    expect(rejected.body.request.status).toBe('rejected');
    expect(await Notification.exists({user:applicant.user.id,text:/was rejected/})).toBeTruthy();
    await unsafe(owner.agent,'put',`/requests/${created.body.request._id}`,owner.csrf).send({status:'accepted'}).expect(409);
    expect((await Project.findById(project._id)).members).toHaveLength(1);
    expect((await applicant.agent.get('/requests/me')).body.requests[0].status).toBe('rejected');
  });

  it('accepts a request, forms the team, notifies both sides, and supports marking notifications read',async()=>{
    const owner=await account('accept-owner@example.com'),applicant=await account('accept-applicant@example.com');
    const project=await createProject(owner);
    const created=await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'I can help build and test this idea.'}).expect(201);
    expect((await Notification.find({user:owner.user.id})).map(n=>n.text)).toEqual([expect.stringContaining('requested to join')]);
    const accepted=await unsafe(owner.agent,'put',`/requests/${created.body.request._id}`,owner.csrf).send({status:'accepted'}).expect(200);
    expect(accepted.body.request.status).toBe('accepted');
    expect((await Project.findById(project._id)).members.map(String)).toContain(String(applicant.user.id));
    expect((await applicant.agent.get('/requests/me')).body.requests[0].status).toBe('accepted');
    const inbox=await applicant.agent.get('/notifications').expect(200);
    expect(inbox.body.unreadCount).toBe(1);expect(inbox.body.notifications[0].text).toContain('was accepted');
    await unsafe(applicant.agent,'put',`/notifications/${inbox.body.notifications[0]._id}/read`,applicant.csrf).expect(200);
    expect((await applicant.agent.get('/notifications/unread-count')).body.unreadCount).toBe(0);
    await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'I am already a member.'}).expect(409);
  });

  it('blocks join requests on closed projects and rejects accepted membership after closure',async()=>{
    const owner=await account('closed-owner@example.com'),applicant=await account('closed-applicant@example.com');
    const project=await createProject(owner);
    const created=await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'I would like to contribute.'}).expect(201);
    await unsafe(owner.agent,'put',`/projects/${project._id}`,owner.csrf).send({status:'closed'}).expect(200);
    await unsafe(owner.agent,'put',`/requests/${created.body.request._id}`,owner.csrf).send({status:'accepted'}).expect(409);
    await unsafe(applicant.agent,'post',`/projects/${project._id}/requests`,applicant.csrf).send({message:'Request to closed work.'}).expect(409);
    expect((await Project.findById(project._id)).members).toHaveLength(1);
  });

  it('enforces team capacity atomically when multiple owners accept at once',async()=>{
    const owner=await account('capacity-owner@example.com'),first=await account('capacity-first@example.com'),second=await account('capacity-second@example.com');
    const project=await createProject(owner,{teamSize:2});
    const r1=await unsafe(first.agent,'post',`/projects/${project._id}/requests`,first.csrf).send({message:'I can contribute to this project.'}).expect(201);
    const r2=await unsafe(second.agent,'post',`/projects/${project._id}/requests`,second.csrf).send({message:'I would be glad to contribute.'}).expect(201);
    const outcomes=await Promise.all([r1.body.request._id,r2.body.request._id].map(id=>unsafe(owner.agent,'put',`/requests/${id}`,owner.csrf).send({status:'accepted'})));
    expect(outcomes.map(x=>x.status).sort()).toEqual([200,409]);
    const final=await Project.findById(project._id);expect(final.members).toHaveLength(2);
    expect((await JoinRequest.countDocuments({project:project._id,status:'accepted'}))).toBe(1);
  });

  it('creates and assigns tasks, lets assignees update them, and notifies the assignee and owner',async()=>{
    const owner=await account('task-owner@example.com'),member=await account('task-member@example.com'),outsider=await account('task-outsider@example.com');
    const project=await createProject(owner);
    const join=await unsafe(member.agent,'post',`/projects/${project._id}/requests`,member.csrf).send({message:'I would like to help with this work.'}).expect(201);
    await unsafe(owner.agent,'put',`/requests/${join.body.request._id}`,owner.csrf).send({status:'accepted'}).expect(200);
    const created=await unsafe(owner.agent,'post',`/projects/${project._id}/tasks`,owner.csrf).send({title:'Review the initial findings',description:'Read the notes and list open questions.',assignee:member.user.id,deadline:'2030-04-15'}).expect(201);
    const task=created.body.task;
    expect(task).toMatchObject({status:'todo',title:'Review the initial findings'});
    expect(await Notification.exists({user:member.user.id,text:/assigned/})).toBeTruthy();
    await unsafe(member.agent,'put',`/projects/${project._id}/tasks/${task._id}`,member.csrf).send({status:'doing'}).expect(200);
    expect((await Task.findById(task._id)).status).toBe('doing');
    expect((await Notification.find({user:owner.user.id})).some(n=>n.text.includes('moved to doing'))).toBe(true);
    await unsafe(member.agent,'put',`/projects/${project._id}/tasks/${task._id}`,member.csrf).send({status:'finished'}).expect(400);
    await unsafe(member.agent,'put',`/projects/${project._id}/tasks/${task._id}`,member.csrf).send({assignee:outsider.user.id}).expect(403);
    await unsafe(outsider.agent,'get',`/projects/${project._id}/tasks`,outsider.csrf).expect(403);
    await unsafe(outsider.agent,'post',`/projects/${project._id}/tasks`,outsider.csrf).send({title:'Outsider task',assignee:outsider.user.id}).expect(403);
    const listed=await member.agent.get(`/projects/${project._id}/tasks`).expect(200);
    expect(listed.body.tasks[0].assignee.name).toBe('Test Person');
  });

  it('rejects invalid task data and invalid task assignees',async()=>{
    const owner=await account('task-invalid-owner@example.com'),member=await account('task-invalid-member@example.com');
    const project=await createProject(owner);
    await unsafe(owner.agent,'post',`/projects/${project._id}/tasks`,owner.csrf).send({title:'x',assignee:owner.user.id}).expect(400);
    await unsafe(owner.agent,'post',`/projects/${project._id}/tasks`,owner.csrf).send({title:'Valid task title',status:'waiting',assignee:owner.user.id}).expect(400);
    await unsafe(owner.agent,'post',`/projects/${project._id}/tasks`,owner.csrf).send({title:'Valid task title',assignee:member.user.id}).expect(400);
    expect(await Task.countDocuments({project:project._id})).toBe(0);
  });
});
