import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { users,projects,stats,analytics,setBlocked,deleteUser,deleteProject } from '../controllers/adminController.js';
const r=Router(); r.use(requireRole('admin')); r.get('/users',users); r.get('/projects',projects); r.get('/stats',stats); r.get('/analytics',analytics); r.patch('/users/:id/block',(req,res,next)=>{req.body.blocked=true;setBlocked(req,res,next)}); r.patch('/users/:id/unblock',(req,res,next)=>{req.body.blocked=false;setBlocked(req,res,next)}); r.delete('/users/:id',deleteUser); r.delete('/projects/:id',deleteProject); export default r;
