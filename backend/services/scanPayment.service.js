import { createHmac, timingSafeEqual } from 'node:crypto';
import ScanCase from '../models/ScanCase.js';
import Payment from '../models/Payment.js';
import Refund from '../models/Refund.js';
import { razorpayInstance } from './payment.service.js';

const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const objectId = (value) => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const keySecret = () => process.env.RAZORPAY_KEY_SECRET?.trim() || '';
const digest = (value) => createHmac('sha256', keySecret()).update(value).digest();
const signatureMatches = (value, signature) =>
  typeof signature === 'string' && /^[a-f0-9]{64}$/i.test(signature) && timingSafeEqual(digest(value), Buffer.from(signature, 'hex'));
const paise = (scanCase) => Math.round(Number(scanCase.paymentHold?.amountInr) * 100);

function publicBase() {
  try {
    const url = new URL(process.env.OEJASCAN_PUBLIC_API_BASE_URL);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/+$/, '');
    }
  } catch { /* Checkout remains unavailable without a public HTTPS URL. */ }
  return '';
}

export function scanPaymentAvailable() {
  return Boolean(razorpayInstance && keySecret() && publicBase() &&
    process.env.OEJASCAN_RAZORPAY_MANUAL_CAPTURE === 'true' &&
    (!process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || process.env.OEJASCAN_ALLOW_RAZORPAY_TEST === 'true'));
}

function requireGateway(scanCase) {
  if (!razorpayInstance || scanCase.paymentHold?.provider !== 'razorpay') {
    throw error(503, 'Verified payment authorization is unavailable for this case.');
  }
}

function checkoutToken(scanCase, expires) {
  return digest(`scan-checkout:${scanCase._id}:${scanCase.paymentHold.razorpayOrderId}:${expires}`).toString('hex');
}

export async function startScanPayment(scanCase) {
  requireGateway(scanCase);
  if (!scanPaymentAvailable()) throw error(503, 'Scan checkout is unavailable.');
  let hold = scanCase.paymentHold;
  if (['authorized_hold', 'captured'].includes(hold.status)) return { status: hold.status };
  if (hold.status !== 'order_created' || !['started', 'uploaded', 'ops_download_pending'].includes(scanCase.status)) {
    throw error(409, 'This case is not open for payment authorization.');
  }
  if (!hold.razorpayOrderId) {
    const now = new Date();
    const lease = new Date(now.getTime() + 60_000);
    const claimed = await ScanCase.findOneAndUpdate({
      _id: scanCase._id, 'paymentHold.status': 'order_created', 'paymentHold.razorpayOrderId': '',
      $or: [{ 'paymentHold.orderLeaseUntil': null }, { 'paymentHold.orderLeaseUntil': { $lt: now } }],
    }, { $set: { 'paymentHold.orderLeaseUntil': lease } }, { new: true });
    if (!claimed) throw error(409, 'Checkout is being prepared. Please try again.');
    const receipt = `scan_${scanCase._id}`;
    try {
      // Search the deterministic receipt to recover an order after an interrupted provider response.
      const prior = await razorpayInstance.orders.all({ receipt, count: 10 });
      const matches = (prior.items || []).filter((item) => item.receipt === receipt);
      if (matches.length > 1) throw error(409, 'Multiple provider orders require reconciliation.');
      const order = matches[0] ?? await razorpayInstance.orders.create({
        amount: paise(scanCase), currency: 'INR', receipt, payment_capture: 0,
      });
      if (!/^order_[a-z0-9]+$/i.test(order.id) || order.amount !== paise(scanCase) || order.currency !== 'INR') {
        throw error(502, 'Razorpay order does not match the scan quote.');
      }
      const saved = await ScanCase.findOneAndUpdate({ _id: scanCase._id, 'paymentHold.orderLeaseUntil': lease },
        { $set: { 'paymentHold.razorpayOrderId': order.id }, $unset: { 'paymentHold.orderLeaseUntil': '' } }, { new: true });
      if (!saved) throw error(409, 'Checkout was updated. Refresh the case.');
      hold = saved.paymentHold;
    } catch (failure) {
      await ScanCase.updateOne({ _id: scanCase._id, 'paymentHold.orderLeaseUntil': lease }, { $unset: { 'paymentHold.orderLeaseUntil': '' } });
      throw failure;
    }
  }
  const expires = Date.now() + 15 * 60_000;
  const token = digest(`scan-checkout:${scanCase._id}:${hold.razorpayOrderId}:${expires}`).toString('hex');
  return { status: 'order_created', checkoutUrl: `${publicBase()}/scan/checkout/${scanCase._id}/${expires}/${token}` };
}

