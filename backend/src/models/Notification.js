import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  type: { type: String, required: true }, // new_order, low_stock, out_of_stock, payment_status, cancellation, refund, new_customer
  title: { type: String, required: true },
  message: { type: String, required: true },
  link: { type: String, default: '' },
  isRead: { type: Boolean, default: false, index: true },
  meta: { type: mongoose.Schema.Types.Mixed },
}, { timestamps: true });

export const Notification = mongoose.model('Notification', notificationSchema);
