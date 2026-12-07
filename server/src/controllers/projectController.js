import mongoose from 'mongoose';
import Project from '../models/Project.js';
import { AppError } from '../middleware/errors.js';
import { deleteProjectAndRelatedData } from '../services/projectCleanup.js';

const normalizeSkills = value => Array.isArray(value) ? [...new Set(value.map(x => String(x).trim()).filter(Boolean))] : [];
function validateProject(body, partial = false) {
  const allowed = ['title','description','requiredSkills','teamSize','domain','status'];
  if (Object.keys(body).some(k => !allowed.includes(k))) throw new AppError(400, 'Project contains unsupported fields');
  if (!partial || body.title !== undefined) if (typeof body.title !== 'string' || body.title.trim().length < 4 || body.title.trim().length > 120) throw new AppError(400, 'Title must be between 4 and 120 characters');
  if (!partial || body.description !== undefined) if (typeof body.description !== 'string' || body.description.trim().length < 20 || body.description.trim().length > 5000) throw new AppError(400, 'Description must be between 20 and 5000 characters');
  if (body.teamSize !== undefined && (!Number.isInteger(Number(body.teamSize)) || Number(body.teamSize) < 1 || Number(body.teamSize) > 50)) throw new AppError(400, 'Team size must be between 1 and 50');
  if (body.requiredSkills !== undefined && (!Array.isArray(body.requiredSkills) || body.requiredSkills.length > 40 || body.requiredSkills.some(s => typeof s !== 'string' || s.trim().length > 50))) throw new AppError(400, 'Required skills must be a list of at most 40 short values');
  if (body.status !== undefined && !['open','closed'].includes(body.status)) throw new AppError(400, 'Status must be open or closed');
}
export async function createProject(req,res,next) { try { validateProject(req.body); const project = await Project.create({ title:req.body.title.trim(), description:req.body.description.trim(), requiredSkills:normalizeSkills(req.body.requiredSkills), teamSize:Number(req.body.teamSize), domain:String(req.body.domain||'').trim().slice(0,80), owner:req.user._id, members:[req.user._id] }); res.status(201).json({ project }); } catch(err){ next(err); } }
export async function listProjects(req,res,next) { try {
  const { search, skill, domain, status='open', page='1', limit='12' } = req.query;
  const p = Math.max(1, Number.parseInt(page,10)||1), n = Math.min(50, Math.max(1, Number.parseInt(limit,10)||12));
  const filter = {};
  if (req.query.mine === 'true') filter.owner = req.user._id;
  if (status === 'all') {} else if (['open','closed'].includes(status)) filter.status=status; else throw new AppError(400,'Invalid status filter');
  if (skill) filter.requiredSkills = { $regex: `^${String(skill).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`, $options:'i' };
  if (domain) filter.domain = { $regex: String(domain).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'), $options:'i' };
  if (search) {
    const keyword = String(search).trim().slice(0,100).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    if (keyword) filter.$or = ['title','description','requiredSkills','domain'].map(field => ({ [field]: { $regex: keyword, $options:'i' } }));
  }
  const [projects,total] = await Promise.all([Project.find(filter).populate('owner','name skills').sort({ createdAt:-1 }).skip((p-1)*n).limit(n).lean(), Project.countDocuments(filter)]);
  res.json({ projects, pagination:{ page:p, limit:n, total, pages:Math.ceil(total/n) } });
} catch(err){ next(err); } }
export async function myProjects(req,res,next) { try {
  const projects=await Project.find({$or:[{owner:req.user._id},{members:req.user._id}]}).populate('owner','name skills').sort({updatedAt:-1}).lean();
  res.json({projects:projects.map(project=>({...project,role:String(project.owner?._id||project.owner)===req.user.id?'owner':'member'}))});
} catch(err){next(err)} }
export async function getProject(req,res,next) { try { if(!mongoose.isValidObjectId(req.params.id)) throw new AppError(404,'Project not found'); const project=await Project.findById(req.params.id).select('+removedMembers').populate('owner','name skills').populate('members','name skills'); if(!project) throw new AppError(404,'Project not found'); if((project.removedMembers||[]).some(id=>String(id)===req.user.id)) throw new AppError(403,'You no longer have access to this project'); const result=project.toObject();delete result.removedMembers;res.json({project:result}); } catch(err){ next(err); } }
export async function updateProject(req,res,next) { try { validateProject(req.body,true); const p=req.project; for(const k of ['title','description','teamSize','domain','status']) if(req.body[k]!==undefined) p[k]=typeof req.body[k]==='string' ? req.body[k].trim() : Number(req.body[k]); if(req.body.requiredSkills!==undefined) p.requiredSkills=normalizeSkills(req.body.requiredSkills); await p.save(); res.json({ project:p }); } catch(err){ next(err); } }
export async function closeProject(req,res,next) { req.body.status='closed'; return updateProject(req,res,next); }
export async function recommended(req,res,next) { try { const skills=new Set((req.user.skills||[]).map(s=>String(s).trim().toLocaleLowerCase()).filter(Boolean)); const projects=await Project.find({status:'open',owner:{$ne:req.user._id},members:{$ne:req.user._id}}).populate('owner','name skills').lean(); const ranked=projects.map(project=>{ const uniqueRequired=new Map(); for(const raw of project.requiredSkills||[]){const label=String(raw).trim(),key=label.toLocaleLowerCase();if(key&&!uniqueRequired.has(key))uniqueRequired.set(key,label)} const required=[...uniqueRequired.values()]; const matchingSkills=required.filter(s=>skills.has(s.toLocaleLowerCase())); const matchScore=required.length ? matchingSkills.length/required.length : 0; return { ...project, matchScore, matchPercent:Math.round(matchScore*100), matchingSkills }; }).sort((a,b)=>b.matchScore-a.matchScore||new Date(b.createdAt)-new Date(a.createdAt)); res.json({ projects:ranked }); } catch(err){ next(err); } }

export async function deleteOwnedProject(req,res,next) { try { await deleteProjectAndRelatedData(req.project); res.json({message:'Project and its related workspace data were deleted'}); }catch(err){next(err)} }