export async function scanCheckoutFromTicket({ id, expires, token }, allowCallback = false) {
  if (!objectId(id) || !/^\d{13}$/.test(expires) || Number(expires) < Date.now() || !scanPaymentAvailable()) return null;
  const scanCase = await ScanCase.findById(id);
  if (scanCase?.paymentHold?.provider !== 'razorpay' ||
      (!allowCallback && scanCase.paymentHold.status !== 'order_created') ||
      !signatureMatches(`scan-checkout:${id}:${scanCase.paymentHold.razorpayOrderId}:${expires}`, token) ||
      checkoutToken(scanCase, expires) !== token) return null;
  return scanCase;
}

export function renderScanCheckout(scanCase, nonce) {
  const config = JSON.stringify({
    key: process.env.RAZORPAY_KEY_ID,
    currency: 'INR',
    amount: paise(scanCase),
    name: 'OejaScan',
    description: 'Authorize a hold for a second opinion',
    order_id: scanCase.paymentHold.razorpayOrderId,
  }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>OejaScan payment authorization</title><main><h1>Authorize OejaScan payment</h1>
    <p>Return to OejaScan after authorizing the hold.</p><button id="pay">Open Razorpay</button><p id="status" role="status"></p></main>
    <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
    <script nonce="${nonce}">
      const options = ${config};
      const status = document.getElementById('status');
      document.getElementById('pay').onclick = function () {
        if (!window.Razorpay) { status.textContent = 'Razorpay could not load. Refresh to try again.'; return; }
        new window.Razorpay({ ...options, handler: async (payment) => {
          status.textContent = 'Verifying authorization…';
          try {
            const response = await fetch(window.location.pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment) });
            status.textContent = response.ok ? 'Authorization verified. Return to OejaScan.' : 'Return to OejaScan to check the payment status before trying again.';
          } catch { status.textContent = 'Return to OejaScan to check the payment status.'; }
        } }).open();
      };
    </script></html>`;
}

function matchesPayment(scanCase, payment) {
  return Boolean(payment?.id && payment.order_id === scanCase.paymentHold.razorpayOrderId &&
    payment.amount === paise(scanCase) && payment.currency === 'INR');
}

async function recordAuthorized(scanCase, payment) {
  if (!matchesPayment(scanCase, payment) || payment.status !== 'authorized') {
    throw error(409, 'An uncaptured Razorpay authorization has not been verified.');
  }
  const saved = await ScanCase.findOneAndUpdate({
    _id: scanCase._id, 'paymentHold.status': 'order_created', 'paymentHold.razorpayOrderId': payment.order_id,
    status: { $in: ['started', 'uploaded', 'ops_download_pending'] },
  }, { $set: {
    'paymentHold.status': 'authorized_hold', 'paymentHold.razorpayPaymentId': payment.id, 'paymentHold.authorizedAt': new Date(),
    paymentId: scanCase._id,
  } }, { new: true });
  const current = saved ?? await ScanCase.findById(scanCase._id);
  if (current?.paymentHold?.razorpayPaymentId !== payment.id || current.paymentHold.status !== 'authorized_hold') {
    throw error(409, 'The case no longer accepts this authorization.');
  }
  await Payment.updateOne({ _id: scanCase._id }, { $setOnInsert: {
    patient: scanCase.patientProfile, amount: paise(scanCase) / 100, currency: 'INR',
    razorpayOrderId: payment.order_id, razorpayPaymentId: payment.id, status: 'Pending',
  } }, { upsert: true });
  return { status: 'authorized_hold' };
}

export async function verifyScanPayment(scanCase, body) {
  requireGateway(scanCase);
  const { razorpay_payment_id: paymentId, razorpay_order_id: orderId, razorpay_signature: signature } = body ?? {};
  if (typeof paymentId !== 'string' || !/^pay_[a-z0-9]+$/i.test(paymentId) ||
      orderId !== scanCase.paymentHold.razorpayOrderId || !signatureMatches(`${orderId}|${paymentId}`, signature)) {
    throw error(400, 'Payment signature did not match the case.');
  }
  return recordAuthorized(scanCase, await razorpayInstance.payments.fetch(paymentId));
}

export async function scanPaymentStatus(scanCase) {
  const hold = scanCase.paymentHold;
  if (hold?.provider !== 'razorpay') return { status: 'unavailable' };
  if (hold.status === 'order_created' && hold.razorpayOrderId && razorpayInstance) {
    const payments = await razorpayInstance.orders.fetchPayments(hold.razorpayOrderId);
    const authorized = payments.items?.find((payment) => payment.status === 'authorized' && matchesPayment(scanCase, payment));
    if (authorized) return recordAuthorized(scanCase, authorized);
  }
  if (hold.status === 'release_pending' && razorpayInstance && hold.razorpayPaymentId) {
    const payment = await razorpayInstance.payments.fetch(hold.razorpayPaymentId);
    if (matchesPayment(scanCase, payment) && payment.status === 'failed') {
      await ScanCase.updateOne({ _id: scanCase._id, 'paymentHold.status': 'release_pending' },
        { $set: { 'paymentHold.status': 'released' } });
      return { status: 'released' };
    }
  }
  if (hold.status === 'refund_pending' && razorpayInstance) return reconcileRefund(scanCase);
  return { status: hold.status };
}

async function reconcileRefund(scanCase, initiate = false) {
  const hold = scanCase.paymentHold;
  const payment = await razorpayInstance.payments.fetch(hold.razorpayPaymentId);
  if (!matchesPayment(scanCase, payment)) return { status: 'refund_pending' };
  const receipt = `scan_refund_${scanCase._id}`;
  const refunds = await razorpayInstance.payments.fetchMultipleRefund(payment.id, { count: 20 });
  let refund = refunds.items?.find(item => item.receipt === receipt);
  if (!refund && initiate && payment.status === 'captured' && payment.amount_refunded === 0) {
    refund = await razorpayInstance.payments.refund(payment.id, { amount: paise(scanCase), receipt });
  }
  if (!refund || refund.payment_id !== payment.id || refund.amount !== paise(scanCase) || refund.status !== 'processed') {
    return { status: 'refund_pending' };
  }
  await Refund.updateOne({ _id: scanCase._id }, { $setOnInsert: {
    case: scanCase._id, payment: scanCase.paymentId, amount: paise(scanCase) / 100, currency: 'INR',
    reason: 'OejaScan case closed', status: 'processed', gatewayRefundId: refund.id,
  } }, { upsert: true });
  await ScanCase.updateOne({ _id: scanCase._id, 'paymentHold.status': 'refund_pending' }, { $set: {
    'paymentHold.status': 'refunded', 'paymentHold.refundedAt': new Date(), 'paymentHold.refundId': refund.id,
    status: 'refunded', refunded: true,
  } });
  return { status: 'refunded' };
}

export async function captureScanPayment(scanCase) {
  requireGateway(scanCase);
  const paymentId = scanCase.paymentHold.razorpayPaymentId;
  let payment = await razorpayInstance.payments.fetch(paymentId);
  if (!matchesPayment(scanCase, payment)) throw error(409, 'Razorpay payment does not match this scan case.');
  if (payment.status === 'authorized') payment = await razorpayInstance.payments.capture(paymentId, paise(scanCase), 'INR');
  if (!matchesPayment(scanCase, payment) || payment.status !== 'captured' || Number(payment.amount_refunded) !== 0) {
    throw error(409, 'Capture could not be confirmed.');
  }
  const result = await ScanCase.updateOne({ _id: scanCase._id, 'paymentHold.status': 'authorized_hold' },
    { $set: { 'paymentHold.status': 'captured', 'paymentHold.capturedAt': new Date() } });
  return result.modifiedCount === 1;
}

export async function rejectScanPayment(scanCase) {
  if (scanCase.paymentHold?.provider !== 'razorpay') return;
  if (scanCase.paymentHold.status === 'authorized_hold') {
    // Razorpay releases an uncaptured authorization when it expires. This is not a refund of a charge.
    scanCase.paymentHold.status = 'release_pending';
  } else if (scanCase.paymentHold.status === 'captured') {
    // Persist the request for reconciliation before an external refund is attempted.
    const claimed = await ScanCase.findOneAndUpdate({ _id: scanCase._id, 'paymentHold.status': 'captured' },
      { $set: { 'paymentHold.status': 'refund_pending' } }, { new: true });
    scanCase.paymentHold.status = 'refund_pending';
    if (claimed && razorpayInstance) {
      try {
        const outcome = await reconcileRefund(claimed, true);
        if (outcome.status === 'refunded') {
          scanCase.paymentHold.status = 'refunded';
          scanCase.status = 'refunded';
          scanCase.refunded = true;
        }
      } catch {
        // Keep refund pending for reconciliation. Never label an unverified refund completed.
      }
    }
  }
}
