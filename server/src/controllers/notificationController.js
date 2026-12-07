import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import { AppError } from '../middleware/errors.js';

export async function listNotifications(req,res,next) {
  try {
    const [notifications,unreadCount]=await Promise.all([
      Notification.find({user:req.user._id}).sort({createdAt:-1}).limit(50).lean(),
      Notification.countDocuments({user:req.user._id,isRead:false})
    ]);
    res.json({notifications,unreadCount});
  } catch(err){next(err)}
}
export async function unreadCount(req,res,next) {
  try {res.json({unreadCount:await Notification.countDocuments({user:req.user._id,isRead:false})})} catch(err){next(err)}
}
export async function markRead(req,res,next) {
  try {
    if(!mongoose.isValidObjectId(req.params.id)) throw new AppError(404,'Notification not found');
    const notification=await Notification.findOneAndUpdate({_id:req.params.id,user:req.user._id},{$set:{isRead:true}},{new:true});
    if(!notification) throw new AppError(404,'Notification not found');
    res.json({notification});
  } catch(err){next(err)}
}
