import mongoose from 'mongoose';

const joinRequestSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  applicant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  message: { type: String, required: true, trim: true, minlength: 5, maxlength: 1000 },
  status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending', index: true },
  processedAt: { type: Date, default: null }
}, { timestamps: true });

joinRequestSchema.index({ project: 1, applicant: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });
export default mongoose.model('JoinRequest', joinRequestSchema);
