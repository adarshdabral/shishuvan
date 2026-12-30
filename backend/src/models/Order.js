import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  variant: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductVariant', required: true },
  name: { type: String, required: true },
  sku: { type: String, required: true },
  ageGroupLabel: { type: String, required: true },
  attributes: [{ key: String, value: String }],
  image: { type: String, default: '' },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  lineTotal: { type: Number, required: true, min: 0 },
}, { _id: false });

const addressSnapshotSchema = new mongoose.Schema({
  fullName: String,
  phone: String,
  email: String,
  line1: String,
  line2: String,
  city: String,
  state: String,
  pincode: String,
  country: String,
}, { _id: false });

const statusHistorySchema = new mongoose.Schema({
  status: { type: String, required: true },
  note: { type: String, default: '' },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  at: { type: Date, default: Date.now },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, required: true, unique: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: [orderItemSchema],
  shippingAddress: addressSnapshotSchema,
  subtotal: { type: Number, required: true, min: 0 },
  discountTotal: { type: Number, required: true, min: 0, default: 0 },
  couponCode: { type: String, default: null },
  couponDiscount: { type: Number, default: 0 },
  shippingCharge: { type: Number, default: 0 },
  giftWrap: { type: Boolean, default: false },
  giftWrapCharge: { type: Number, default: 0, min: 0 },
  customMessage: { type: String, default: '' },
  customMessageCharge: { type: Number, default: 0, min: 0 },
  taxTotal: { type: Number, default: 0 },
  grandTotal: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  paymentStatus: { type: String, enum: ['pending', 'paid', 'failed', 'refund_pending', 'partially_refunded', 'refunded'], default: 'pending', index: true },
  fulfillmentStatus: { type: String, enum: ['pending_payment', 'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'return_requested', 'cancelled', 'returned'], default: 'pending_payment', index: true },
  returnRequestedAt: { type: Date, default: null },
  returnReason: { type: String, default: '' },
  inventoryStatus: { type: String, enum: ['reserved', 'released', 'committed'], default: 'reserved', index: true },
  statusHistory: [statusHistorySchema],
  paymentMethod: { type: String, default: 'razorpay' },
  paymentProvider: { type: String, default: 'razorpay' },
  providerOrderId: { type: String, default: '', index: true },
  idempotencyKey: { type: String, default: null },
  paymentNote: { type: String, default: 'Awaiting payment confirmation' },
  placedAt: { type: Date, default: Date.now },
  cancelledAt: { type: Date },
  deliveredAt: { type: Date },
}, { timestamps: true });

orderSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Order = mongoose.model('Order', orderSchema);
