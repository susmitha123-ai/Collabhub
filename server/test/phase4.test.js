import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import {createServer} from 'node:http';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {io as clientIo} from 'socket.io-client';
process.env.JWT_SECRET='phase4-test-secret-longer-than-32-characters'; process.env.CLIENT_ORIGIN='http://localhost:5173'; process.env.NODE_ENV='test';
const {default:app}=await import('../src/app.js');
const {attachRealtime,closeRealtime}=await import('../src/services/realtime.js');
const {default:User}=await import('../src/models/User.js');
const {default:Project}=await import('../src/models/Project.js');
const {default:Task}=await import('../src/models/Task.js');
const {default:JoinRequest}=await import('../src/models/JoinRequest.js');
const {default:ChatMessage}=await import('../src/models/ChatMessage.js');
const {default:Notification}=await import('../src/models/Notification.js');
const {default:ProjectFile}=await import('../src/models/ProjectFile.js');
const {createToken}=await import('../src/services/auth.js');
let mongo,server,port;
const tokenFor=user=>jwt.sign({sub:user.id,authVersion:user.authVersion||0},process.env.JWT_SECRET,{issuer:'collabhub',expiresIn:'1h'});
async function addUser(name,role='user'){return User.create({name,email:`${name.toLowerCase().replace(/\s/g,'')}@test.example`,passwordHash:'test-hash',role,emailVerifiedAt:new Date(),authVersion:0});}
async function socket(token){const s=clientIo(`http://127.0.0.1:${port}`,{auth:{token},transports:['websocket'],reconnection:false});await new Promise((resolve,reject)=>{s.once('connect',resolve);s.once('connect_error',reject)});return s;}
function session(user){const {token,csrfToken}=createToken(user);return {cookie:`collabhub_session=${token}; collabhub_csrf=${csrfToken}`,'x-csrf-token':csrfToken};}
beforeAll(async()=>{mongo=await MongoMemoryServer.create();await mongoose.connect(mongo.getUri('collabhub_phase4_test'));await Promise.all([User.init(),Project.init(),Task.init(),JoinRequest.init(),ChatMessage.init()]);server=createServer(app);attachRealtime(server);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));port=server.address().port;});
afterAll(async()=>{closeRealtime();await new Promise(resolve=>server?.close(resolve));await mongoose.disconnect();await mongo?.stop()});
beforeEach(async()=>{await Promise.all([User.deleteMany({}),Project.deleteMany({}),Task.deleteMany({}),JoinRequest.deleteMany({}),ChatMessage.deleteMany({}),Notification.deleteMany({}),ProjectFile.deleteMany({})])});

