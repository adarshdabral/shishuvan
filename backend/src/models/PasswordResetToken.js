import mongoose from 'mongoose';

const passwordResetSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  createdByIp: { type: String, default: '' },
}, { timestamps: true });

export const PasswordResetToken = mongoose.model('PasswordResetToken', passwordResetSchema);
