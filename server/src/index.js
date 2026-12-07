import 'dotenv/config';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Project from './models/Project.js';
import JoinRequest from './models/JoinRequest.js';
import Task from './models/Task.js';
import Notification from './models/Notification.js';
import ProjectFile from './models/ProjectFile.js';
import ResearchReference from './models/ResearchReference.js';
import ChatMessage from './models/ChatMessage.js';
import app from './app.js';
import { startDueReminderJob } from './jobs/dueReminderJob.js';
import { createServer } from 'node:http';
import { attachRealtime } from './services/realtime.js';

const port=Number(process.env.PORT||5000);
try { await connectDB(); await Promise.all([User.init(),Project.init(),JoinRequest.init(),Task.init(),Notification.init(),ProjectFile.init(),ResearchReference.init(),ChatMessage.init()]); const server=createServer(app); attachRealtime(server); server.listen(port,()=>console.log(`CollabHub API listening on ${port}`)); try { await startDueReminderJob(); } catch(err) { console.error('Could not start task reminder schedule; email reminders are unavailable.'); } }
catch(err){ console.error('Could not start CollabHub:',err.message); process.exit(1); }
