import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  authVersion: { type: Number, default: 0, select: false },
  passwordResetOtpHash: { type: String, select: false },
  passwordResetOtpExpiresAt: { type: Date, select: false },
  passwordResetOtpAttempts: { type: Number, default: 0, select: false },
  passwordResetOtpLastSentAt: { type: Date, select: false },
  passwordResetGrantHash: { type: String, select: false },
  passwordResetGrantExpiresAt: { type: Date, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  bio: { type: String, maxlength: 1000, default: '' },
  skills: { type: [String], default: [] },
  interests: { type: [String], default: [] },
  links: { github: { type: String, default: '' }, linkedin: { type: String, default: '' } },
  avatarUrl: { type: String, maxlength: 500, default: '' },
  isBlocked: { type: Boolean, default: false },
  otpHash: { type: String, select: false },
  otpExpiry: { type: Date, select: false },
  otpAttempts: { type: Number, default: 0, select: false },
  otpLastSentAt: { type: Date, select: false },
  emailVerifiedAt: { type: Date, default: null },
  pendingEmail: { type: String, lowercase: true, trim: true, select: false },
  emailChangeOtpHash: { type: String, select: false },
  emailChangeOtpExpiry: { type: Date, select: false },
  emailChangeOtpAttempts: { type: Number, default: 0, select: false },
  emailChangeOtpLastSentAt: { type: Date, select: false }
}, { timestamps: true });

export default mongoose.model('User', userSchema);
