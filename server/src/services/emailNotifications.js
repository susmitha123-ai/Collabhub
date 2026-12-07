import User from '../models/User.js';
import { sendActivityEmail } from './email.js';

// Notification mail is deliberately isolated: SMTP errors are logged without
// recipient addresses, message contents, tokens, or credentials and are never
// allowed to fail the in-app action that triggered the message.
export async function emailUser(userId, { subject, text, event }) {
  try {
    const user=await User.findById(userId).select('email');
    if(!user?.email)return false;
    await sendActivityEmail(user.email,subject,text);
    return true;
  } catch(error) {
    console.error(`[email-notification] ${event} delivery failed${error?.code?` (${String(error.code).slice(0,30)})`:''}`);
    return false;
  }
}
