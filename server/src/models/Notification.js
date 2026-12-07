import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },
  text: { type: String, required: true, maxlength: 300 },
  link: { type: String, required: true, maxlength: 300 },
  isRead: { type: Boolean, default: false, index: true }
}, { timestamps: true });
notificationSchema.index({ user: 1, createdAt: -1 });
export default mongoose.model('Notification', notificationSchema);
