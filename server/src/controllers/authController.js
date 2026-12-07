import User from '../models/User.js';
import bcrypt from 'bcryptjs';
import { AppError } from '../middleware/errors.js';
import { createOtp, createPasswordResetGrant, createToken, emailSchema, hashOtp, hashPassword, hashPasswordResetGrant, maskEmail, OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS, passwordSchema, safeCompareHex } from '../services/auth.js';
import { sendOtpEmail } from '../services/email.js';

const normalizedEmail = value => String(value || '').trim().toLowerCase();
const publicUser = user => ({ id: user._id, name: user.name, email: maskEmail(user.email), role: user.role, bio: user.bio, skills: user.skills, interests: user.interests, links: user.links });
const cookieOptions = () => ({ httpOnly: true, secure: process.env.COOKIE_SECURE === 'true', sameSite: 'strict', path: '/', maxAge: 24 * 60 * 60 * 1000 });

export async function register(req, res, next) {
  try {
    const name = String(req.body.name || '').trim(); const email = normalizedEmail(req.body.email); const password = req.body.password;
    if (name.length < 2 || name.length > 80) throw new AppError(400, 'Name must be between 2 and 80 characters');
    if (!emailSchema.test(email)) throw new AppError(400, 'Enter a valid email address');
    if (!passwordSchema.test(password || '')) throw new AppError(400, 'Password must be 8–128 characters, include uppercase, lowercase, number, and a special character, and contain no spaces');
    if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists. Please log in instead.');
    const user = await User.create({ name, email, passwordHash: await hashPassword(password) });
    res.status(201).json({ user: publicUser(user), message: 'Account created. Log in to verify your email.' });
  } catch (err) { next(err); }
}
export async function login(req, res, next) {
  try {
    const email = normalizedEmail(req.body.email); const password = req.body.password;
    if (!emailSchema.test(email) || typeof password !== 'string') throw new AppError(400, 'Enter a valid email and password');
    const user = await User.findOne({ email }).select('+passwordHash +otpHash +otpExpiry +otpAttempts +otpLastSentAt +authVersion');
    if (!user) throw new AppError(404, 'No account is registered with this email. Please sign up first.');
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new AppError(401, 'The email or password is incorrect');
    if (user.isBlocked) throw new AppError(403, 'This account has been blocked');
    const now = Date.now();
    if (user.otpLastSentAt && now - user.otpLastSentAt.getTime() < OTP_RESEND_MS) throw new AppError(429, 'Please wait before requesting another verification code');
    const code = createOtp(); user.otpHash = hashOtp(email, code); user.otpExpiry = new Date(now + OTP_TTL_MS); user.otpAttempts = 0; user.otpLastSentAt = new Date(now); await user.save();
    try { await sendOtpEmail(email, code); } catch (err) { user.otpHash = undefined; user.otpExpiry = undefined; await user.save(); throw new AppError(503, 'Could not deliver the verification email. Please try again shortly.'); }
    res.json({ message: 'Verification code sent', email: maskEmail(email) });
  } catch (err) { next(err); }
}
export async function verifyOtp(req, res, next) {
  try {
    const email = normalizedEmail(req.body.email); const code = String(req.body.code || req.body.otp || '');
    if (!emailSchema.test(email) || !/^\d{6}$/.test(code)) throw new AppError(400, 'Enter a valid email and six-digit code');
    const user = await User.findOne({ email }).select('+otpHash +otpExpiry +otpAttempts +authVersion');
    if (!user || user.isBlocked) throw new AppError(401, 'The verification code is invalid or expired');
    if (!user.otpHash || !user.otpExpiry || user.otpExpiry.getTime() <= Date.now()) throw new AppError(401, 'The verification code is invalid or expired');
    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) { user.otpHash = undefined; user.otpExpiry = undefined; await user.save(); throw new AppError(429, 'Too many incorrect codes. Please log in again to request a new code.'); }
    const match = safeCompareHex(user.otpHash, hashOtp(email, code));
    if (!match) { user.otpAttempts += 1; if (user.otpAttempts >= OTP_MAX_ATTEMPTS) { user.otpHash = undefined; user.otpExpiry = undefined; } await user.save(); throw new AppError(user.otpAttempts >= OTP_MAX_ATTEMPTS ? 429 : 401, 'The verification code is invalid or expired'); }
    user.otpHash = undefined; user.otpExpiry = undefined; user.otpAttempts = 0; user.emailVerifiedAt ||= new Date(); await user.save();
    const { token, csrfToken } = createToken(user); res.cookie('collabhub_session', token, cookieOptions()); res.cookie('collabhub_csrf', csrfToken, { ...cookieOptions(), httpOnly: false }); res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
}
export function logout(req, res) { const options = { secure: process.env.COOKIE_SECURE === 'true', sameSite: 'strict', path: '/' }; res.clearCookie('collabhub_session', { ...options, httpOnly: true }); res.clearCookie('collabhub_csrf', { ...options, httpOnly: false }); res.status(204).end(); }
const passwordResetAcknowledgement='If an account is registered with that email, a password reset code has been sent.';
const clearPasswordReset = user => { user.passwordResetOtpHash=undefined; user.passwordResetOtpExpiresAt=undefined; user.passwordResetOtpAttempts=0; user.passwordResetGrantHash=undefined; user.passwordResetGrantExpiresAt=undefined; };
async function issuePasswordResetOtp(user, email) {
  const now=Date.now(); const code=createOtp();
  user.passwordResetOtpHash=hashOtp(`password-reset:${email}`,code);
  user.passwordResetOtpExpiresAt=new Date(now+OTP_TTL_MS); user.passwordResetOtpAttempts=0;
  user.passwordResetOtpLastSentAt=new Date(now); user.passwordResetGrantHash=undefined; user.passwordResetGrantExpiresAt=undefined;
  await user.save();
  try { await sendOtpEmail(email,code,'password-reset'); }
  catch (err) {
    clearPasswordReset(user); await user.save();
    // Keep the public response identical for known and unknown addresses.
    // Log neither the address, code, nor SMTP error (which may contain credentials).
    console.error('Password reset email delivery failed. Check SMTP configuration.');
  }
}
export async function forgotPassword(req,res,next) {
  try {
    const email=normalizedEmail(req.body.email);
    if(!emailSchema.test(email)) throw new AppError(400,'Enter a valid email address');
    const user=await User.findOne({email}).select('+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetOtpLastSentAt +passwordResetGrantHash +passwordResetGrantExpiresAt');
    if(user&&!user.isBlocked) {
      const now=Date.now();
      if(!user.passwordResetOtpLastSentAt||now-user.passwordResetOtpLastSentAt.getTime()>=OTP_RESEND_MS) await issuePasswordResetOtp(user,email);
    }
    res.json({message:passwordResetAcknowledgement});
  } catch(err){next(err)}
}
export async function verifyPasswordResetOtp(req,res,next) {
  try {
    const email=normalizedEmail(req.body.email), code=String(req.body.code||req.body.otp||'');
    if(!emailSchema.test(email)||!/^\d{6}$/.test(code)) throw new AppError(400,'Enter a valid email address and six-digit code');
    const user=await User.findOne({email}).select('+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetGrantHash +passwordResetGrantExpiresAt');
    const invalid=()=>new AppError(400,'The password reset code is invalid or expired. Request a new code.');
    if(!user||user.isBlocked||!user.passwordResetOtpHash||!user.passwordResetOtpExpiresAt||user.passwordResetOtpExpiresAt.getTime()<=Date.now()) throw invalid();
    if(user.passwordResetOtpAttempts>=OTP_MAX_ATTEMPTS){clearPasswordReset(user);await user.save();throw new AppError(429,'Too many incorrect codes. Request a new password reset code.');}
    if(!safeCompareHex(user.passwordResetOtpHash,hashOtp(`password-reset:${email}`,code))){const attempted=await User.findOneAndUpdate({_id:user._id,passwordResetOtpHash:user.passwordResetOtpHash,passwordResetOtpExpiresAt:{$gt:new Date()},passwordResetOtpAttempts:{$lt:OTP_MAX_ATTEMPTS}},{$inc:{passwordResetOtpAttempts:1}},{new:true}).select('+passwordResetOtpAttempts');if(!attempted)throw invalid();const locked=attempted.passwordResetOtpAttempts>=OTP_MAX_ATTEMPTS;if(locked)await User.updateOne({_id:user._id,passwordResetOtpHash:user.passwordResetOtpHash},{$unset:{passwordResetOtpHash:1,passwordResetOtpExpiresAt:1},$set:{passwordResetOtpAttempts:0}});throw new AppError(locked?429:401,locked?'Too many incorrect codes. Request a new password reset code.':'The password reset code is invalid or expired.');}
    const grant=createPasswordResetGrant(),now=new Date();const consumed=await User.findOneAndUpdate({_id:user._id,passwordResetOtpHash:user.passwordResetOtpHash,passwordResetOtpExpiresAt:{$gt:now},passwordResetOtpAttempts:{$lt:OTP_MAX_ATTEMPTS}},{$unset:{passwordResetOtpHash:1,passwordResetOtpExpiresAt:1},$set:{passwordResetOtpAttempts:0,passwordResetGrantHash:hashPasswordResetGrant(grant),passwordResetGrantExpiresAt:new Date(now.getTime()+OTP_TTL_MS)}},{new:true});if(!consumed)throw invalid();
    res.json({resetToken:grant,message:'Code verified. Choose a new password.'});
  } catch(err){next(err)}
}
export async function resendPasswordResetOtp(req,res,next) {
  try {
    const email=normalizedEmail(req.body.email);if(!emailSchema.test(email))throw new AppError(400,'Enter a valid email address');
    const user=await User.findOne({email}).select('+passwordResetOtpLastSentAt +passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetOtpAttempts +passwordResetGrantHash +passwordResetGrantExpiresAt');
    if(user&&!user.isBlocked){const now=Date.now();if(!user.passwordResetOtpLastSentAt||now-user.passwordResetOtpLastSentAt.getTime()>=OTP_RESEND_MS)await issuePasswordResetOtp(user,email);}
    res.json({message:passwordResetAcknowledgement});
  }catch(err){next(err)}
}
export async function resetPassword(req,res,next) {
  try {
    const token=String(req.body.resetToken||req.body.token||''),password=req.body.password,confirmPassword=req.body.confirmPassword;
    if(!/^[A-Za-z0-9_-]{40,60}$/.test(token))throw new AppError(400,'Verify a current password reset code first');
    if(password!==confirmPassword)throw new AppError(400,'Passwords do not match');
    if(!passwordSchema.test(password||''))throw new AppError(400,'Password must be 8–128 characters, include uppercase, lowercase, number, and a special character, and contain no spaces');
    const user=await User.findOne({passwordResetGrantHash:hashPasswordResetGrant(token),passwordResetGrantExpiresAt:{$gt:new Date()}}).select('+passwordHash +passwordResetGrantHash +passwordResetGrantExpiresAt +passwordResetOtpHash +passwordResetOtpExpiresAt +authVersion');
    if(!user||user.isBlocked)throw new AppError(400,'The password reset authorization is invalid or expired. Request a new code.');
    if(await bcrypt.compare(password,user.passwordHash))throw new AppError(400,'This matches your old password. Try again with a new password');
    const passwordHash=await hashPassword(password);
    const updated=await User.findOneAndUpdate(
      { _id:user._id, passwordResetGrantHash:hashPasswordResetGrant(token), passwordResetGrantExpiresAt:{$gt:new Date()}, isBlocked:false },
      { $set:{passwordHash}, $inc:{authVersion:1}, $unset:{passwordResetOtpHash:1,passwordResetOtpExpiresAt:1,passwordResetOtpLastSentAt:1,passwordResetGrantHash:1,passwordResetGrantExpiresAt:1} },
      { new:true }
    );
    if(!updated)throw new AppError(400,'The password reset authorization is invalid or expired. Request a new code.');
    res.json({message:'Password reset successfully. Please log in with your new password.'});
  }catch(err){next(err)}
}
export async function resendOtp(req, res, next) {
  try {
    const email = normalizedEmail(req.body.email); if (!emailSchema.test(email)) throw new AppError(400, 'Enter a valid email address');
    const user = await User.findOne({ email }).select('+otpHash +otpExpiry +otpAttempts +otpLastSentAt'); if (!user || user.isBlocked) throw new AppError(404, 'Account not found');
    const now = Date.now(); if (user.otpLastSentAt && now - user.otpLastSentAt.getTime() < OTP_RESEND_MS) throw new AppError(429, 'Please wait before requesting another verification code');
    const code = createOtp(); user.otpHash = hashOtp(email, code); user.otpExpiry = new Date(now + OTP_TTL_MS); user.otpAttempts = 0; user.otpLastSentAt = new Date(now); await user.save();
    await sendOtpEmail(email, code); res.json({ message: 'A new verification code was sent', email: maskEmail(email) });
  } catch (err) { next(err); }
}
