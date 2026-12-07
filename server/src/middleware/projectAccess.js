import Project from '../models/Project.js';
import { AppError } from './errors.js';

export async function loadProject(req,res,next) {
  try {
    const project=await Project.findById(req.params.projectId || req.params.id);
    if(!project) throw new AppError(404,'Project not found');
    req.project=project;
    next();
  } catch(err){next(err)}
}
export function requireProjectMember(req,res,next) {
  if(!req.project.members.some(id=>id.toString()===req.user.id)) return next(new AppError(403,'Project team membership is required'));
  next();
}
export function requireProjectOwnerAccess(req,res,next) {
  if(req.project.owner.toString()!==req.user.id) return next(new AppError(403,'Only the project owner can perform this action'));
  next();
}
export function requireProjectOwnerOrAdmin(req,res,next) {
  if(req.project.owner.toString()!==req.user.id && req.user.role!=='admin') return next(new AppError(403,'Only the project owner or an administrator can perform this action'));
  next();
}
