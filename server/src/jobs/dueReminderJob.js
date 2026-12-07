import Task from '../models/Task.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { sendActivityEmail } from '../services/email.js';

const dateParts=(date,timezone)=>{
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return Object.fromEntries(parts.filter(part=>part.type!=='literal').map(part=>[part.type,Number(part.value)]));
};

export async function sendDueTomorrowReminders({now=new Date(),timezone=process.env.MAIL_CRON_TIMEZONE||'Asia/Kolkata'}={}) {
  const current=dateParts(now,timezone);
  const nextDate=new Date(Date.UTC(current.year,current.month-1,current.day+1));
  const year=nextDate.getUTCFullYear(),month=nextDate.getUTCMonth(),day=nextDate.getUTCDate();
  const dayStart=new Date(Date.UTC(year,month,day)),dayEnd=new Date(Date.UTC(year,month,day+1));
  const tasks=await Task.find({deadline:{$gte:dayStart,$lt:dayEnd},status:{$ne:'done'}}).populate('project','title').lean();
  let sent=0;
  for(const task of tasks){
    const claimed=await Task.findOneAndUpdate(
      {_id:task._id,deadline:task.deadline,status:{$ne:'done'},reminderSentFor:{$ne:dayStart},reminderLockFor:{$ne:dayStart}},
      {$set:{reminderLockFor:dayStart,reminderSentFor:dayStart}},
      {new:true}
    );
    if(!claimed)continue;
    try {
      const user=await User.findById(task.assignee).select('email');
      await Notification.create({user:task.assignee,text:`“${task.title}” is due tomorrow.`,link:`/projects/${task.project?._id||task.project}/workspace`}).catch(error=>console.error(`[in-app-notification] due reminder failed${error?.code?` (${String(error.code).slice(0,30)})`:''}`));
      if(user?.email){try{await sendActivityEmail(user.email,'Task due tomorrow',`Your task “${task.title}” in “${task.project?.title||'your project'}” is due tomorrow.`);sent++}catch(error){console.error(`[email-notification] due reminder failed${error?.code?` (${String(error.code).slice(0,30)})`:''}`)}}
      await Task.updateOne({_id:task._id,reminderLockFor:dayStart},{$unset:{reminderLockFor:1}});
    } catch(error) {
      await Task.updateOne({_id:task._id,reminderLockFor:dayStart},{$unset:{reminderLockFor:1}}).catch(()=>{});
      console.error(`[due-reminder] task processing failed${error?.code?` (${String(error.code).slice(0,30)})`:''}`);
    }
  }
  return {checked:tasks.length,sent};
}

export function scheduleDueReminderJob(cron, runner=sendDueTomorrowReminders, timezone=process.env.MAIL_CRON_TIMEZONE||'Asia/Kolkata') {
  return cron.schedule('0 8 * * *',()=>runner({timezone}).catch(error=>console.error(`[email-notification] reminder job failed${error?.code?` (${String(error.code).slice(0,30)})`:''}`)),{timezone,noOverlap:true});
}

export async function startDueReminderJob() {
  const {default:cron}=await import('node-cron');
  return scheduleDueReminderJob(cron);
}
