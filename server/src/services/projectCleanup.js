import fs from 'node:fs/promises';
import path from 'node:path';
import Task from '../models/Task.js';
import JoinRequest from '../models/JoinRequest.js';
import ProjectFile from '../models/ProjectFile.js';
import ResearchReference from '../models/ResearchReference.js';
import ChatMessage from '../models/ChatMessage.js';
import Notification from '../models/Notification.js';
import Project from '../models/Project.js';
import { removeProjectSockets } from './realtime.js';

async function removePrivateFiles(files) {
  const root=path.resolve(process.cwd(),'server','private-uploads');
  await Promise.all(files.map(async file=>{
    const stored=String(file.storedName||'');
    if(!stored||path.basename(stored)!==stored)return;
    const target=path.resolve(root,stored);
    if(path.dirname(target)===root)await fs.rm(target,{force:true}).catch(()=>{});
  }));
}

export async function deleteProjectAndRelatedData(project) {
  const id=project._id;
  const files=await ProjectFile.find({project:id}).select('+storedName');
  await removePrivateFiles(files);
  await Promise.all([
    Task.deleteMany({project:id}),JoinRequest.deleteMany({project:id}),ProjectFile.deleteMany({project:id}),
    ResearchReference.deleteMany({project:id}),ChatMessage.deleteMany({project:id}),
    Notification.deleteMany({$or:[{project:id},{link:{$regex:`^/projects/${project.id}(/|$)`}}]})
  ]);
  await Project.deleteOne({_id:id});
  await removeProjectSockets(project.id);
}
