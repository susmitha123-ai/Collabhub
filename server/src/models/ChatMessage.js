import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 }
}, { timestamps: true });
schema.index({ project: 1, createdAt: -1 });
export default mongoose.model('ChatMessage', schema);
