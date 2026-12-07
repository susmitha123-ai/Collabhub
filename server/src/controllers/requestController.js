import JoinRequest from '../models/JoinRequest.js';
import Project from '../models/Project.js';
import { AppError } from '../middleware/errors.js';
import { notify } from '../services/notifications.js';
import { emailUser } from '../services/emailNotifications.js';

export async function createRequest(req,res,next) {
  try {
    const project=await Project.findById(req.params.id);
    if(!project) throw new AppError(404,'Project not found');
    if(project.status!=='open') throw new AppError(409,'This project is closed to join requests');
    if(project.members.some(id=>id.toString()===req.user.id)) throw new AppError(409,'You are already a member of this project');
    if(project.members.length>=project.teamSize) throw new AppError(409,'This project team is full');
    const message=typeof req.body.message==='string'?req.body.message.trim():'';
    if(message.length<5||message.length>1000) throw new AppError(400,'Request message must be between 5 and 1000 characters');
    const joinRequest=await JoinRequest.create({project:project._id,applicant:req.user._id,message});
    await notify(project.owner,`${req.user.name} requested to join “${project.title}”.`,'/requests',undefined,project._id);
    await emailUser(project.owner,{event:'join request',subject:'New CollabHub join request',text:`${req.user.name} requested to join “${project.title}”. Sign in to review the request.`});
    res.status(201).json({request:joinRequest});
  } catch(err){next(err)}
}

export async function listProjectRequests(req,res,next) {
  try {
    const requests=await JoinRequest.find({project:req.params.id}).populate('applicant','name skills bio interests links').sort({createdAt:-1}).lean();
    res.json({requests});
  } catch(err){next(err)}
}

export async function listMyRequests(req,res,next) {
  try {
    const requests=await JoinRequest.find({applicant:req.user._id}).populate({path:'project',select:'title status owner',populate:{path:'owner',select:'name'}}).sort({createdAt:-1}).lean();
    res.json({requests});
  } catch(err){next(err)}
}

export async function decideRequest(req,res,next) {
  const {status}=req.body;
  if(!['accepted','rejected'].includes(status)) return next(new AppError(400,'Decision must be accepted or rejected'));
  try {
    const joinRequest=await JoinRequest.findById(req.params.id);
    if(!joinRequest) throw new AppError(404,'Join request not found');
    const project=await Project.findById(joinRequest.project);
    if(!project) throw new AppError(404,'Project not found');
    if(project.owner.toString()!==req.user.id) throw new AppError(403,'Only the project owner can decide this request');
    if(joinRequest.applicant.toString()===req.user.id) throw new AppError(403,'You cannot approve your own join request');
    if(joinRequest.status!=='pending') throw new AppError(409,'This request has already been processed');
    let memberAdded=false;
    if(status==='accepted') {
      const updatedProject=await Project.findOneAndUpdate(
        {_id:project._id,status:'open',members:{$ne:joinRequest.applicant},$expr:{$lt:[{$size:{$ifNull:['$members',[]]}},'$teamSize']}},
        {$addToSet:{members:joinRequest.applicant},$pull:{removedMembers:joinRequest.applicant}},
        {new:true}
      );
      if(!updatedProject) throw new AppError(409,'The project is closed, the applicant is already a member, or the team is full');
      memberAdded=true;
    }
    const result=await JoinRequest.findOneAndUpdate({_id:joinRequest._id,status:'pending'},{$set:{status,processedAt:new Date()}},{new:true});
    if(!result) {
      if(memberAdded) await Project.updateOne({_id:project._id},{$pull:{members:joinRequest.applicant}});
      throw new AppError(409,'This request has already been processed');
    }
    await notify(joinRequest.applicant,`Your request to join “${project.title}” was ${status}.`,`/projects/${project._id}`,undefined,project._id);
    await emailUser(joinRequest.applicant,{event:`join request ${status}`,subject:`Your CollabHub request was ${status}`,text:`Your request to join “${project.title}” was ${status}.`});
    res.json({request:result});
  } catch(err){next(err)}
}
