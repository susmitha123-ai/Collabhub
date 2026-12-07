import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 4, maxlength: 120 },
  description: { type: String, required: true, trim: true, minlength: 20, maxlength: 5000 },
  requiredSkills: { type: [String], default: [] },
  domain: { type: String, trim: true, maxlength: 80, default: '' },
  teamSize: { type: Number, required: true, min: 1, max: 50 },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  removedMembers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [], select: false },
  status: { type: String, enum: ['open', 'closed'], default: 'open', index: true }
}, { timestamps: true });

export default mongoose.model('Project', projectSchema);
