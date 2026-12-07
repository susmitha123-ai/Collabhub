import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { AppError } from './errors.js';

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.collabhub_session || (req.get('authorization')?.startsWith('Bearer ') ? req.get('authorization').slice(7) : null);
    if (!token) throw new AppError(401, 'Authentication required');
    const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'collabhub' });
    const user = await User.findById(payload.sub).select('_id name email role bio skills interests links isBlocked emailVerifiedAt +authVersion');
    if (!user || user.isBlocked || !user.emailVerifiedAt || payload.authVersion !== Number(user.authVersion || 0)) throw new AppError(401, 'Authentication required');
    req.user = user;
    req.authPayload = payload;
    next();
  } catch (err) { next(err instanceof AppError ? err : new AppError(401, 'Invalid or expired session')); }
}
export const requireRole = (...roles) => (req, res, next) => roles.includes(req.user?.role) ? next() : next(new AppError(403, 'You do not have permission to perform this action'));
export async function requireProjectOwner(req, res, next) {
  try { const Project = (await import('../models/Project.js')).default; const project = await Project.findById(req.params.id); if (!project) throw new AppError(404, 'Project not found'); if (project.owner.toString() !== req.user.id) throw new AppError(403, 'Only the project owner can make this change'); req.project = project; next(); } catch (err) { next(err); }
}
