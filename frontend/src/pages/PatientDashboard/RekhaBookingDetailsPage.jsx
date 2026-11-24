import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import { loadRazorpaySdk, openRazorpayCheckout } from '../../utils/razorpay';
import { cancelRekhaBooking, createRekhaPaymentOrder, getRekhaBooking, getRekhaMeetingCode, getRekhaPaymentStatus, verifyRekhaPayment } from '../../services/rekha.service';

const money = (amountPaise) => Number.isSafeInteger(amountPaise) ? `₹${(amountPaise / 100).toFixed(2)}` : 'Unavailable';
const keyForBooking = (bookingId) => `oeja-rekha-payment-idempotency:${bookingId}`;
const getOrCreateOrderKey = (bookingId) => {
  const storageKey = keyForBooking(bookingId);
  let key = window.sessionStorage.getItem(storageKey);
  if (!key) {
    key = `rekha-${bookingId}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    window.sessionStorage.setItem(storageKey, key);
  }
  return key;
};
const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

export default function RekhaBookingDetailsPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [pendingCallback, setPendingCallback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelMessage, setCancelMessage] = useState('');
  const [meetingCodeInfo, setMeetingCodeInfo] = useState(null);
  const [meetingCodeError, setMeetingCodeError] = useState('');
  const mounted = useRef(true);
  const latestPayment = paymentStatus?.payments?.[0];

  const refreshStatus = useCallback(async () => {
    const { data } = await getRekhaPaymentStatus(bookingId);
    if (mounted.current) setPaymentStatus(data);
    return data;
  }, [bookingId]);

  const refreshBooking = useCallback(async () => {
    const { data } = await getRekhaBooking(bookingId);
    if (mounted.current) setBooking(data.booking);
    return data.booking;
  }, [bookingId]);

  const checkStatusUntilSettled = useCallback(async () => {
    setNotice('Payment status is being checked with the server. Do not start another payment while this check is running.');
    for (let attempt = 0; attempt < 8 && mounted.current; attempt += 1) {
      try {
        const status = await refreshStatus();
        if (status.bookingStatus === 'confirmed' || ['cancelled', 'expired'].includes(status.bookingStatus)) {
          await refreshBooking();
          if (status.bookingStatus === 'confirmed') setPendingCallback(null);
          setNotice(status.bookingStatus === 'confirmed' ? 'Payment confirmed and booking confirmed.' : 'This booking can no longer be paid.');
          return status;
        }
        const payment = status.payments?.[0];
        if (payment?.captureState === 'captured') {
          setNotice('Payment was captured. Booking confirmation is still pending; keep checking this page.');
        }
      } catch {
        if (mounted.current) setError('Payment status is temporarily unavailable. Use “Check status” to retry. Do not pay again while status is uncertain.');
      }
      if (attempt < 7) await wait(1500);
    }
    if (mounted.current) setNotice('Payment is not confirmed yet. You can safely check status again; do not create a new payment order.');
    return null;
  }, [refreshBooking, refreshStatus]);

  useEffect(() => {
    if (booking?.status !== 'confirmed' || !booking.helper || booking.visitStatus !== 'assigned') {
      setMeetingCodeInfo(null);
      setMeetingCodeError('');
      return;
    }
    getRekhaMeetingCode(bookingId)
      .then(({ data }) => { if (mounted.current) setMeetingCodeInfo(data); })
      .catch((error) => { if (mounted.current) setMeetingCodeError(error.response?.status === 404 ? 'The meeting code is not available for this booking.' : 'Could not load the meeting code. Retry shortly.'); });
  }, [bookingId, booking?.status, booking?.helper, booking?.visitStatus]);

  useEffect(() => {
    mounted.current = true;
    Promise.allSettled([refreshBooking(), refreshStatus()]).then((results) => {
      const bookingResult = results[0];
      if (bookingResult.status === 'rejected') setError(bookingResult.reason?.response?.data?.message || 'Could not load this booking.');
      if (results[1].status === 'rejected') setError(results[1].reason?.response?.status === 404
        ? 'Payment details are available to the booking creator only.'
        : 'Payment status is temporarily unavailable. Retry the status check before paying.');
    }).finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, [refreshBooking, refreshStatus]);

  const verifyCallback = async (callback) => {
    setPendingCallback(callback);
    setBusy(true);
    setError('');
    setNotice('Verifying payment with the server…');
    try {
      await verifyRekhaPayment(bookingId, {
        razorpay_order_id: callback.razorpay_order_id,
        razorpay_payment_id: callback.razorpay_payment_id,
        razorpay_signature: callback.razorpay_signature,
      });
      setPendingCallback(null);
      await checkStatusUntilSettled();
    } catch {
      setError('We could not confirm the verification response. Retry verification or check payment status; do not pay again.');
      await checkStatusUntilSettled();
    } finally { if (mounted.current) setBusy(false); }
  };

  const startCheckout = async () => {
    if (busy || !booking?._id || booking.status !== 'pending_payment' || !booking.priceSnapshot || latestPayment?.captureState === 'captured' || latestPayment?.captureState === 'authorized' || latestPayment?.state === 'reconciliation_required' || latestPayment?.state === 'order_pending') return;
    setBusy(true); setError(''); setNotice('');
    try {
      const orderResponse = await createRekhaPaymentOrder(bookingId, getOrCreateOrderKey(bookingId));
      const { data } = orderResponse;
      if (!data.order?.id || !data.keyId || !Number.isSafeInteger(data.order.amount) || data.order.amount !== booking.priceSnapshot.totalAmountPaise || data.order.currency !== booking.priceSnapshot.currency) {
        throw new Error('Payment order does not match this booking price snapshot.');
      }
      if (data.payment?.state === 'order_created' && orderResponse.status === 200) {
        setPaymentStatus((current) => ({ bookingStatus: current?.bookingStatus || 'pending_payment', payments: [{ state: data.payment.state, captureState: 'pending', amountPaise: data.payment.amountPaise, currency: data.payment.currency }, ...(current?.payments || []).slice(1)] }));
        setNotice('A payment order already exists and may have been used. Check payment status before opening checkout again.');
        return;
      }
      setPaymentStatus((current) => ({ bookingStatus: current?.bookingStatus || 'pending_payment', payments: [{ state: data.payment?.state || 'order_created', captureState: data.payment?.captureState || 'pending', amountPaise: data.payment?.amountPaise || data.order.amount, currency: data.payment?.currency || data.order.currency }, ...(current?.payments || []).slice(1)] }));
      const loaded = await loadRazorpaySdk();
      if (!loaded) {
        setNotice('Checkout could not load. The payment order was retained; check status before attempting payment again.');
        return;
      }
      setNotice('Opening secure checkout…');
      const callback = await openRazorpayCheckout({
        key: data.keyId,
        amount: data.order.amount,
        currency: data.order.currency,
        order_id: data.order.id,
        name: 'Oeja SwasthSetu',
        description: `OejaRekha ${booking.durationCode?.replace('_', ' ')} hospital assistance`,
        notes: { source: 'oeja_rekha', booking_id: bookingId },
        theme: { color: '#2563eb' },
      });
      await verifyCallback(callback);
    } catch (checkoutError) {
      if (checkoutError?.message === 'Payment was cancelled.') {
        setNotice('Checkout was closed. Checking whether a payment was completed…');
        await checkStatusUntilSettled();
      } else if (checkoutError?.response?.status === 409) {
        setError('This booking already has a payment attempt that may still be processing. Check payment status before retrying.');
        await refreshStatus().catch(() => {});
      } else {
        setError(checkoutError?.response?.status >= 500
          ? 'Payment could not be started or verified. Check status before retrying; the same order identity will be reused.'
          : checkoutError?.message || 'Checkout was interrupted. Check status before retrying.');
        await refreshStatus().catch(() => {});
      }
    } finally { if (mounted.current) setBusy(false); }
  };

  const retryVerification = () => pendingCallback && verifyCallback(pendingCallback);

  const cancelBooking = async () => {
    setBusy(true); setError(''); setCancelMessage('');
    try {
      await cancelRekhaBooking(bookingId);
      await refreshBooking();
      await refreshStatus().catch(() => {});
      setCancelMessage('Booking cancelled and the reserved slot is being released. Refund execution is not available in this screen; contact support if a payment was captured.');
    } catch (cancelError) { setError(cancelError.response?.data?.message || 'Could not cancel this booking.'); }
    finally { if (mounted.current) setBusy(false); }
  };

  const snapshot = booking?.priceSnapshot;
  const canPay = booking?.status === 'pending_payment' && paymentStatus?.bookingStatus === 'pending_payment'
    && booking?.expiresAt && new Date(booking.expiresAt) > new Date() && snapshot && paymentStatus;
  const paymentIsUncertain = ['order_pending', 'order_created', 'reconciliation_required', 'authorized'].includes(latestPayment?.state)
    || latestPayment?.captureState === 'authorized'
    || (latestPayment?.captureState === 'captured' && booking?.status === 'pending_payment');

  return <div className="flex min-h-screen bg-slate-50"><Sidebar /><main className="mx-auto w-full max-w-4xl p-6 md:p-10">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Booking details</h1></div><Link to="/patient/rekha/bookings" className="rounded-xl border bg-white px-4 py-2 font-semibold text-blue-800">My bookings</Link></div>
    {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl bg-blue-50 p-4 text-blue-900">{notice}</p>}
    {cancelMessage && <p role="status" className="mb-4 rounded-xl bg-amber-50 p-4 text-amber-900">{cancelMessage}</p>}
    {loading ? <p>Loading booking…</p> : !booking ? <section className="rounded-2xl border bg-white p-6">Booking details are unavailable for this account. <Link className="font-semibold text-blue-700" to="/patient/rekha/bookings">Return to your bookings</Link></section> : <>
      <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm md:p-7">
        <div><h2 className="text-xl font-bold">{booking.hospital?.name || 'Hospital'}</h2><p className="mt-1 text-slate-600">{booking.department} · {booking.durationCode?.replace('_', ' ')} · {booking.date} at {booking.slotStart}</p><p className="mt-2">Booking status: <strong>{booking.status?.replaceAll('_', ' ')}</strong></p>{booking.visitStatus && booking.visitStatus !== 'unassigned' && <p className="mt-1 text-sm">Visit status: <strong>{booking.visitStatus.replaceAll('_', ' ')}</strong></p>}{booking.helper?.name && <p className="mt-2 font-semibold text-emerald-800">Assigned Helper: {booking.helper.name}</p>}{booking.expiresAt && booking.status === 'pending_payment' && <p className="text-sm text-amber-800">Your booking hold expires {new Date(booking.expiresAt).toLocaleTimeString()}.</p>}</div>
        {booking.status === 'confirmed' && booking.helper && booking.visitStatus === 'assigned' && <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><h3 className="font-bold text-emerald-900">Meeting code</h3>{meetingCodeInfo ? <><p className="mt-2 text-3xl font-black tracking-[.35em] text-emerald-950">{meetingCodeInfo.meetingCode}</p><p className="mt-2 text-sm text-emerald-800">Share this four-digit code with your assigned Helper at the hospital. Helpers cannot retrieve it from the app.</p></> : <p className="mt-2 text-sm text-emerald-800">{meetingCodeError || 'Loading your private meeting code…'}</p>}</section>}
        {snapshot ? <div className="rounded-xl bg-slate-50 p-4"><h3 className="font-bold">Price snapshot · version {snapshot.pricingConfigVersion}</h3><ul className="mt-2 space-y-1 text-sm">{snapshot.components?.map((component) => <li key={component.code} className="flex justify-between gap-4"><span>{component.code.replaceAll('_', ' ')}</span><span>{money(component.amountPaise)}</span></li>)}</ul><p className="mt-3 flex justify-between border-t pt-3 font-bold"><span>Total ({snapshot.currency})</span><span>{money(snapshot.totalAmountPaise)}</span></p><p className="mt-1 text-xs text-slate-500">Price and currency come from the server-created immutable booking snapshot.</p></div> : <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">This older booking has no price snapshot and cannot be paid online.</p>}
        {paymentStatus && latestPayment && <div className="rounded-xl border p-4"><h3 className="font-semibold">Payment status</h3><p className="mt-1 capitalize">{latestPayment.captureState === 'captured' ? 'Captured' : latestPayment.state?.replaceAll('_', ' ')}</p>{latestPayment.captureState === 'captured' && booking.status !== 'confirmed' && <p className="mt-2 text-sm text-amber-800">Payment was captured; booking confirmation is pending. Do not pay again.</p>}{latestPayment.state === 'failed' && <p className="mt-2 text-sm text-slate-600">The previous attempt failed. You may retry using the same order.</p>}</div>}
        {paymentStatus?.bookingStatus === 'confirmed' || booking.status === 'confirmed' ? <div role="status" className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-900">Payment and booking are confirmed by the server.</div> : null}
        {canPay && paymentStatus && latestPayment?.captureState !== 'captured' && !paymentIsUncertain && <button type="button" onClick={startCheckout} disabled={busy} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Checking payment…' : latestPayment?.state === 'failed' ? 'Retry payment with same order' : 'Pay securely'}</button>}
        {paymentIsUncertain && booking.status === 'pending_payment' && <button type="button" onClick={checkStatusUntilSettled} disabled={busy} className="rounded-xl border border-blue-200 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">{busy ? 'Checking…' : 'Check payment status'}</button>}
        {booking.status === 'pending_payment' && !paymentStatus && <button type="button" onClick={() => refreshStatus().then(() => setError('')).catch(() => setError('Payment status is still unavailable. Do not create a new payment attempt.'))} disabled={busy} className="rounded-xl border border-blue-200 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">Retry loading payment status</button>}
        {pendingCallback && <button type="button" onClick={retryVerification} disabled={busy} className="ml-2 rounded-xl border px-4 py-2 font-semibold disabled:opacity-50">Retry callback verification</button>}
        {booking.status === 'pending_payment' && !snapshot && <p className="text-sm text-slate-600">This booking predates payment snapshots and cannot be charged.</p>}
        {['pending_payment', 'confirmed'].includes(booking.status) && <div><button type="button" onClick={cancelBooking} disabled={busy} className="rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-700 disabled:opacity-50">Cancel booking</button><p className="mt-2 text-xs text-slate-500">Refund eligibility and execution are not handled by this checkout screen. Contact support about captured payments.</p></div>}
      </section>
    </>}
  </main></div>;
}
