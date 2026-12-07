import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 3000, default: '' },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  deadline: { type: Date, default: null },
  status: { type: String, enum: ['todo', 'doing', 'done'], default: 'todo', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reminderSentFor: { type: Date, default: null, select: false },
  reminderLockFor: { type: Date, default: null, select: false }
}, { timestamps: true });

taskSchema.index({ status: 1, deadline: 1 });

export default mongoose.model('Task', taskSchema);