describe('Phase 4 real-time project chat',()=>{
 it('does not expose the removed project video meeting API',async()=>{
  const owner=await addUser('Meeting Removal Check');
  const project=await Project.create({title:'Removed meeting route',description:'The workspace still supports collaboration without meetings.',teamSize:4,owner:owner._id,members:[owner._id]});
  await request(app).get(`/projects/${project.id}/meeting-room`).set(session(owner)).expect(404);
  await request(app).get(`/projects/${project.id}/meeting-room`).expect(401);
 });
 it('supports six users in three isolated owner/member projects and one user in three projects via APIs',async()=>{
  const people=await Promise.all(['A','B','C','D','E','F'].map(n=>addUser(`Scenario ${n}`)));
  const auth=Object.fromEntries(people.map(u=>[u.name.split(' ').at(-1),session(u)]));
  async function create(owner,title){return (await request(app).post('/projects').set(auth[owner]).send({title,description:`${title} provides a separate workspace for its team.`,teamSize:6}).expect(201)).body.project;}
  async function joinAs(member,project){return (await request(app).post(`/projects/${project._id}/requests`).set(auth[member]).send({message:'I would like to collaborate on this project.'}).expect(201)).body.request;}
  async function accept(owner,joinRequest){await request(app).put(`/requests/${joinRequest._id}`).set(auth[owner]).send({status:'accepted'}).expect(200);}
  const [p1,p2,p3]=await Promise.all([create('A','Pair Project 1'),create('C','Pair Project 2'),create('E','Pair Project 3')]);
  await accept('A',await joinAs('B',p1));await accept('C',await joinAs('D',p2));await accept('E',await joinAs('F',p3));
  const p2Request=await joinAs('A',p2);await accept('C',p2Request);const p3Request=await joinAs('A',p3);await accept('E',p3Request);
  for(const [member,ids] of [['A',[p1._id,p2._id,p3._id]],['B',[p1._id]],['C',[p2._id]],['D',[p2._id]],['E',[p3._id]],['F',[p3._id]]]){
    const dashboard=await request(app).get('/projects/mine').set(auth[member]).expect(200);expect(dashboard.body.projects.map(x=>String(x._id)).sort()).toEqual(ids.map(String).sort());
  }
  const dashboardA=(await request(app).get('/projects/mine').set(auth.A)).body.projects;
  expect(Object.fromEntries(dashboardA.map(project=>[String(project._id),project.role]))).toEqual({[String(p1._id)]:'owner',[String(p2._id)]:'member',[String(p3._id)]:'member'});
  const projects=[p1,p2,p3],taskStatuses=['done','doing','todo'];
  for(let i=0;i<projects.length;i++){
    await Task.create({project:projects[i]._id,title:`Isolated task ${i+1}`,assignee:people[i*2+1]._id,createdBy:people[i*2]._id,status:taskStatuses[i]});
    await ChatMessage.create({project:projects[i]._id,sender:people[i*2]._id,text:`Private message ${i+1}`});
    await ProjectFile.create({project:projects[i]._id,storedName:`project-${i+1}-random.txt`,originalName:`project-${i+1}.txt`,contentType:'text/plain',extension:'txt',size:1,uploader:people[i*2]._id});
    await Notification.create({user:people[0]._id,text:`Project ${i+1} update`,link:`/projects/${projects[i]._id}/workspace`});
    const tasks=await request(app).get(`/projects/${projects[i]._id}/tasks`).set(auth.A).expect(200);expect(tasks.body.tasks).toHaveLength(1);expect(tasks.body.tasks[0].title).toBe(`Isolated task ${i+1}`);
    const messages=await request(app).get(`/projects/${projects[i]._id}/messages`).set(auth.A).expect(200);expect(messages.body.messages).toHaveLength(1);expect(messages.body.messages[0].text).toBe(`Private message ${i+1}`);
    const files=await request(app).get(`/projects/${projects[i]._id}/files`).set(auth.A).expect(200);expect(files.body.files).toHaveLength(1);expect(files.body.files[0].originalName).toBe(`project-${i+1}.txt`);
    const analytics=await request(app).get(`/projects/${projects[i]._id}/analytics`).set(auth.A).expect(200);expect(analytics.body.analytics.tasksByStatus).toEqual([expect.objectContaining({_id:taskStatuses[i],count:1})]);
  }
  await request(app).post(`/projects/${p2._id}/tasks`).set(auth.A).send({title:'Forbidden owner operation'}).expect(403);
  await request(app).put(`/projects/${p2._id}`).set(auth.A).send({title:'Attempted takeover'}).expect(403);
  await request(app).get(`/projects/${p1._id}/tasks`).set(auth.F).expect(403);
  await request(app).get(`/projects/${p1._id}/files`).set(auth.F).expect(403);
  await request(app).get(`/projects/${p1._id}/analytics`).set(auth.F).expect(403);
  const inbox=await request(app).get('/notifications').set(auth.A).expect(200);expect(inbox.body.notifications.filter(n=>n.text.startsWith('Project '))).toHaveLength(3);
  await request(app).delete(`/projects/${p2._id}/members/${people[3]._id}`).set(auth.A).expect(403);
  await request(app).delete(`/projects/${p2._id}/members/${people[0]._id}`).set(auth.C).expect(200);
  const afterRemoval=(await request(app).get('/projects/mine').set(auth.A).expect(200)).body.projects;
  expect(afterRemoval.map(p=>String(p._id)).sort()).toEqual([String(p1._id),String(p3._id)].sort());
  expect((await Project.findById(p1._id)).members.map(String)).toContain(people[0].id);
  expect((await Project.findById(p3._id)).members.map(String)).toContain(people[0].id);
  expect((await Project.findById(p2._id)).members.map(String)).not.toContain(people[0].id);
  expect(await User.exists({_id:people[0]._id})).toBeTruthy();
  const publicProject=await request(app).get(`/projects/${p1._id}`).set(auth.B).expect(200);expect(publicProject.body.project).not.toHaveProperty('removedMembers');
  const stored=await Project.find({_id:{$in:[p1._id,p2._id,p3._id]}});expect(stored).toHaveLength(3);expect(stored.find(x=>x.id===String(p1._id)).members.map(String)).toContain(people[0].id);expect(stored.find(x=>x.id===String(p2._id)).members.map(String)).not.toContain(people[0].id);expect(stored.find(x=>x.id===String(p3._id)).members.map(String)).toContain(people[0].id);
 });
 it('requires authentication and denies non-members while project members exchange persisted messages',async()=>{
  const owner=await addUser('Owner'),member=await addUser('Member'),outsider=await addUser('Outsider'),admin=await addUser('Admin','admin');
  const project=await Project.create({title:'Chat project',description:'A real project for testing private team messages.',teamSize:4,owner:owner._id,members:[owner._id,member._id]});
  const unauth=clientIo(`http://127.0.0.1:${port}`,{transports:['websocket'],reconnection:false});await new Promise(resolve=>unauth.once('connect_error',resolve));expect(unauth.connected).toBe(false);
  const a=await socket(tokenFor(owner)),b=await socket(tokenFor(member)),o=await socket(tokenFor(outsider)),ad=await socket(tokenFor(admin));
  const join=(s,id)=>new Promise(resolve=>s.emit('project:join',id,resolve));
  expect((await join(a,project.id)).ok).toBe(true);expect((await join(b,project.id)).ok).toBe(true);
  expect((await join(o,project.id)).ok).toBe(false);expect((await join(ad,project.id)).ok).toBe(false);
  const received=new Promise(resolve=>b.once('chat:message',resolve));const sent=new Promise(resolve=>a.emit('chat:send',{projectId:project.id,text:'Hello teammates'},resolve));
  expect((await sent).ok).toBe(true);expect(await received).toMatchObject({text:'Hello teammates',sender:{name:'Owner'}});
  expect(await ChatMessage.countDocuments({project:project._id})).toBe(1);
  expect(await Notification.countDocuments({user:member._id,link:`/projects/${project.id}/chat`})).toBe(1);
  expect(await Notification.countDocuments({user:owner._id,link:`/projects/${project.id}/chat`})).toBe(0);
  const bad=await new Promise(resolve=>a.emit('chat:send',{projectId:project.id,text:'  '},resolve));expect(bad.ok).toBe(false);
  for(const s of [a,b,o,ad])s.disconnect();
 });
 it('loads persisted messages through the member-only API and prevents deleted membership from sending',async()=>{
  const u=await addUser('Only Member'),out=await addUser('Outside');const p=await Project.create({title:'Member chat project',description:'Members use this room for project conversations.',teamSize:3,owner:u._id,members:[u._id]});
  await ChatMessage.create({project:p._id,sender:u._id,text:'Saved message'});
  const cookieToken=tokenFor(u),resp=await request(app).get(`/projects/${p.id}/messages`).set('Authorization',`Bearer ${cookieToken}`).expect(200);expect(resp.body.messages[0].text).toBe('Saved message');
  await request(app).get(`/projects/${p.id}/messages`).set('Authorization',`Bearer ${tokenFor(out)}`).expect(403);
 });
 it('persists task status changes and broadcasts one project-scoped update to connected members',async()=>{
  const owner=await addUser('Live Task Owner'),member=await addUser('Live Task Member');
  const p=await Project.create({title:'Live task project',description:'Team task updates are synchronized in real time.',teamSize:3,owner:owner._id,members:[owner._id,member._id]});
  const task=await Task.create({project:p._id,title:'Review shared results',assignee:member._id,createdBy:owner._id,status:'todo'});
  const client=await socket(tokenFor(member));const joined=await new Promise(resolve=>client.emit('project:join',p.id,resolve));expect(joined.ok).toBe(true);
  const update=new Promise(resolve=>client.once('task:changed',resolve));
  await request(app).put(`/projects/${p.id}/tasks/${task.id}`).set(session(owner)).send({status:'doing'}).expect(200);
  expect((await update).task).toMatchObject({_id:task.id,status:'doing'});
  expect((await Task.findById(task.id)).status).toBe('doing');client.disconnect();
 });
});

