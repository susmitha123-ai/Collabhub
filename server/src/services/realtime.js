import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Project from '../models/Project.js';
import ChatMessage from '../models/ChatMessage.js';
import Notification from '../models/Notification.js';

let io;
const cookieToken = header => header?.split(';').map(x => x.trim()).find(x => x.startsWith('collabhub_session='))?.slice('collabhub_session='.length);
export function attachRealtime(server) {
  io = new Server(server, { cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }, maxHttpBufferSize: 16_384 });
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || cookieToken(socket.handshake.headers.cookie);
      if (!token) return next(new Error('Authentication required'));
      const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'collabhub' });
      const user = await User.findById(payload.sub).select('_id name role isBlocked emailVerifiedAt +authVersion');
      if (!user || user.isBlocked || !user.emailVerifiedAt || payload.authVersion !== Number(user.authVersion || 0)) return next(new Error('Authentication required'));
      socket.data.user = { id: user.id, name: user.name };
      next();
    } catch { next(new Error('Authentication required')); }
  });
  io.on('connection', socket => {
    socket.join(`user:${socket.data.user.id}`);
    socket.data.joinedProjects = new Set();
    socket.data.messageTimes = [];
    socket.on('project:join', async (id, ack = () => {}) => {
      try {
        if (!/^[a-f\d]{24}$/i.test(String(id))) throw new Error('Project not found');
        const p = await Project.findOne({ _id: id, members: socket.data.user.id }).select('_id title members');
        if (!p) throw new Error('Project membership is required');
        socket.join(`project:${id}`); socket.data.joinedProjects.add(String(id));
        const messages = await ChatMessage.find({ project: id }).sort({ createdAt: -1 }).limit(50).populate('sender', 'name').lean();
        ack({ ok: true }); socket.emit('chat:history', messages.reverse());
      } catch (e) { ack({ ok: false, error: e.message }); }
    });
    socket.on('chat:send', async (payload = {}, ack = () => {}) => {
      try {
        const id = String(payload.projectId || '');
        if (!socket.data.joinedProjects.has(id) || !socket.rooms.has(`project:${id}`)) throw new Error('Join the project room first');
        const p = await Project.findOne({ _id: id, members: socket.data.user.id }).select('_id title members');
        if (!p) { socket.leave(`project:${id}`); socket.data.joinedProjects.delete(id); throw new Error('Project membership is required'); }
        const text = typeof payload.text === 'string' ? payload.text.trim() : '';
        if (!text || text.length > 2000) throw new Error('Message must contain 1 to 2000 characters');
        const now = Date.now(); socket.data.messageTimes = socket.data.messageTimes.filter(t => now - t < 60_000);
        if (socket.data.messageTimes.length >= 30) throw new Error('Message rate limit exceeded');
        socket.data.messageTimes.push(now);
        const doc = await ChatMessage.create({ project: id, sender: socket.data.user.id, text });
        const message = await ChatMessage.findById(doc.id).populate('sender', 'name').lean();
        io.to(`project:${id}`).emit('chat:message', message);
        const recipients=p.members.map(String).filter(memberId=>memberId!==socket.data.user.id);
        if(recipients.length){await Notification.insertMany(recipients.map(user=>({user,project:p._id,text:`${socket.data.user.name} sent a message in “${p.title||'your project'}”.`,link:`/projects/${id}/chat`}))).catch(()=>{});for(const userId of recipients){const unreadCount=await Notification.countDocuments({user:userId,isRead:false}).catch(()=>0);io.to(`user:${userId}`).emit('notification:new',{unreadCount,link:`/projects/${id}/chat`});}}
        ack({ ok: true, message });
      } catch (e) { ack({ ok: false, error: e.message }); }
    });
  });
  return io;
}
export const getRealtime = () => io;
export function disconnectUserSockets(id) { io?.in(`user:${id}`).disconnectSockets(true); }
export function emitProjectEvent(projectId,event,payload){io?.to(`project:${projectId}`).emit(event,payload)}
export async function removeProjectMemberSockets(projectId,userId){
  if(!io)return;
  const room=`project:${projectId}`;
  const sockets=await io.in(`user:${userId}`).fetchSockets();
  for(const socket of sockets){socket.leave(room);socket.data.joinedProjects?.delete(String(projectId));socket.emit('project:membership-removed',{projectId:String(projectId)});}
}
export async function removeProjectSockets(projectId){
  if(!io)return;
  const room=`project:${projectId}`;
  const sockets=await io.in(room).fetchSockets();
  for(const socket of sockets){socket.leave(room);socket.data.joinedProjects?.delete(String(projectId));socket.emit('project:deleted',{projectId:String(projectId)});}
}
export function closeRealtime() { io?.close(); io = undefined; }
