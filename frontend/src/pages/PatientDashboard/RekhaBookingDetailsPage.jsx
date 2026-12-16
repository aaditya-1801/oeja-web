import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  ShieldCheck,
  Star,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import RekhaChatWindow from '../../components/rekha/RekhaChatWindow';
import { loadRazorpaySdk, openRazorpayCheckout } from '../../utils/razorpay';
import {
  cancelRekhaBooking,
  confirmDevRekhaPayment,
  createRekhaPaymentOrder,
  getRekhaBooking,
  getRekhaPaymentStatus,
  settleRekhaFinalBalance,
  submitRekhaRating,
  verifyRekhaPayment,
} from '../../services/rekha.service';

const money = (amountPaise) => (Number.isSafeInteger(amountPaise) ? `₹${(amountPaise / 100).toFixed(2)}` : 'Unavailable');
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
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

export default function RekhaBookingDetailsPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [paymentOwnershipDenied, setPaymentOwnershipDenied] = useState(false);
  const [devFallbackAvailable, setDevFallbackAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSaved, setRatingSaved] = useState(false);
  const mounted = useRef(true);

  const latestPayment = paymentStatus?.payments?.[0];

  const refreshBooking = useCallback(async () => {
    const { data } = await getRekhaBooking(bookingId);
    if (mounted.current) setBooking(data.booking);
    return data.booking;
  }, [bookingId]);

  const refreshStatus = useCallback(async () => {
    try {
      const { data } = await getRekhaPaymentStatus(bookingId);
      if (mounted.current) {
        setPaymentStatus(data);
        setPaymentOwnershipDenied(false);
      }
      return data;
    } catch (err) {
      const status = err.response?.status;
      if (mounted.current) {
        if (status === 404 || status === 403) setPaymentOwnershipDenied(true);
        if (status === 503 && import.meta.env.MODE !== 'production') setDevFallbackAvailable(true);
      }
      return null;
    }
  }, [bookingId]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshBooking(), refreshStatus()]);
  }, [refreshBooking, refreshStatus]);

  useEffect(() => {
    mounted.current = true;
    refreshAll()
      .catch((err) => {
        if (mounted.current) setError(err.response?.data?.message || 'Unable to load booking details.');
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
    return () => { mounted.current = false; };
  }, [refreshAll]);

  const checkStatusUntilSettled = useCallback(async () => {
    setNotice('Payment status is being checked with the server. Do not start another payment while this check is running.');
    for (let attempt = 0; attempt < 8 && mounted.current; attempt += 1) {
      const status = await refreshStatus();
      if (status?.bookingStatus === 'confirmed' || ['cancelled', 'expired'].includes(status?.bookingStatus)) {
        await refreshBooking();
        setNotice(status.bookingStatus === 'confirmed'
          ? 'Payment and booking are confirmed by the server.'
          : 'This booking can no longer be paid.');
        return status;
      }
      await wait(450);
    }
    return null;
  }, [refreshStatus, refreshBooking]);

  const handlePayNow = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const orderKey = getOrCreateOrderKey(bookingId);
      const { data } = await createRekhaPaymentOrder(bookingId, orderKey);
      const loaded = await loadRazorpaySdk();
      if (!loaded) throw new Error('Payment checkout could not be loaded.');
      let callbackPayload;
      try {
        callbackPayload = await openRazorpayCheckout({
          key: data.keyId,
          order_id: data.order.id,
          amount: data.order.amount,
          currency: data.order.currency,
          name: 'Oeja SwasthSetu — Oeja Rekha',
          description: `Upfront booking deposit for ${booking?.hospitalName || booking?.hospital?.name || 'Hospital Visit'}`,
        });
      } catch {
        await checkStatusUntilSettled();
        return;
      }
      try {
        await verifyRekhaPayment(bookingId, callbackPayload);
      } catch {
        // Uncertain callback — wait for authoritative backend status
      }
      await checkStatusUntilSettled();
    } catch (err) {
      if (err.response?.status === 503 && import.meta.env.MODE !== 'production') {
        setDevFallbackAvailable(true);
        setError('Live Razorpay is not configured locally. You can use the Dev Test Upfront Deposit button below to test the full flow.');
      } else {
        setError(err.response?.data?.message || err.message || 'Payment could not be completed.');
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleDevConfirm = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await confirmDevRekhaPayment(bookingId);
      await refreshBooking();
      setNotice('Upfront deposit confirmed (Dev Mode)! Live chat is open & nearby verified helpers have been notified.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm test upfront deposit.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleSettleExtraBalance = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await settleRekhaFinalBalance(bookingId);
      await refreshBooking();
      setNotice('Extra hourly balance settled! Thank you.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not settle balance.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setError('');
    try {
      await cancelRekhaBooking(bookingId);
      await refreshBooking();
      setNotice('Booking cancelled.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not cancel booking.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await submitRekhaRating(bookingId, { stars: ratingStars, comment: ratingComment });
      setRatingSaved(true);
      setNotice('Thank you for rating your Rekha Helper!');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save rating.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const holdExpired = booking?.status === 'pending_payment' && booking?.expiresAt && new Date(booking.expiresAt) <= new Date();
  const missingSnapshot = booking?.status === 'pending_payment' && !booking?.priceSnapshot;
  const canPay = booking?.status === 'pending_payment' && !holdExpired && !missingSnapshot && !paymentOwnershipDenied;
  const retryFailed = latestPayment?.state === 'failed';
  const title = booking?.hospitalName || booking?.hospital?.name || 'Oeja Rekha Visit';

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-5xl p-6 md:p-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link to="/patient/rekha/bookings" className="inline-flex items-center gap-1 text-xs font-bold text-[#0047ab] hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to My Rekha Bookings
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-[#07112e]">Booking details</h1>
          </div>
          {booking && (
            <span className="rounded-full bg-white px-3.5 py-1.5 text-xs font-bold capitalize text-[#10265f] shadow-sm ring-1 ring-[#d2e2f3]">
              {booking.status.replace('_', ' ')}
            </span>
          )}
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 rounded-3xl border bg-white p-10 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading booking…
          </div>
        ) : !booking ? (
          <div className="rounded-3xl border bg-white p-8 text-slate-600">Booking not found.</div>
        ) : (
          <div className="space-y-6">
            {/* ── Step A: Pending Upfront Payment Card ────────────────────── */}
            {booking.status === 'pending_payment' && (
              <section className="rounded-3xl border border-[#c8dcf2] bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#07112e]">{title}</h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {booking.date} at {booking.slotStart} · Expected {booking.expectedHours || 2} hrs
                      {booking.pickupAddress?.locality ? ` · Area: ${booking.pickupAddress.locality}` : ''}
                    </p>
                    {booking.priceSnapshot && (
                      <p className="mt-3 text-lg font-bold text-[#0047ab]">
                        Upfront Booking Deposit: {money(booking.priceSnapshot.totalAmountPaise)}
                      </p>
                    )}
                    {missingSnapshot && (
                      <p className="mt-2 text-sm font-medium text-amber-800">
                        This older booking has no price snapshot and cannot be paid online.
                      </p>
                    )}
                    {holdExpired && !missingSnapshot && (
                      <p className="mt-2 text-sm font-medium text-red-700">
                        This booking can no longer be paid.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canPay && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handlePayNow}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0047ab] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#003a8c] disabled:opacity-60"
                      >
                        <CreditCard className="h-4 w-4" />
                        {retryFailed ? 'Retry payment with same order' : 'Pay securely'}
                      </button>
                    )}
                    {canPay && devFallbackAvailable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleDevConfirm}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                      >
                        Confirm Test Upfront Deposit (Dev)
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCancel}
                      className="rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                    >
                      Cancel booking
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* ── Step B: Confirmed — Helper Status + Live Auditable Chat ─── */}
            {booking.status === 'confirmed' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#cde0f5] bg-white px-5 py-4 shadow-sm">
                  {booking.helper?.name ? (
                    <div className="flex items-center gap-3">
                      {booking.helper.photoUrl ? (
                        <img
                          src={booking.helper.photoUrl}
                          alt={booking.helper.name}
                          className="h-12 w-12 rounded-full object-cover ring-2 ring-emerald-300"
                        />
                      ) : (
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#10265f] text-xs font-bold text-white ring-2 ring-emerald-300">
                          {booking.helper.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#07112e]">
                            Assigned Helper: {booking.helper.name}
                          </p>
                          {booking.helper.helperCode && (
                            <span className="rounded-md bg-[#eaf3ff] px-2 py-0.5 font-mono text-[11px] font-bold text-[#0047ab]">
                              {booking.helper.helperCode}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                            <BadgeCheck className="h-3.5 w-3.5" /> KYC &amp; Police Verified
                          </span>
                          {booking.helper.gender ? ` · ${booking.helper.gender}` : ''}
                          {booking.helper.age ? ` · ${booking.helper.age} yrs` : ''}
                          {booking.helper.locality ? ` · ${booking.helper.locality}` : ''}
                        </p>
                      </div>
                    </div>
                  ) : booking.selectedHelper?.name ? (
                    <div className="flex items-center gap-3">
                      {booking.selectedHelper.photoUrl ? (
                        <img
                          src={booking.selectedHelper.photoUrl}
                          alt={booking.selectedHelper.name}
                          className="h-12 w-12 rounded-full object-cover ring-2 ring-amber-300"
                        />
                      ) : (
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-600 text-xs font-bold text-white">
                          {booking.selectedHelper.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <p className="text-sm font-bold text-[#07112e]">
                          Awaiting acceptance from {booking.selectedHelper.name}{' '}
                          {booking.selectedHelper.helperCode && (
                            <span className="font-mono text-xs text-[#0047ab]">({booking.selectedHelper.helperCode})</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          Chosen verified helper has been notified. You can already share your exact address &amp; map pin in chat below.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                        <Clock className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#07112e]">Waiting for a matching verified Rekha Helper to accept…</p>
                        <p className="text-xs text-slate-500">
                          Sent to online helpers matching your filter — first available helper gets the job. You can already share your exact address &amp; map pin in chat below!
                        </p>
                      </div>
                    </div>
                  )}

                  {booking.priceSnapshot && (
                    <div className="text-right text-xs">
                      <p className="text-slate-500">Upfront Deposit Paid</p>
                      <p className="font-bold text-[#0047ab]">{money(booking.priceSnapshot.totalAmountPaise)}</p>
                    </div>
                  )}
                </div>

                {/* Live Auditable Chat Window (Main Workspace) */}
                <RekhaChatWindow
                  booking={booking}
                  viewerRole="Patient"
                  onBookingUpdated={refreshBooking}
                />

                {/* Final Itemized Hourly Bill & Extra Balance Settlement */}
                {booking.finalBill?.computedAt && (
                  <section className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="flex items-center gap-2 text-lg font-bold text-[#07112e]">
                          <ShieldCheck className="h-5 w-5 text-emerald-600" /> Final Hourly Bill
                        </h2>
                        <p className="mt-1 text-xs text-slate-600">
                          Duration: <strong>{booking.finalBill.actualMinutes} mins</strong>
                          {booking.finalBill.graceMinutesApplied > 0 ? ` (${booking.finalBill.graceMinutesApplied} min free grace applied)` : ''}
                          {' · '}Total: <strong>{money(booking.finalBill.totalAmountPaise)}</strong>
                          {' · '}Upfront Paid: <strong>{money(booking.finalBill.upfrontPaidPaise)}</strong>
                        </p>
                      </div>

                      {booking.finalBill.balanceDuePaise > 0 && booking.finalBill.balancePaymentStatus !== 'paid' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleSettleExtraBalance}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-60"
                        >
                          <CreditCard className="h-4 w-4" />
                          Pay Extra Balance ({money(booking.finalBill.balanceDuePaise)})
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4" /> Fully Paid
                        </span>
                      )}
                    </div>
                  </section>
                )}

                {/* Simple Rating Card after Job Ends */}
                {booking.finalBill?.computedAt && booking.helper && !ratingSaved && (
                  <form onSubmit={handleSubmitRating} className="rounded-3xl border border-[#d2e2f3] bg-white p-6 shadow-sm">
                    <h2 className="text-base font-bold text-[#07112e]">Rate your Rekha Helper</h2>
                    <div className="mt-3 flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRatingStars(star)}
                          className={`rounded-lg p-1.5 ${star <= ratingStars ? 'text-amber-500' : 'text-slate-300'}`}
                        >
                          <Star className="h-6 w-6 fill-current" />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={ratingComment}
                      onChange={(e) => setRatingComment(e.target.value)}
                      placeholder="Optional feedback about your companion…"
                      className="mt-3 w-full rounded-xl border border-[#c8dcf2] px-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="mt-3 rounded-xl bg-[#0047ab] px-4 py-2 text-xs font-bold text-white hover:bg-[#003a8c]"
                    >
                      Submit Rating
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
