import mongoose from 'mongoose';

const customerNotificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  link: { type: String, default: '' },
  readAt: { type: Date, default: null },
}, { timestamps: true });

customerNotificationSchema.index({ user: 1, createdAt: -1 });

export const CustomerNotification = mongoose.model('CustomerNotification', customerNotificationSchema);
