import mongoose from 'mongoose';

const discountSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  type: { type: String, enum: ['percentage', 'fixed'], required: true },
  value: { type: Number, required: true, min: 0 },
  minOrderValue: { type: Number, default: 0 },
  maxDiscountAmount: { type: Number, default: null },
  startsAt: { type: Date, default: null },
  endsAt: { type: Date, default: null },
  isActive: { type: Boolean, default: true },
  applicableProducts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  applicableCategories: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Category' }],
  // Optional: restrict to specific variant SKUs/age labels if needed
  applicableAgeGroups: [{ type: String }],
  priority: { type: Number, default: 0 },
}, { timestamps: true });

export const Discount = mongoose.model('Discount', discountSchema);
