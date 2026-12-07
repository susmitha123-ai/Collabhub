import mongoose from 'mongoose';
import ResearchReference from '../models/ResearchReference.js';
import { AppError } from '../middleware/errors.js';
import { fetchCrossrefWork, formatApa } from '../services/crossref.js';

const states=new Set(['to_read','reading','done']);
const referenceView=reference=>({reference});
export async function listReferences(req,res,next){try{const references=await ResearchReference.find({project:req.project._id}).sort({createdAt:-1}).lean();res.json({references})}catch(err){next(err)}}
export async function lookupDoi(req,res,next){try{res.json({paper:await fetchCrossrefWork(req.body.doi)})}catch(err){next(err)}}
export async function createReference(req,res,next){try{
  const paper=await fetchCrossrefWork(req.body.doi);
  if(req.body.tags!==undefined&&(!Array.isArray(req.body.tags)||req.body.tags.length>20||req.body.tags.some(tag=>typeof tag!=='string'||tag.length>50)))throw new AppError(400,'Tags must be a list of up to 20 short labels');
  const tags=Array.isArray(req.body.tags)?[...new Set(req.body.tags.map(tag=>String(tag).trim()).filter(Boolean))].slice(0,20):[];
  const status=req.body.status||'to_read';if(!states.has(status))throw new AppError(400,'Status must be to_read, reading, or done');
  const reference=await ResearchReference.create({...paper,project:req.project._id,addedBy:req.user._id,tags,status});
  res.status(201).json(referenceView(reference));
}catch(err){next(err)}}
export async function updateReference(req,res,next){try{
  if(!mongoose.isValidObjectId(req.params.referenceId))throw new AppError(404,'Reference not found');
  const reference=await ResearchReference.findOne({_id:req.params.referenceId,project:req.project._id});if(!reference)throw new AppError(404,'Reference not found');
  const allowed=['title','authors','year','journal','tags','status'];if(Object.keys(req.body).some(key=>!allowed.includes(key)))throw new AppError(400,'Reference contains unsupported fields');
  if(req.body.title!==undefined){if(typeof req.body.title!=='string'||!req.body.title.trim()||req.body.title.length>1000)throw new AppError(400,'Paper title is required and must be under 1000 characters');reference.title=req.body.title.trim()}
  if(req.body.authors!==undefined){if(!Array.isArray(req.body.authors)||req.body.authors.length>100||req.body.authors.some(name=>typeof name!=='string'||name.length>200))throw new AppError(400,'Authors must be a list of valid names');reference.authors=req.body.authors}
  if(req.body.year!==undefined){if(req.body.year!==null&&(!Number.isInteger(req.body.year)||req.body.year<1000||req.body.year>2200))throw new AppError(400,'Publication year is invalid');reference.year=req.body.year}
  if(req.body.journal!==undefined){if(typeof req.body.journal!=='string'||req.body.journal.length>500)throw new AppError(400,'Journal name must be under 500 characters');reference.journal=req.body.journal.trim()}
  if(req.body.tags!==undefined){if(!Array.isArray(req.body.tags)||req.body.tags.length>20||req.body.tags.some(tag=>typeof tag!=='string'||tag.length>50))throw new AppError(400,'Tags must be a list of up to 20 short labels');reference.tags=[...new Set(req.body.tags.map(tag=>tag.trim()).filter(Boolean))]}
  if(req.body.status!==undefined){if(!states.has(req.body.status))throw new AppError(400,'Status must be to_read, reading, or done');reference.status=req.body.status}
  await reference.save();res.json(referenceView(reference));
}catch(err){next(err)}}
export async function deleteReference(req,res,next){try{if(!mongoose.isValidObjectId(req.params.referenceId))throw new AppError(404,'Reference not found');const result=await ResearchReference.deleteOne({_id:req.params.referenceId,project:req.project._id});if(!result.deletedCount)throw new AppError(404,'Reference not found');res.status(204).end()}catch(err){next(err)}}
export async function exportReferences(req,res,next){try{const rows=await ResearchReference.find({project:req.project._id}).sort({year:1,title:1}).lean();res.type('text/plain').setHeader('Content-Disposition','attachment; filename="collabhub-references-apa.txt"');res.send(rows.map(formatApa).join('\n\n'))}catch(err){next(err)}}

