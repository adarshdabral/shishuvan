import mongoose from 'mongoose';
import { AGE_GROUP_LABEL_MAX_LENGTH } from '../lib/ageGroups.js';

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  alt: { type: String, default: '' },
  isPrimary: { type: Boolean, default: false },
  sortOrder: { type: Number, default: 0 },
}, { _id: false });

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
  description: { type: String, default: '' },
  shortDescription: { type: String, default: '' },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
  gender: { type: String, enum: ['boys', 'girls', 'unisex'], default: 'unisex', index: true },
  ageGroups: [{ type: String, trim: true, minlength: 1, maxlength: AGE_GROUP_LABEL_MAX_LENGTH, index: true }],
  ageGroupSource: { type: String, enum: ['manual', 'derived'], default: null },
  images: [imageSchema],
  specifications: [{ key: String, value: String }],
  commonAttributes: [{ key: String, value: String }],
  tags: [{ type: String, trim: true, lowercase: true }],
  isActive: { type: Boolean, default: true, index: true },
  isArchived: { type: Boolean, default: false, index: true },
  isFeatured: { type: Boolean, default: false, index: true },
  averageRating: { type: Number, default: 0 },
  reviewCount: { type: Number, default: 0 },
  totalSold: { type: Number, default: 0 },
}, { timestamps: true });

productSchema.index({ name: 'text', description: 'text', tags: 'text' });
productSchema.index({ isActive: 1, isArchived: 1 });

export const Product = mongoose.model('Product', productSchema);
