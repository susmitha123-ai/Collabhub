import mongoose from 'mongoose';

const projectFileSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  storedName: { type: String, required: true, unique: true, select: false },
  originalName: { type: String, required: true, maxlength: 255 },
  contentType: { type: String, required: true },
  extension: { type: String, required: true, enum: ['pdf','jpg','png','docx','csv','txt'] },
  size: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
  uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  extractedText: { type: String, default: '', select: false },
  ocrStatus: { type: String, enum: ['not_requested','processing','complete','failed'], default: 'not_requested' }
}, { timestamps: true });

projectFileSchema.index({ project: 1, createdAt: -1 });
projectFileSchema.index({ project: 1, extractedText: 'text' });
export default mongoose.model('ProjectFile', projectFileSchema);
