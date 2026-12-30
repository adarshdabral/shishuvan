import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  provider: { type: String, default: 'cashfree' },
  providerOrderId: { type: String, default: '', index: true },
  providerPaymentId: { type: String, default: '' },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'refund_pending', 'partially_refunded', 'refunded'], default: 'pending', index: true },
  idempotencyKey: { type: String, index: true },
  rawResponse: { type: mongoose.Schema.Types.Mixed },
  verifiedAt: { type: Date },
}, { timestamps: true });

export const Payment = mongoose.model('Payment', paymentSchema);
