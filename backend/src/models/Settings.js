import mongoose from 'mongoose';

// One document per deployment (key: 'store'). Managed by admins, read by the storefront.
const settingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'store', immutable: true },
  giftWrap: {
    enabled: { type: Boolean, default: true },
    price: { type: Number, default: 49, min: 0 },
    label: { type: String, default: 'Gift wrap' },
    description: { type: String, default: 'Wrapped in soft tissue with a ribbon and a not-to-be-opened-by-cheerful label.' },
  },
  customMessage: {
    enabled: { type: Boolean, default: true },
    price: { type: Number, default: 0, min: 0 },
    maxLength: { type: Number, default: 200, min: 1, max: 500 },
    label: { type: String, default: 'Custom message' },
    description: { type: String, default: 'A handwritten note tucked in with the order.' },
  },
}, { timestamps: true });

export const Settings = mongoose.model('Settings', settingsSchema);

export const DEFAULT_STORE_SETTINGS = {
  giftWrap: {
    enabled: true,
    price: 49,
    label: 'Gift wrap',
    description: 'Wrapped in soft tissue with a ribbon and a not-to-be-opened-by-cheerful label.',
  },
  customMessage: {
    enabled: true,
    price: 0,
    maxLength: 200,
    label: 'Custom message',
    description: 'A handwritten note tucked in with the order.',
  },
};
