import mongoose from 'mongoose';

const subscriberSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  consent: { type: Boolean, required: true },
  source: { type: String, default: 'homepage' },
  unsubscribedAt: { type: Date, default: null },
}, { timestamps: true });

export const NewsletterSubscriber = mongoose.model('NewsletterSubscriber', subscriberSchema);
