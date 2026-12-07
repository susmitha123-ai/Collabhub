import User from '../models/User.js';
import { AppError } from '../middleware/errors.js';
import { createOtp, emailSchema, hashOtp, maskEmail, OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS, safeCompareHex } from '../services/auth.js';
import bcrypt from 'bcryptjs';
import Project from '../models/Project.js';
import { sendOtpEmail } from '../services/email.js';
const view = u => ({ id: u._id, name: u.name, email: maskEmail(u.email), role: u.role, bio: u.bio, skills: u.skills, interests: u.interests, links: u.links });
export async function getMe(req, res) { res.json({ user: view(req.user) }); }
const normalizedEmail = value => String(value || '').trim().toLowerCase();
export async function requestEmailChange(req,res,next) {
  try {
    const email=normalizedEmail(req.body.email);
    if(!emailSchema.test(email)) throw new AppError(400,'Enter a valid email address');
    if(email===req.user.email) throw new AppError(400,'Enter a different email address');
    if(await User.exists({email,_id:{$ne:req.user._id}})) throw new AppError(409,'An account with this email already exists.');
    const user=await User.findById(req.user._id).select('+pendingEmail +emailChangeOtpHash +emailChangeOtpExpiry +emailChangeOtpAttempts +emailChangeOtpLastSentAt');
    const now=Date.now();
    if(user.emailChangeOtpLastSentAt&&now-user.emailChangeOtpLastSentAt.getTime()<OTP_RESEND_MS) throw new AppError(429,'Please wait before requesting another verification code');
    const code=createOtp(); user.pendingEmail=email; user.emailChangeOtpHash=hashOtp(email,code); user.emailChangeOtpExpiry=new Date(now+OTP_TTL_MS); user.emailChangeOtpAttempts=0; user.emailChangeOtpLastSentAt=new Date(now);
    await user.save();
    try { await sendOtpEmail(email,code); } catch { user.pendingEmail=undefined;user.emailChangeOtpHash=undefined;user.emailChangeOtpExpiry=undefined;user.emailChangeOtpLastSentAt=undefined;await user.save();throw new AppError(503,'Could not deliver the verification email. Please try again shortly.'); }
    res.json({message:'A verification code was sent to the new email address.',email:maskEmail(email)});
  } catch(err){next(err)}
}
export async function verifyEmailChange(req,res,next) {
  try {
    const code=String(req.body.code||'');
    if(!/^\d{6}$/.test(code)) throw new AppError(400,'Enter the six-digit verification code');
    const user=await User.findById(req.user._id).select('+pendingEmail +emailChangeOtpHash +emailChangeOtpExpiry +emailChangeOtpAttempts +authVersion');
    if(!user?.pendingEmail||!user.emailChangeOtpHash||!user.emailChangeOtpExpiry||user.emailChangeOtpExpiry.getTime()<=Date.now()) throw new AppError(401,'The verification code is invalid or expired');
    if(user.emailChangeOtpAttempts>=OTP_MAX_ATTEMPTS) throw new AppError(429,'Too many incorrect codes. Request a new code.');
    if(!safeCompareHex(user.emailChangeOtpHash,hashOtp(user.pendingEmail,code))){user.emailChangeOtpAttempts+=1;await user.save();throw new AppError(user.emailChangeOtpAttempts>=OTP_MAX_ATTEMPTS?429:401,'The verification code is invalid or expired');}
    user.email=user.pendingEmail;user.pendingEmail=undefined;user.emailChangeOtpHash=undefined;user.emailChangeOtpExpiry=undefined;user.emailChangeOtpAttempts=0;user.emailChangeOtpLastSentAt=undefined;user.emailVerifiedAt=new Date();user.authVersion=(user.authVersion||0)+1;
    try { await user.save(); } catch(err){if(err?.code===11000)throw new AppError(409,'An account with this email already exists.');throw err;}
    res.json({user:view(user),message:'Email address updated. Please sign in again.'});
  } catch(err){next(err)}
}
export async function updateMe(req, res, next) {
  try {
    const { name, bio, skills, interests, links, email } = req.body;
    if (email !== undefined) throw new AppError(400, 'Email address cannot be changed here');
    if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)) throw new AppError(400, 'Name must be between 2 and 80 characters');
    if (bio !== undefined && (typeof bio !== 'string' || bio.length > 1000)) throw new AppError(400, 'Bio must be 1000 characters or fewer');
    if (skills !== undefined && (!Array.isArray(skills) || skills.length > 40 || skills.some(x => typeof x !== 'string' || x.length > 50))) throw new AppError(400, 'Skills must be a list of at most 40 short values');
    if (interests !== undefined && (!Array.isArray(interests) || interests.length > 40 || interests.some(x => typeof x !== 'string' || x.length > 80))) throw new AppError(400, 'Interests must be a list of at most 40 short values');
    if (links !== undefined) {
      if (!links || typeof links !== 'object' || Array.isArray(links)) throw new AppError(400, 'Links must be an object');
      for (const k of ['github','linkedin']) if (links[k] !== undefined && links[k] !== '' && !validHttpsUrl(links[k],300,k==='github'?['github.com','www.github.com']:['linkedin.com','www.linkedin.com'])) throw new AppError(400, `${k} link must be a valid ${k==='github'?'GitHub':'LinkedIn'} HTTPS URL`);
    }
    for (const k of ['name','bio','skills','interests']) if (req.body[k] !== undefined) req.user[k] = k === 'name' ? name.trim() : req.body[k];
    if (links) req.user.links = { ...req.user.links.toObject?.(), ...links };
    await req.user.save(); res.json({ user: view(req.user) });
  } catch (err) { next(err); }
}
function validHttpsUrl(value,maxLength,hosts){
  if(typeof value!=='string'||value.length>maxLength)return false;
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(!hosts||hosts.includes(url.hostname.toLowerCase()))}catch{return false}
}
export async function getPublicProfile(req, res, next) {
  try { const u = await User.findById(req.params.id).select('name role bio skills interests links isBlocked'); if (!u || u.isBlocked) throw new AppError(404, 'Profile not found'); res.json({ user: { id:u._id, name:u.name, role:u.role, bio:u.bio, skills:u.skills, interests:u.interests, links:u.links } }); } catch (err) { next(err); }
}
export async function deleteMe(req,res,next) {
  try {
    if(typeof req.body.password!=='string'||!req.body.password) throw new AppError(400,'Enter your password to delete your account');
    const user=await User.findById(req.user._id).select('+passwordHash');
    if(!user||!(await bcrypt.compare(req.body.password,user.passwordHash))) throw new AppError(401,'Password is incorrect');
    const owned=await Project.find({owner:user._id}).select('_id');
    const ownedIds=owned.map(p=>p._id);
    await Project.deleteMany({owner:user._id});
    await Project.updateMany({owner:{$ne:user._id},members:user._id},{$pull:{members:user._id}});
    await User.deleteOne({_id:user._id});
    res.clearCookie('collabhub_session',{httpOnly:true,secure:process.env.COOKIE_SECURE==='true',sameSite:'strict',path:'/'});
    res.clearCookie('collabhub_csrf',{httpOnly:false,secure:process.env.COOKIE_SECURE==='true',sameSite:'strict',path:'/'});
    res.status(200).json({message:'Account deleted',deletedProjects:ownedIds.length});
  } catch(err){next(err)}
}
