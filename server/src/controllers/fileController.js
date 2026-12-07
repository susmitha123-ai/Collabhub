import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import ProjectFile from '../models/ProjectFile.js';
import { AppError } from '../middleware/errors.js';
import { inspectFile } from '../services/fileValidation.js';
import { extractImageText } from '../services/ocr.js';

const uploadDirectory = path.resolve(process.cwd(), 'server', 'private-uploads');
const publicFile = file => ({ _id:file._id, project:file.project, originalName:file.originalName, contentType:file.contentType, extension:file.extension, size:file.size, uploader:file.uploader, ocrStatus:file.ocrStatus, createdAt:file.createdAt });
const getFile = async(id,projectId,selectText=false) => {
  if (!mongoose.isValidObjectId(id)) throw new AppError(404,'File not found');
  const query=ProjectFile.findOne({_id:id,project:projectId}).populate('uploader','name');
  query.select('+storedName');
  if(selectText) query.select('+extractedText');
  const file=await query;
  if(!file) throw new AppError(404,'File not found');
  return file;
};

export async function listFiles(req,res,next) {
  try { const files=await ProjectFile.find({project:req.project._id}).populate('uploader','name').sort({createdAt:-1}).lean();res.json({files:files.map(publicFile)}); }
  catch(err){next(err)}
}

export async function uploadFile(req,res,next) {
  try {
    if(!req.file?.buffer) throw new AppError(400,'Choose a file to upload');
    if(req.file.buffer.length>10*1024*1024) throw new AppError(413,'Files must be 10 MB or smaller.');
    const meta=inspectFile(req.file.buffer,req.file.originalname);
    await fs.mkdir(uploadDirectory,{recursive:true});
    const storedName=`${crypto.randomBytes(24).toString('hex')}.${meta.extension}`;
    const fullPath=path.resolve(uploadDirectory,storedName);
    if(path.dirname(fullPath)!==uploadDirectory) throw new AppError(400,'File name is invalid');
    await fs.writeFile(fullPath,req.file.buffer,{flag:'wx',mode:0o600});
    try {
      const created=await ProjectFile.create({project:req.project._id,storedName,originalName:meta.originalName,contentType:meta.contentType,extension:meta.extension,size:meta.size,uploader:req.user._id});
      const file=await ProjectFile.findById(created._id).populate('uploader','name');
      res.status(201).json({file:publicFile(file)});
    } catch(err){await fs.rm(fullPath,{force:true});throw err;}
  } catch(err){next(err)}
}

export async function downloadFile(req,res,next) {
  try {
    const file=await getFile(req.params.fileId,req.project._id);
    const fullPath=path.resolve(uploadDirectory,path.basename(file.storedName));
    if(path.dirname(fullPath)!==uploadDirectory) throw new AppError(404,'File not found');
    try { await fs.access(fullPath); } catch { throw new AppError(404,'File content is unavailable'); }
    res.type(file.contentType);res.setHeader('X-Content-Type-Options','nosniff');
    res.download(fullPath,file.originalName);
  } catch(err){next(err)}
}

export async function deleteFile(req,res,next) {
  try {
    const file=await getFile(req.params.fileId,req.project._id);
    const fullPath=path.resolve(uploadDirectory,path.basename(file.storedName));
    await ProjectFile.deleteOne({_id:file._id,project:req.project._id});
    await fs.rm(fullPath,{force:true});
    res.status(204).end();
  } catch(err){next(err)}
}

export async function runOcr(req,res,next) {
  let file,ocrStarted=false;
  try {
    file=await getFile(req.params.fileId,req.project._id);
    if(!['jpg','png'].includes(file.extension)) throw new AppError(400,'OCR is available only for JPG and PNG images');
    const fullPath=path.resolve(uploadDirectory,path.basename(file.storedName));
    if(path.dirname(fullPath)!==uploadDirectory) throw new AppError(404,'File not found');
    await ProjectFile.updateOne({_id:file._id},{$set:{ocrStatus:'processing'}});
    ocrStarted=true;
    const image=await fs.readFile(fullPath);
    const extractedText=await extractImageText(image);
    if(!extractedText) throw new AppError(422,'No readable text was found in this image');
    await ProjectFile.updateOne({_id:file._id},{$set:{extractedText,ocrStatus:'complete'}});
    res.json({file:{...publicFile(file),ocrStatus:'complete'},extractedText});
  } catch(err) {
    if(ocrStarted&&file?._id) await ProjectFile.updateOne({_id:file._id},{$set:{ocrStatus:'failed'}}).catch(()=>{});
    next(err instanceof AppError ? err : new AppError(422,'Could not read text from this image. Try a clearer JPG or PNG.'));
  }
}

export async function searchOcrText(req,res,next) {
  try {
    const query=typeof req.query.q==='string'?req.query.q.trim().slice(0,120):'';
    if(query.length<2) throw new AppError(400,'Enter at least two characters to search extracted text');
    const escaped=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const files=await ProjectFile.find({project:req.project._id,ocrStatus:'complete',extractedText:{$regex:escaped,$options:'i'}}).select('+extractedText').populate('uploader','name').sort({createdAt:-1}).limit(50).lean();
    res.json({files:files.map(file=>({...publicFile(file),extractedText:file.extractedText}))});
  } catch(err){next(err)}
}
