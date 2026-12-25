import mongoose from 'mongoose';

const cartItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  variant: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductVariant', required: true },
  quantity: { type: Number, required: true, min: 1 },
  // Snapshot fields for display convenience; authoritative price is revalidated from variant at checkout
  priceSnapshot: { type: Number, required: true, min: 0 },
  nameSnapshot: { type: String, default: '' },
  ageGroupSnapshot: { type: String, default: '' },
  imageSnapshot: { type: String, default: '' },
}, { _id: true });

const cartSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  items: [cartItemSchema],
  couponCode: { type: String, default: null },
  // Optional pre-checkout extras. Prices are always resolved server-side from Settings.
  giftWrap: { type: Boolean, default: false },
  customMessage: { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true });

export const Cart = mongoose.model('Cart', cartSchema);
