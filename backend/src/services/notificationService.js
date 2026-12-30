import { CustomerNotification } from '../models/CustomerNotification.js';
import { Notification } from '../models/Notification.js';
import { env } from '../config/env.js';

const webhookUrl = (process.env.NOTIFICATION_WEBHOOK_URL || '').trim();

// Customer notifications are stored in the customer's in-app inbox. An optional
// external delivery webhook can be configured for email/SMS by the operator;
// nothing external is sent in test mode or when no webhook is configured.
export async function notifyCustomer({ user, type, title, message, link = '' }) {
  const doc = await CustomerNotification.create({ user, type, title, message, link });
  if (webhookUrl && env.nodeEnv !== 'test') {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'customer', user: String(user), type, title, message, link }),
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      console.error('Customer notification webhook failed:', error?.message || error);
    }
  }
  return doc;
}

export async function notifyAdmin({ type, title, message, link = '' }) {
  return Notification.create({ type, title, message, link });
}