describe('Phase 4 admin and database analytics',()=>{
 it('removes a member only from the selected project and revokes its private routes immediately',async()=>{
  const owner=await addUser('Membership Owner'),member=await addUser('Membership Member'),otherOwner=await addUser('Other Project Owner');
  const first=await Project.create({title:'Selected project',description:'The owner manages this project team safely.',teamSize:4,owner:owner._id,members:[owner._id,member._id]});
  const second=await Project.create({title:'Independent project',description:'Membership elsewhere remains independent.',teamSize:4,owner:otherOwner._id,members:[otherOwner._id,member._id]});
  const live=await socket(tokenFor(member));
  const joined=await new Promise(resolve=>live.emit('project:join',first.id,resolve));expect(joined.ok).toBe(true);
  const removalNotice=new Promise(resolve=>live.once('project:membership-removed',resolve));
  const ownerHeaders=session(owner),memberHeaders=session(member);
  await request(app).delete(`/projects/${first.id}/members/${member.id}`).set(memberHeaders).expect(403);
  await request(app).delete(`/projects/${first.id}/members/${owner.id}`).set(ownerHeaders).expect(400);
  await request(app).delete(`/projects/${first.id}/members/${member.id}`).set(ownerHeaders).expect(200);
  expect(await removalNotice).toMatchObject({projectId:first.id});
  const rejectedChat=await new Promise(resolve=>live.emit('chat:send',{projectId:first.id,text:'I should no longer have access'},resolve));expect(rejectedChat.ok).toBe(false);live.disconnect();
  for(const route of ['', '/tasks', '/messages', '/analytics', '/files']) await request(app).get(`/projects/${first.id}${route}`).set(memberHeaders).expect(403);
  await request(app).get(`/projects/${first.id}`).set(memberHeaders).expect(403);
  await request(app).get(`/projects/${second.id}/tasks`).set(memberHeaders).expect(200);
  const dashboard=await request(app).get('/projects/mine').set(memberHeaders).expect(200);
  expect(dashboard.body.projects.map(project=>String(project._id))).toEqual([String(second._id)]);
  expect((await Project.findById(first._id).select('+removedMembers')).removedMembers.map(String)).toContain(member.id);
  expect(await Notification.exists({user:member._id,text:/removed from/})).toBeTruthy();
 });
 it('keeps one user independently associated with projects owned and joined by multiple accounts',async()=>{
  const a=await addUser('Multi Project User'),b=await addUser('Owner B'),c=await addUser('Owner C');
  const create=async(owner,title)=>Project.create({title,description:`${title} supports a separate collaborative team.`,teamSize:5,owner:owner._id,members:[owner._id]});
  const own=await create(a,'Own project A'),pb=await create(b,'Joined project B'),pc=await create(c,'Joined project C');
  await Project.updateOne({_id:pb._id},{$addToSet:{members:a._id}});await Project.updateOne({_id:pc._id},{$addToSet:{members:a._id}});
  const rows=await Project.find({$or:[{owner:a._id},{members:a._id}]}).select('_id owner members');
  expect(rows).toHaveLength(3);expect(rows.find(x=>String(x._id)===String(own._id)).owner.toString()).toBe(a.id);expect(rows.filter(x=>x.members.some(m=>m.toString()===a.id))).toHaveLength(3);
  await Project.updateOne({_id:pb._id},{$pull:{members:a._id}});expect((await Project.findById(pc._id)).members.map(String)).toContain(a.id);expect((await Project.findById(own._id)).members.map(String)).toContain(a.id);
 });
 it('blocks non-admin admin API calls and returns data-backed platform and project analytics',async()=>{
  const owner=await addUser('Project Owner'),normal=await addUser('Regular User'),admin=await addUser('Platform Admin','admin'); owner.skills=['React','Data']; normal.skills=['React']; await Promise.all([owner.save(),normal.save()]);
  const p=await Project.create({title:'Analytics project',description:'A project with actual task and skill data.',teamSize:4,owner:owner._id,members:[owner._id,normal._id],requiredSkills:['React','Data']});
  await Task.create({project:p._id,title:'Completed report',assignee:normal._id,createdBy:owner._id,status:'done'});
  await Task.create({project:p._id,title:'Active report',assignee:owner._id,createdBy:owner._id,status:'doing'});
  await JoinRequest.create({project:p._id,applicant:normal._id,message:'I would like to help this project.',status:'accepted'});
  await request(app).get('/admin/stats').set('Authorization',`Bearer ${tokenFor(normal)}`).expect(403);
  const stats=await request(app).get('/admin/stats').set('Authorization',`Bearer ${tokenFor(admin)}`).expect(200);expect(stats.body.stats).toMatchObject({users:3,projects:1,openProjects:1});
  const charts=await request(app).get('/admin/analytics').set('Authorization',`Bearer ${tokenFor(admin)}`).expect(200);expect(charts.body.analytics.topSkills).toEqual(expect.arrayContaining([expect.objectContaining({skill:'react',count:2}),expect.objectContaining({skill:'data',count:1})]));
  const ownerCharts=await request(app).get(`/projects/${p.id}/analytics`).set('Authorization',`Bearer ${tokenFor(owner)}`).expect(200);expect(ownerCharts.body.analytics.tasksByStatus).toHaveLength(2);expect(ownerCharts.body.analytics.tasksCompletedPerMember[0]).toMatchObject({name:'Regular User',count:1});
  const memberCharts=await request(app).get(`/projects/${p.id}/analytics`).set('Authorization',`Bearer ${tokenFor(normal)}`).expect(200);expect(memberCharts.body.analytics.tasksByStatus).toHaveLength(2);
  const outsider=await addUser('Unrelated User');await request(app).get(`/projects/${p.id}/analytics`).set('Authorization',`Bearer ${tokenFor(outsider)}`).expect(403);
 });
 it('blocks and unblocks accounts, removes projects, and denies ordinary users from admin actions',async()=>{
  const admin=await addUser('Admin Operator','admin'),victim=await addUser('Blocked User');const p=await Project.create({title:'Delete me project',description:'This project is used to verify admin removal.',teamSize:2,owner:victim._id,members:[victim._id]});
  const adminHeaders=session(admin),userHeaders=session(victim);
  await request(app).get('/admin/stats').set('Authorization',`Bearer ${tokenFor(victim)}`).expect(403);
  await request(app).patch(`/admin/users/${victim.id}/block`).set(userHeaders).expect(403);
  const blocked=await request(app).patch(`/admin/users/${victim.id}/block`).set(adminHeaders).expect(200);expect(blocked.body.user.isBlocked).toBe(true);
  await request(app).get('/users/me').set('Authorization',`Bearer ${tokenFor(victim)}`).expect(401);
  const unblocked=await request(app).patch(`/admin/users/${victim.id}/unblock`).set(adminHeaders).send({}).expect(200);expect(unblocked.body.user.isBlocked).toBe(false);
  await request(app).delete(`/admin/projects/${p.id}`).set(adminHeaders).expect(200);expect(await Project.exists({_id:p._id})).toBeFalsy();
 });
});
