import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { env } from '../config/env.js';

const API_VERSION = '2023-08-01';
const TEST_MODE = env.nodeEnv === 'test';
const TEST_WEBHOOK_SECRET = 'shishuvan_test_cashfree_webhook_secret';
const WEBHOOK_TOLERANCE_MS = 10 * 60 * 1000;

export function isCashfreeTestMode() {
  return TEST_MODE;
}

export function getCashfreeEnvironment() {
  if (TEST_MODE) return 'sandbox';
  if (env.cashfreeEnv === 'production' || env.cashfreeEnv === 'sandbox') return env.cashfreeEnv;
  return env.nodeEnv === 'production' ? 'production' : 'sandbox';
}

export function isCashfreeConfigured() {
  if (TEST_MODE) return true;
  return Boolean(env.cashfreeClientId && env.cashfreeClientSecret && env.cashfreeWebhookSecret);
}

function getApiBase() {
  return getCashfreeEnvironment() === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

function getWebhookSecret() {
  return TEST_MODE ? TEST_WEBHOOK_SECRET : env.cashfreeWebhookSecret;
}

export function rupeesToPaise(amount) {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
    throw new Error('Invalid payment amount');
  }
  return Math.round(amount * 100);
}

export function roundRupees(amount) {
  const value = Math.round(Number(amount) * 100) / 100;
  if (!Number.isFinite(value) || value < 0) throw new Error('Invalid payment amount');
  return value;
}

export function safeCompareBase64(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string' || !expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Cashfree webhook signature: Base64(HMAC-SHA256(secret, timestamp + rawBody)). */
export function computeWebhookSignature(rawBody, timestamp, secret = getWebhookSecret()) {
  if (!secret || timestamp == null || timestamp === '') return '';
  return createHmac('sha256', secret).update(`${timestamp}${rawBody}`).digest('base64');
}

export function verifyWebhookSignature(rawBody, signature, timestamp) {
  const expected = computeWebhookSignature(rawBody, timestamp);
  if (!expected || !rawBody || !signature) return false;
  // Reject stale or forged timestamps to prevent webhook replay.
  if (!TEST_MODE) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > WEBHOOK_TOLERANCE_MS) return false;
  }
  return safeCompareBase64(expected, signature);
}

async function cashfreeFetch(path, { method = 'GET', body, idempotencyKey } = {}) {
  if (!isCashfreeConfigured()) throw new Error('Payment credentials are not configured');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${getApiBase()}${path}`, {
      method,
      headers: {
        'x-client-id': env.cashfreeClientId,
        'x-client-secret': env.cashfreeClientSecret,
        'x-api-version': API_VERSION,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(`Payment gateway error (${response.status}): ${data?.message || 'request failed'}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function makeProviderOrderId() {
  // Cashfree order_id allows 3-45 alphanumeric, underscore and hyphen characters.
  return `SV_${Date.now().toString(36).toUpperCase()}_${randomBytes(4).toString('hex').toUpperCase()}`;
}

/** Create a Cashfree hosted-checkout order for the exact server-validated total. */
export async function createProviderOrder({
  amountInr,
  currency = 'INR',
  customerDetails,
  returnUrl,
  notifyUrl,
  orderNote = '',
}) {
  const amount = roundRupees(amountInr);
  const orderId = makeProviderOrderId();
  if (TEST_MODE) {
    return {
      id: orderId,
      cfOrderId: `cf_order_sim_${randomBytes(4).toString('hex')}`,
      paymentSessionId: `session_sim_${randomBytes(8).toString('hex')}`,
      amount: rupeesToPaise(amount),
      currency,
      orderStatus: 'ACTIVE',
      simulated: true,
    };
  }
  const data = await cashfreeFetch('/orders', {
    method: 'POST',
    idempotencyKey: orderId,
    body: {
      order_id: orderId,
      order_amount: amount,
      order_currency: currency,
      customer_details: customerDetails,
      order_meta: {
        ...(returnUrl ? { return_url: returnUrl } : {}),
        ...(notifyUrl ? { notify_url: notifyUrl } : {}),
      },
      ...(orderNote ? { order_note: String(orderNote).slice(0, 250) } : {}),
    },
  });
  if (data?.order_id !== orderId || Number(data.order_amount) !== amount
    || data.order_currency !== currency || !data.payment_session_id) {
    throw new Error('Invalid payment order response');
  }
  return {
    id: data.order_id,
    cfOrderId: String(data.cf_order_id || ''),
    paymentSessionId: data.payment_session_id,
    amount: rupeesToPaise(amount),
    currency,
    orderStatus: data.order_status || 'ACTIVE',
    simulated: false,
  };
}

/** Test-mode callback token bound to the exact provider order and payment ID. */
export function computeSimulatedSignature(orderId, paymentId) {
  return `sim_${orderId}|${paymentId}`;
}

/** Verify a client callback token in test mode without exposing any secret. */
export function verifySimulatedSignature({ orderId, paymentId, signature }) {
  return Boolean(orderId && paymentId && signature === computeSimulatedSignature(orderId, paymentId));
}

/** Authoritative server-side verification of a cf_payment_id against Cashfree. */
export async function fetchProviderPayment(paymentId, expected) {
  if (!paymentId) return null;
  if (TEST_MODE) {
    return {
      id: paymentId,
      order_id: expected.orderId,
      amount: expected.amountPaise,
      currency: expected.currency,
      status: 'SUCCESS',
      simulated: true,
    };
  }
  const data = await cashfreeFetch(`/orders/${encodeURIComponent(expected.orderId)}/payments/${encodeURIComponent(paymentId)}`);
  const paidAmount = data.payment_amount ?? data.order_amount;
  return {
    id: String(data.cf_payment_id || paymentId),
    order_id: data.order_id,
    amount: rupeesToPaise(paidAmount),
    currency: data.payment_currency || data.order_currency,
    status: data.payment_status,
    captured: data.is_captured !== false,
    method: data.payment_group || '',
  };
}

export function paymentMatchesOrder(payment, expected) {
  return Boolean(
    payment
    && String(payment.order_id) === String(expected.orderId)
    && payment.amount === expected.amountPaise
    && String(payment.currency || '').toUpperCase() === String(expected.currency || 'INR').toUpperCase()
    && payment.status === 'SUCCESS'
    && payment.captured !== false
  );
}

/** Initiate a Cashfree refund. Never fabricates success in live mode. */
export async function createProviderRefund({ orderId, paymentId, amountInr, reason = '' }) {
  const amount = roundRupees(amountInr);
  if (TEST_MODE) {
    return {
      id: `refund_sim_${randomBytes(8).toString('hex')}`,
      amount: rupeesToPaise(amount),
      status: 'processed',
      simulated: true,
    };
  }
  if (!orderId || !paymentId || !isCashfreeConfigured()) throw new Error('Payment credentials are not configured');
  const refundId = `SVREF_${randomBytes(6).toString('hex').toUpperCase()}`;
  const data = await cashfreeFetch(`/orders/${encodeURIComponent(orderId)}/refunds`, {
    method: 'POST',
    idempotencyKey: refundId,
    body: {
      refund_amount: amount,
      refund_id: refundId,
      ...(reason ? { refund_note: String(reason).slice(0, 100) } : {}),
    },
  });
  const status = String(data.refund_status || '').toUpperCase();
  return {
    id: String(data.cf_refund_id || data.refund_id || refundId),
    amount: rupeesToPaise(data.refund_amount ?? amount),
    status: status === 'SUCCESS' ? 'processed' : ['PENDING', 'PENDING_APPROVAL', 'ONHOLD'].includes(status) ? 'pending' : 'failed',
  };
}
