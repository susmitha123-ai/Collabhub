import mongoose from 'mongoose';
import Project from '../models/Project.js';
import User from '../models/User.js';
import { AppError } from '../middleware/errors.js';
import { notify } from '../services/notifications.js';
import { emailUser } from '../services/emailNotifications.js';
import { removeProjectMemberSockets } from '../services/realtime.js';

export async function removeProjectMember(req,res,next) {
  try {
    const memberId=req.params.memberId;
    if(!mongoose.isValidObjectId(memberId)) throw new AppError(404,'Project member not found');
    if(String(req.project.owner)!==req.user.id) throw new AppError(403,'Only the project owner can remove members');
    if(String(req.project.owner)===memberId) throw new AppError(400,'The project owner cannot remove themselves');
    const result=await Project.updateOne({_id:req.project._id,owner:req.user._id,members:memberId},{$pull:{members:memberId},$addToSet:{removedMembers:memberId}});
    if(!result.modifiedCount) throw new AppError(404,'Project member not found');
    await removeProjectMemberSockets(req.project.id,memberId);
    const member=await User.findById(memberId).select('name');
    if(member) {
      await notify(memberId,`You were removed from “${req.project.title}”.`,'/projects',undefined,req.project._id);
      await emailUser(memberId,{event:'project membership removal',subject:'Your CollabHub project membership changed',text:`You were removed from “${req.project.title}” by the project owner.`});
    }
    res.json({message:'Project member removed',projectId:req.project.id,memberId});
  } catch(err){next(err)}
}
