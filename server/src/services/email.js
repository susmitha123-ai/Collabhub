import nodemailer from 'nodemailer';

let transport;
export async function sendOtpEmail(email, code, purpose = 'verification') {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_USER, and SMTP_PASS.');
  }
  transport ||= nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  const reset = purpose === 'password-reset';
  await transport.sendMail({ from: process.env.MAIL_FROM, to: email, subject: reset ? 'Your CollabHub password reset code' : 'Your CollabHub verification code', text: `Your ${reset ? 'password reset' : 'verification'} code is ${code}. It expires in five minutes. If you did not request this, you can ignore this email.` });
}
export async function sendActivityEmail(email, subject, text) {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error('Email delivery is not configured');
  transport ||= nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  await transport.sendMail({ from: process.env.MAIL_FROM, to: email, subject, text });
}
export function setMailTransportForTests(value) { transport = value; }
