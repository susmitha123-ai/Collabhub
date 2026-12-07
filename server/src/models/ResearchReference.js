import mongoose from 'mongoose';

const researchReferenceSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  doi: { type: String, required: true, trim: true, lowercase: true },
  title: { type: String, required: true, trim: true, maxlength: 1000 },
  authors: { type: [String], default: [] },
  year: { type: Number, default: null },
  journal: { type: String, default: '', maxlength: 500 },
  tags: { type: [String], default: [] },
  status: { type: String, enum: ['to_read','reading','done'], default: 'to_read' },
  addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });
researchReferenceSchema.index({ project: 1, doi: 1 }, { unique: true });
export default mongoose.model('ResearchReference', researchReferenceSchema);
