import { z } from 'zod';
import { NewsletterSubscriber } from '../models/NewsletterSubscriber.js';
import { HttpError } from '../utils/httpError.js';

export async function subscribeNewsletter(req, res) {
  const schema = z.object({
    email: z.string().trim().email().max(160),
    consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required to subscribe' }) }),
  });
  const { email } = schema.parse(req.body);
  const normalized = email.toLowerCase();
  const existing = await NewsletterSubscriber.findOne({ email: normalized });
  if (existing && !existing.unsubscribedAt) {
    return res.json({ success: true, alreadySubscribed: true, message: 'You are already subscribed.' });
  }
  if (existing) {
    existing.consent = true;
    existing.unsubscribedAt = null;
    await existing.save();
    return res.status(201).json({ success: true, message: 'Welcome back! You are subscribed.' });
  }
  await NewsletterSubscriber.create({ email: normalized, consent: true, source: 'homepage' });
  res.status(201).json({ success: true, message: 'You are subscribed. Thank you!' });
}

export async function listNewsletterSubscribers(_req, res) {
  const subscribers = await NewsletterSubscriber.find({ unsubscribedAt: null }).sort({ createdAt: -1 }).select('email consent createdAt source');
  res.json({ success: true, subscribers, total: subscribers.length });
}
