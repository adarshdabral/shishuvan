import mongoose from 'mongoose';

const refundSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true, min: 0.01 },
  type: { type: String, enum: ['provider', 'offline'], required: true },
  status: { type: String, enum: ['processed', 'pending'], required: true },
  providerRefundId: { type: String, default: '' },
  reference: { type: String, default: '' },
  reason: { type: String, required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export const Refund = mongoose.model('Refund', refundSchema);
