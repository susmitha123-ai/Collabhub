import mongoose from 'mongoose';
import Task from '../models/Task.js';
import { AppError } from '../middleware/errors.js';
import { notify } from '../services/notifications.js';
import { emailUser } from '../services/emailNotifications.js';
import { emitProjectEvent } from '../services/realtime.js';

const statuses=['todo','doing','done'];
const validDate=value=>value===null||value===''||value===undefined||(!Number.isNaN(Date.parse(value))&&Number.isFinite(Date.parse(value)));
function validateFields(body,{partial=false}={}) {
  if(!partial||body.title!==undefined) if(typeof body.title!=='string'||body.title.trim().length<3||body.title.trim().length>160) throw new AppError(400,'Task title must be between 3 and 160 characters');
  if(body.description!==undefined&&(typeof body.description!=='string'||body.description.length>3000)) throw new AppError(400,'Task description must be 3000 characters or fewer');
  if(body.status!==undefined&&!statuses.includes(body.status)) throw new AppError(400,'Task status must be todo, doing, or done');
  if(body.deadline!==undefined&&!validDate(body.deadline)) throw new AppError(400,'Deadline must be a valid date');
  if(body.assignee!==undefined&&!mongoose.isValidObjectId(body.assignee)) throw new AppError(400,'Assignee is invalid');
  const allowed=new Set(['title','description','status','deadline','assignee']);
  if(Object.keys(body).some(k=>!allowed.has(k))) throw new AppError(400,'Task contains unsupported fields');
}
const isMember=(project,id)=>project.members.some(member=>member.toString()===id.toString());

export async function listTasks(req,res,next) {
  try { const tasks=await Task.find({project:req.project._id}).populate('assignee','name skills').populate('createdBy','name').sort({createdAt:1}).lean(); res.json({tasks}); }
  catch(err){next(err)}
}
export async function createTask(req,res,next) {
  try {
    validateFields(req.body);
    const assignee=req.body.assignee||req.user.id;
    if(!isMember(req.project,assignee)) throw new AppError(400,'Assignee must be a member of this project');
    const deadline=req.body.deadline?new Date(req.body.deadline):null;
    const task=await Task.create({project:req.project._id,title:req.body.title.trim(),description:req.body.description||'',assignee,deadline,status:req.body.status||'todo',createdBy:req.user._id});
    if(assignee!==req.user.id) {
      await notify(assignee,`You were assigned “${task.title}” in “${req.project.title}”.`,`/projects/${req.project._id}/workspace`,undefined,req.project._id);
      await emailUser(assignee,{event:'task assignment',subject:'A CollabHub task was assigned to you',text:`You were assigned “${task.title}” in “${req.project.title}”.`});
    }
    const populated=await Task.findById(task._id).populate('assignee','name skills').populate('createdBy','name');
    emitProjectEvent(req.project.id,'task:changed',{task:populated});
    res.status(201).json({task:populated});
  } catch(err){next(err)}
}
export async function updateTask(req,res,next) {
  try {
    validateFields(req.body,{partial:true});
    const task=await Task.findOne({_id:req.params.taskId,project:req.project._id});
    if(!task) throw new AppError(404,'Task not found');
    const owner=req.project.owner.toString()===req.user.id;
    if(!owner&&task.assignee.toString()!==req.user.id) throw new AppError(403,'You can only update tasks assigned to you');
    if(!owner&&Object.keys(req.body).some(k=>!['title','description','status'].includes(k))) throw new AppError(403,'Only the project owner can reassign tasks or change deadlines');
    if(req.body.assignee!==undefined&&!isMember(req.project,req.body.assignee)) throw new AppError(400,'Assignee must be a member of this project');
    const oldAssignee=task.assignee.toString();
    for(const key of ['title','description','status','deadline','assignee']) if(req.body[key]!==undefined) task[key]=key==='deadline'?(req.body[key]?new Date(req.body[key]):null):req.body[key];
    await task.save();
    if(req.body.assignee&&req.body.assignee!==oldAssignee&&req.body.assignee!==req.user.id) {
      await notify(req.body.assignee,`You were assigned “${task.title}” in “${req.project.title}”.`,`/projects/${req.project._id}/workspace`,undefined,req.project._id);
      await emailUser(req.body.assignee,{event:'task assignment',subject:'A CollabHub task was assigned to you',text:`You were assigned “${task.title}” in “${req.project.title}”.`});
    }
    const populated=await Task.findById(task._id).populate('assignee','name skills').populate('createdBy','name');
    emitProjectEvent(req.project.id,'task:changed',{task:populated});
    if(req.body.status!==undefined&&req.project.owner.toString()!==req.user.id) await notify(req.project.owner,`“${task.title}” was moved to ${task.status}.`,`/projects/${req.project._id}/workspace`,undefined,req.project._id);
    res.json({task:populated});
  } catch(err){next(err)}
}

