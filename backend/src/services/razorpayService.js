import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { env } from '../config/env.js';

const LIVE_API_BASE = 'https://api.razorpay.com/v1';
const TEST_MODE = env.nodeEnv === 'test';
const TEST_KEY_ID = 'rzp_test_shishuvan_simulated';
const TEST_KEY_SECRET = 'shishuvan_test_payment_secret';
const TEST_WEBHOOK_SECRET = 'shishuvan_test_webhook_secret';

export function isRazorpayTestMode() {
  return TEST_MODE;
}

export function isRazorpayConfigured() {
  return TEST_MODE || Boolean(env.razorpayKeyId && env.razorpayKeySecret);
}

export function getPublicKeyId() {
  if (TEST_MODE) return TEST_KEY_ID;
  return env.razorpayKeyId;
}

function getKeySecret() {
  if (TEST_MODE) return TEST_KEY_SECRET;
  return env.razorpayKeySecret;
}

function getWebhookSecret() {
  if (TEST_MODE) return TEST_WEBHOOK_SECRET;
  return env.razorpayWebhookSecret;
}

export function rupeesToPaise(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
    throw new Error('Invalid payment amount');
  }
  return Math.round(amount * 100);
}

export function computeSignature(payload, secret = getKeySecret()) {
  return createHmac('sha256', secret).update(String(payload)).digest('hex');
}

export function safeCompareHex(expectedHex, providedHex) {
  if (typeof providedHex !== 'string' || typeof expectedHex !== 'string') return false;
  // Accept only lowercase/uppercase hex digests of equal length.
  if (!/^[a-f0-9]+$/i.test(providedHex) || expectedHex.length !== providedHex.length) return false;
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(providedHex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** HMAC-SHA256 verification of `order_id|payment_id` using the account secret.
 *  In automated test mode a simulated, order-bound callback token stands in for
 *  the gateway HMAC so no test secret is ever sent to the browser. */
export function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) return false;
  if (TEST_MODE) {
    return paymentId.startsWith('pay_sim_') && signature === `sim_${orderId}|${paymentId}`;
  }
  const expected = computeSignature(`${orderId}|${paymentId}`);
  return safeCompareHex(expected, signature);
}

/** HMAC-SHA256 of a raw webhook body using the dedicated webhook secret. */
export function computeWebhookSignature(rawBody) {
  const secret = getWebhookSecret();
  return secret ? computeSignature(rawBody, secret) : '';
}

/** HMAC-SHA256 verification of the raw webhook body using the webhook secret. */
export function verifyWebhookSignature(rawBody, signature) {
  const expected = computeWebhookSignature(rawBody);
  if (!expected || !rawBody || !signature) return false;
  return safeCompareHex(expected, signature);
}

async function razorpayFetch(path, { method = 'GET', body } = {}) {
  const keyId = env.razorpayKeyId;
  const keySecret = env.razorpayKeySecret;
  if (!keyId || !keySecret) throw new Error('Payment credentials are not configured');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${LIVE_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`Payment gateway error (${response.status}): ${data?.error?.description || 'request failed'}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

/** Create a server-side order for the exact validated cart total. */
export async function createProviderOrder({ amountInr, currency = 'INR', receipt, notes = {} }) {
  const amount = rupeesToPaise(amountInr);
  if (TEST_MODE) {
    return {
      id: `order_sim_${randomBytes(8).toString('hex')}`,
      amount,
      currency,
      receipt,
      status: 'created',
      simulated: true,
    };
  }
  if (!isRazorpayConfigured()) throw new Error('Payment credentials are not configured');
  const data = await razorpayFetch('/orders', {
    method: 'POST',
    body: { amount, currency, receipt, notes, payment_capture: 1 },
  });
  if (!data?.id || data.amount !== amount || data.currency !== currency) {
    throw new Error('Invalid payment order response');
  }
  return { id: data.id, amount: data.amount, currency: data.currency, receipt: data.receipt, status: data.status };
}

/** Fetch and reconcile a captured payment from the server, never trusting client totals. */
export async function fetchProviderPayment(paymentId, expected) {
  if (!paymentId) return null;
  if (TEST_MODE) {
    // Simulated adapter: returns the captured payment that the test dialog claims,
    // only when its signature was already validated against the same order/payment IDs.
    return {
      id: paymentId,
      order_id: expected.orderId,
      amount: expected.amountPaise,
      currency: expected.currency,
      status: 'captured',
      simulated: true,
    };
  }
  const data = await razorpayFetch(`/payments/${encodeURIComponent(paymentId)}`);
  return {
    id: data.id,
    order_id: data.order_id,
    amount: data.amount,
    currency: data.currency,
    status: data.status,
    method: data.method,
  };
}

/** Initiate a refund for a captured payment. Never fabricates success in live mode. */
export async function createProviderRefund({ paymentId, amountInr, reason = '' }) {
  const amount = rupeesToPaise(amountInr);
  if (TEST_MODE) {
    return { id: `refund_sim_${randomBytes(8).toString('hex')}`, amount, status: 'processed', simulated: true };
  }
  if (!paymentId || !isRazorpayConfigured()) throw new Error('Payment credentials are not configured');
  const data = await razorpayFetch(`/payments/${encodeURIComponent(paymentId)}/refunds`, {
    method: 'POST',
    body: { amount, notes: { reason: String(reason).slice(0, 200) } },
  });
  if (!data?.id || data.amount !== amount || !['processed', 'pending'].includes(data.status)) {
    throw new Error('Invalid refund response from payment provider');
  }
  return { id: data.id, amount: data.amount, status: data.status };
}

export function paymentMatchesOrder(payment, expected) {
  return Boolean(
    payment
    && payment.order_id === expected.orderId
    && payment.amount === expected.amountPaise
    && payment.currency === expected.currency
    && payment.status === 'captured'
  );
}
