import mongoose from 'mongoose';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Task from '../models/Task.js';
import JoinRequest from '../models/JoinRequest.js';
import Notification from '../models/Notification.js';
import ProjectFile from '../models/ProjectFile.js';
import ResearchReference from '../models/ResearchReference.js';
import ChatMessage from '../models/ChatMessage.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../middleware/errors.js';
import { disconnectUserSockets } from '../services/realtime.js';
import { deleteProjectAndRelatedData } from '../services/projectCleanup.js';

const pageArgs = q => ({ page: Math.max(1, +q.page || 1), limit: Math.min(100, Math.max(1, +q.limit || 20)) });
export async function users(req, res, next) { try {
  const {page,limit}=pageArgs(req.query), search=String(req.query.search||'').trim().slice(0,80);
  const filter=search?{$or:[{name:{$regex:search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'}},{email:{$regex:search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'}}]}:{};
  const [items,total]=await Promise.all([User.find(filter).select('name email role isBlocked emailVerifiedAt createdAt').sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean(),User.countDocuments(filter)]);
  res.json({users:items.map(u=>({...u,email:u.email.replace(/^(.{0,4}).*(@.*)$/,'$1***$2')})),pagination:{page,limit,total}});
} catch(e){next(e)} }
export async function projects(req,res,next) { try { const {page,limit}=pageArgs(req.query); const [items,total]=await Promise.all([Project.find().populate('owner','name email').sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean(),Project.countDocuments()]); res.json({projects:items,pagination:{page,limit,total}}); } catch(e){next(e)} }
export async function stats(req,res,next) { try { const [users,projects,openProjects,closedProjects,messages,requests]=await Promise.all([User.countDocuments(),Project.countDocuments(),Project.countDocuments({status:'open'}),Project.countDocuments({status:'closed'}),ChatMessage.countDocuments(),JoinRequest.countDocuments()]); res.json({stats:{users,projects,openProjects,closedProjects,messages,requests}}); } catch(e){next(e)} }
export async function analytics(req,res,next) { try {
  const since=new Date(); since.setMonth(since.getMonth()-11); since.setDate(1); since.setHours(0,0,0,0);
  const [signups,projectStatus,skills,requestStatus]=await Promise.all([
    User.aggregate([{$match:{createdAt:{$gte:since}}},{$group:{_id:{$dateToString:{format:'%Y-%m',date:'$createdAt'}},count:{$sum:1}}},{$sort:{_id:1}}]),
    Project.aggregate([{$group:{_id:'$status',count:{$sum:1}}}]),
    User.aggregate([{$project:{skills:{$setUnion:[{$map:{input:{$ifNull:['$skills',[]]},as:'s',in:{$toLower:{$trim:{input:'$$s'}}}}},[]]}}},{$unwind:'$skills'},{$match:{skills:{$ne:''}}},{$group:{_id:'$skills',count:{$sum:1}}},{$sort:{count:-1}},{$limit:10}]),
    JoinRequest.aggregate([{$group:{_id:'$status',count:{$sum:1}}}])
  ]);
  const months=[]; for(let i=0;i<12;i++){const d=new Date(since);d.setMonth(d.getMonth()+i);months.push(d.toISOString().slice(0,7));}
  const map=Object.fromEntries(signups.map(x=>[x._id,x.count]));
  res.json({analytics:{signups:months.map(month=>({month,count:map[month]||0})),projectsByStatus:projectStatus,topSkills:skills.map(x=>({skill:x._id,count:x.count})),joinRequests:requestStatus}});
} catch(e){next(e)} }
async function adminTarget(req,res){ if(!mongoose.isValidObjectId(req.params.id)) throw new AppError(404,'Record not found'); const target=await User.findById(req.params.id).select('+authVersion'); if(!target) throw new AppError(404,'User not found'); if(target.id===req.user.id) throw new AppError(400,'You cannot block or delete your own admin account'); if(target.role==='admin' && await User.countDocuments({role:'admin',isBlocked:false})<=1) throw new AppError(400,'Cannot remove the last active admin'); return target; }
async function removeFiles(files){const root=path.resolve(process.cwd(),'server','private-uploads');await Promise.all(files.map(async f=>{const name=path.basename(f.storedName||'');if(name&&name===f.storedName){const full=path.resolve(root,name);if(path.dirname(full)===root)await fs.rm(full,{force:true}).catch(()=>{});}}));}
export async function setBlocked(req,res,next) { try { const target=await adminTarget(req,res); target.isBlocked=req.body.blocked===true; target.authVersion=(target.authVersion||0)+1; await target.save(); if(target.isBlocked) disconnectUserSockets(target.id); res.json({user:{id:target.id,isBlocked:target.isBlocked}}); } catch(e){next(e)} }
export async function deleteUser(req,res,next) { try {
  const target=await adminTarget(req,res); const owned=await Project.find({owner:target._id}).select('_id'); const ids=owned.map(p=>p._id);
  const files=await ProjectFile.find({$or:[{project:{$in:ids}},{uploader:target._id}]}).select('+storedName'); await removeFiles(files);
  if(ids.length){await Promise.all([Task.deleteMany({project:{$in:ids}}),JoinRequest.deleteMany({project:{$in:ids}}),ResearchReference.deleteMany({project:{$in:ids}}),ChatMessage.deleteMany({project:{$in:ids}}),Notification.deleteMany({link:{$regex:`^/projects/(${ids.join('|')})(/|$)`}}),Project.deleteMany({_id:{$in:ids}})]);}
  await Promise.all([Project.updateMany({members:target._id},{$pull:{members:target._id}}),ChatMessage.deleteMany({sender:target._id}),JoinRequest.deleteMany({applicant:target._id}),Task.deleteMany({assignee:target._id}),ProjectFile.deleteMany({$or:[{project:{$in:ids}},{uploader:target._id}]}),ResearchReference.deleteMany({addedBy:target._id}),Notification.deleteMany({user:target._id}),User.deleteOne({_id:target._id})]); disconnectUserSockets(target.id); res.json({message:'User deleted'});
} catch(e){next(e)} }
export async function deleteProject(req,res,next) { try { if(!mongoose.isValidObjectId(req.params.id)) throw new AppError(404,'Project not found'); const p=await Project.findById(req.params.id); if(!p) throw new AppError(404,'Project not found'); await deleteProjectAndRelatedData(p); res.json({message:'Project removed'}); } catch(e){next(e)} }
export async function projectAnalytics(req,res,next) { try {
 const id=req.project._id;
 const [byStatus,completed]=await Promise.all([Task.aggregate([{$match:{project:id}},{$group:{_id:'$status',count:{$sum:1}}}]),Task.aggregate([{$match:{project:id,status:'done'}},{$group:{_id:'$assignee',count:{$sum:1}}},{$lookup:{from:'users',localField:'_id',foreignField:'_id',as:'member'}},{$unwind:{path:'$member',preserveNullAndEmptyArrays:true}},{$project:{memberId:'$_id',name:{$ifNull:['$member.name','Removed user']},count:1}},{$sort:{count:-1}}])]);
 res.json({analytics:{tasksByStatus:byStatus,tasksCompletedPerMember:completed}});
 } catch(e){next(e)} }
