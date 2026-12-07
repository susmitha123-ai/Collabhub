import Notification from '../models/Notification.js';

export async function notify(user,text,link,session,project) {
  const options=session?{session}:{};
  const rows=await Notification.create([{user,text,link,...(project?{project}:{})}],options);
  return rows[0];
}
