import mongoose from 'mongoose';

const variantSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  sku: { type: String, required: true, trim: true, uppercase: true, unique: true },
  ageGroupLabel: { type: String, required: true, trim: true }, // e.g. "3-4 years"
  minAgeMonths: { type: Number, required: true, min: 0 },
  maxAgeMonths: { type: Number, required: true, min: 0 },
  price: { type: Number, required: true, min: 0 }, // INR
  discountedPrice: { type: Number, min: 0, default: null },
  stock: { type: Number, required: true, min: 0, default: 0 },
  lowStockThreshold: { type: Number, default: 5, min: 0 },
  attributes: [{ key: String, value: String }],
  images: [{ url: String, alt: String }],
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

variantSchema.index({ product: 1, minAgeMonths: 1, maxAgeMonths: 1 });
variantSchema.index({ ageGroupLabel: 1 });
variantSchema.index({ price: 1 });

variantSchema.pre('validate', function (next) {
  if (this.maxAgeMonths < this.minAgeMonths) {
    return next(new Error('maxAgeMonths must be >= minAgeMonths'));
  }
  if (this.discountedPrice !== null && this.discountedPrice !== undefined && this.discountedPrice > this.price) {
    return next(new Error('discountedPrice cannot be greater than price'));
  }
  next();
});

variantSchema.virtual('effectivePrice').get(function () {
  return (this.discountedPrice !== null && this.discountedPrice !== undefined) ? this.discountedPrice : this.price;
});

export const ProductVariant = mongoose.model('ProductVariant', variantSchema);
