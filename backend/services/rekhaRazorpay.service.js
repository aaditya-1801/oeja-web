import Razorpay from 'razorpay';
import crypto from 'node:crypto';
import axios from 'axios';

const providerCredentials = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret || process.env.RAZORPAY_MOCK === 'true'
    || /placeholder|mock/i.test(`${keyId} ${keySecret}`)) {
    throw Object.assign(new Error('Live Razorpay credentials are required for Rekha payments.'), { code: 'REKHA_PAYMENT_PROVIDER_NOT_READY' });
  }
  return { keyId, keySecret };
};

export const getRekhaRazorpay = () => {
  const { keyId, keySecret } = providerCredentials();
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

const refundRequestTimeoutMs = () => {
  const configured = Number(process.env.REKHA_REFUND_PROVIDER_TIMEOUT_MS);
  return Number.isSafeInteger(configured) && configured >= 3_000 && configured <= 60_000 ? configured : 15_000;
};

// Razorpay's current Node SDK does not pass per-request headers through its
// refund resource method. Keep this small client isolated to Rekha refunds so
// the documented provider idempotency header is sent without changing any
// appointment/AskDoc payment behavior or global Razorpay SDK headers.
export const getRekhaRefundProvider = () => {
  const { keyId, keySecret } = providerCredentials();
  const client = axios.create({
    baseURL: 'https://api.razorpay.com/v1',
    auth: { username: keyId, password: keySecret },
    timeout: refundRequestTimeoutMs(),
    headers: { 'Content-Type': 'application/json' },
  });
  const validId = (value) => typeof value === 'string' && /^[A-Za-z0-9_]+$/.test(value);
  return {
    createRefund: async ({ paymentId, amountPaise, idempotencyKey, receipt }) => {
      if (!validId(paymentId) || !Number.isSafeInteger(amountPaise) || amountPaise <= 0
        || typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{10,128}$/.test(idempotencyKey)) {
        throw Object.assign(new Error('Refund provider request parameters are invalid.'), { code: 'REKHA_REFUND_PROVIDER_REQUEST_INVALID', terminal: true });
      }
      const { data } = await client.post(`/payments/${encodeURIComponent(paymentId)}/refund`,
        { amount: amountPaise, receipt }, { headers: { 'X-Refund-Idempotency': idempotencyKey } });
      return data;
    },
    fetchRefund: async ({ paymentId, refundId }) => {
      if (!validId(paymentId) || !validId(refundId)) throw Object.assign(new Error('Refund provider reference is invalid.'), { code: 'REKHA_REFUND_PROVIDER_REFERENCE_INVALID', terminal: true });
      const { data } = await client.get(`/payments/${encodeURIComponent(paymentId)}/refunds/${encodeURIComponent(refundId)}`);
      return data;
    },
    listRefunds: async ({ paymentId }) => {
      if (!validId(paymentId)) throw Object.assign(new Error('Refund provider payment reference is invalid.'), { code: 'REKHA_REFUND_PROVIDER_REFERENCE_INVALID', terminal: true });
      const { data } = await client.get(`/payments/${encodeURIComponent(paymentId)}/refunds`, { params: { count: 100 } });
      return Array.isArray(data?.items) ? data.items : [];
    },
  };
};

const constantTimeHexEqual = (expectedHex, providedHex) => {
  if (typeof providedHex !== 'string' || !/^[a-f0-9]{64}$/i.test(providedHex)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const provided = Buffer.from(providedHex, 'hex');
  return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
};

export const verifyRazorpayPaymentSignature = ({ orderId, paymentId, signature, secret = providerCredentials().keySecret }) => {
  if (![orderId, paymentId].every((value) => typeof value === 'string' && value.trim())) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`, 'utf8').digest('hex');
  return constantTimeHexEqual(expected, signature);
};

export const verifyRazorpayWebhookSignature = ({ rawBody, signature, secret = process.env.RAZORPAY_WEBHOOK_SECRET }) => {
  if (!Buffer.isBuffer(rawBody) || !secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return constantTimeHexEqual(expected, signature);
};

export const getRazorpayEnvironment = () => {
  const { keyId } = providerCredentials();
  if (keyId.startsWith('rzp_test_')) return 'test';
  if (keyId.startsWith('rzp_live_')) return 'live';
  throw Object.assign(new Error('Razorpay key ID has an unsupported environment prefix.'), { code: 'REKHA_PAYMENT_PROVIDER_NOT_READY' });
};
