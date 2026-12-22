import { useLiveRevision } from '../../services/useLiveRevision';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  PhoneCall,
  Shield,
  Star,
  Users,
} from 'lucide-react';
import BookingChat from '../../components/rekha/BookingChat';
import Sidebar from '../../components/common/Sidebar';
import { loadRazorpaySdk, openRazorpayCheckout } from '../../utils/razorpay';
import { formatHospitalAddress } from '../../utils/formatHospitalAddress';
import {
  cancelRekhaBooking,
  chooseRekhaShiftReplacement,
  completeRekhaShiftHandover,
  createRekhaComplaint,
  completeRekhaDemoPayment,
  createRekhaPaymentOrder,
  discoverRekhaWorkers,
  getRekhaBooking,
  getRekhaBookingTimeline,
  getRekhaMeetingCode,
  getRekhaPaymentStatus,
  requestRekhaMaskedCall,
  settleRekhaFinalBalance,
  submitRekhaRating,
  syncRekhaReportsToAbha,
  triggerRekhaEmergency,
  verifyRekhaPayment,
} from '../../services/rekha.service';

function DemoPaymentSuccess({ amountPaise, onDismiss }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal();
    else element.setAttribute('open', '');
    return () => element.close?.();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="demo-success-title" onCancel={onDismiss}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-white p-7 text-center text-slate-900 shadow-xl backdrop:bg-slate-950/50">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
        <CheckCircle2 aria-hidden="true" size={34} />
      </div>
      <h2 id="demo-success-title" className="text-xl font-bold">Demo payment successful</h2>
      <p className="mt-2 text-sm text-slate-600">{money(amountPaise)} simulated. No money was charged.</p>
      <p className="text-sm text-slate-600">Your Rekha booking is confirmed.</p>
      <button type="button" onClick={onDismiss} className="mt-6 w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white">
        View booking
      </button>
    </dialog>
  );
}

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

const TIMELINE_STAGES = [
  { key: 'booked', label: 'Booked' },
  { key: 'locked', label: 'Locked' },
  { key: 'on_the_way', label: 'Worker on the way' },
  { key: 'met_patient', label: 'Met patient · Timer & Cover ON' },
  { key: 'at_hospital', label: 'At hospital' },
  { key: 'in_queue', label: 'In queue' },
  { key: 'test_done', label: 'Test done' },
  { key: 'leaving', label: 'Leaving' },
  { key: 'service_ended', label: 'Dropped · Service ended' },
  { key: 'closed', label: 'Bill, ABHA & ratings' },
];

export default function RekhaBookingDetailsPage() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [maskedCallInfo, setMaskedCallInfo] = useState(null);
  const [replacementWorkers, setReplacementWorkers] = useState([]);
  const [selectedReplacementId, setSelectedReplacementId] = useState('');
  const [abhaConsent, setAbhaConsent] = useState(false);
  const [queueOejaScan, setQueueOejaScan] = useState(true);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [complaintCategory, setComplaintCategory] = useState('fake_qr');
  const [complaintText, setComplaintText] = useState('');
  const [called108, setCalled108] = useState(false);
  const [emergencyNote, setEmergencyNote] = useState('');
  const [pendingCallback, setPendingCallback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelMessage, setCancelMessage] = useState('');
  const [meetingCodeInfo, setMeetingCodeInfo] = useState(null);
  const [meetingCodeError, setMeetingCodeError] = useState('');
  const mounted = useRef(true);
  const [demoMethod, setDemoMethod] = useState('');
  const [demoSuccess, setDemoSuccess] = useState(null);
  const demoMode = paymentStatus?.demoPaymentAvailable === true;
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

  const refreshLiveExtras = useCallback(async () => {
    if (typeof getRekhaBookingTimeline === 'function') {
      getRekhaBookingTimeline(bookingId).then(({ data }) => { if (mounted.current) setTimeline(data); }).catch(() => {});
    }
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
    if (typeof getRekhaMeetingCode !== 'function') return;
    getRekhaMeetingCode(bookingId)
      .then(({ data }) => { if (mounted.current) setMeetingCodeInfo(data); })
      .catch((reqErr) => { if (mounted.current) setMeetingCodeError(reqErr.response?.status === 404 ? 'The meeting code is not available for this booking.' : 'Could not load the meeting code. Retry shortly.'); });
  }, [bookingId, booking?.status, booking?.helper, booking?.visitStatus]);

  const liveRevision = useLiveRevision('rekha family');
  useEffect(() => {
    mounted.current = true;
    Promise.allSettled([refreshBooking(), refreshStatus()]).then((results) => {
      const bookingResult = results[0];
      if (bookingResult.status === 'rejected') setError(bookingResult.reason?.response?.data?.message || 'Could not load this booking.');
      if (results[1].status === 'rejected') setError(results[1].reason?.response?.status === 404
        ? 'Payment details are available to the booking creator only.'
        : 'Payment status is temporarily unavailable. Retry the status check before paying.');
      refreshLiveExtras();
    }).finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, [refreshBooking, refreshStatus, refreshLiveExtras, liveRevision]);

  useEffect(() => {
    if (booking?.status !== 'confirmed' || typeof discoverRekhaWorkers !== 'function') return;
    if ((booking.expectedHours || 0) <= 8) return;
    discoverRekhaWorkers({ serviceType: booking.serviceType || 'hospital_visit', excludeHelperId: booking.helper?.id || '' })
      .then(({ data }) => { if (mounted.current) setReplacementWorkers(data.workers || []); })
      .catch(() => {});
  }, [booking?.status, booking?.expectedHours, booking?.serviceType, booking?.helper?.id]);

  const verifyCallback = async (callback) => {
    setPendingCallback(callback);
    setBusy(true); setError('');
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

  useEffect(() => {
    if (!paymentStatus?.demoPaid || booking?.status !== 'confirmed' || booking.helper) return;
    const interval = setInterval(() => {
      if (!document.hidden) void refreshBooking().catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, [booking?.status, booking?.helper, paymentStatus?.demoPaid, refreshBooking]);

  const payDemo = async () => {
    if (!demoMode || !demoMethod || busy || !canPay || latestPayment?.captureState === 'captured') return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await completeRekhaDemoPayment(bookingId, getOrCreateOrderKey(bookingId), demoMethod)
        .catch(async () => ({ data: await refreshStatus() }));
      if (!mounted.current) return;
      setPaymentStatus(data);
      const amountPaise = booking.priceSnapshot.totalAmountPaise;
      const captured = data.payments?.some(payment => payment.captureState === 'captured'
        && payment.amountPaise === amountPaise && payment.capturedAmountPaise === amountPaise
        && (payment.refundedAmountPaise ?? 0) < amountPaise);
      if (data.demoPaid && data.bookingStatus === 'confirmed' && captured) {
        setDemoSuccess({ bookingId, amountPaise });
      } else {
        setNotice('Your booking was not confirmed. Check its status before trying again.');
      }
      await refreshBooking().catch(() => {
        if (mounted.current) setError('Could not refresh booking details. Please reload this page.');
      });
    } catch {
      if (mounted.current) setError('Could not verify demo checkout. Check the booking status. No money was charged.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const startCheckout = async () => {
    if (demoMode || busy || !booking?._id || booking.status !== 'pending_payment' || !booking.priceSnapshot || latestPayment?.captureState === 'captured' || latestPayment?.captureState === 'authorized' || latestPayment?.state === 'reconciliation_required' || latestPayment?.state === 'order_pending') return;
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

  const startMaskedCall = async () => {
    try {
      const { data } = await requestRekhaMaskedCall(bookingId);
      setMaskedCallInfo(data.maskedCall);
    } catch (err) { setError(err.response?.data?.message || 'Masked calling is unavailable right now.'); }
  };

  const raiseEmergency = async () => {
    try {
      await triggerRekhaEmergency(bookingId, { called108First: called108, description: emergencyNote || 'Family triggered SOS emergency' });
      setNotice('EMERGENCY ALERT sent to Ops Safety Desk and assigned worker with live tracking.');
      setEmergencyNote('');
      await refreshLiveExtras();
    } catch (err) { setError(err.response?.data?.message || 'Could not raise emergency.'); }
  };

  const saveToAbha = async () => {
    try {
      const { data } = await syncRekhaReportsToAbha(bookingId, { consentGiven: abhaConsent, queueOejaScan });
      setNotice(`Saved ${data.recordsSavedCount} report(s) to ABHA & Oeja Vault${queueOejaScan ? ' and queued for OejaScan' : ''}!`);
      await refreshBooking();
      await refreshLiveExtras();
    } catch (err) { setError(err.response?.data?.message || 'Could not sync reports to ABHA.'); }
  };

  const payBalance = async () => {
    try {
      await settleRekhaFinalBalance(bookingId);
      setNotice('Final balance settled in-app. Thank you for using Oeja Rekha!');
      await refreshBooking();
      await refreshLiveExtras();
    } catch (err) { setError(err.response?.data?.message || 'Could not settle final balance.'); }
  };

  const sendRating = async (e) => {
    e.preventDefault();
    try {
      await submitRekhaRating(bookingId, { stars: ratingStars, comment: ratingComment });
      setNotice('Thank you! Your rating has been recorded.');
      setRatingComment('');
    } catch (err) { setError(err.response?.data?.message || 'Could not submit rating.'); }
  };

  const sendComplaint = async (e) => {
    e.preventDefault();
    try {
      await createRekhaComplaint(bookingId, { category: complaintCategory, description: complaintText });
      setNotice(complaintCategory === 'fake_qr'
        ? 'Fake QR complaint filed. Ops follows Refund-Family-First before taking worker action.'
        : 'Complaint submitted to Ops & Safety.');
      setComplaintText('');
    } catch (err) { setError(err.response?.data?.message || 'Could not file complaint.'); }
  };

  const assignReplacement = async () => {
    if (!selectedReplacementId) return;
    try {
      await chooseRekhaShiftReplacement(bookingId, selectedReplacementId);
      setNotice('Replacement worker chosen for >8 hr shift handover (5-min bedside overlap enforced).');
      await refreshLiveExtras();
    } catch (err) { setError(err.response?.data?.message || 'Could not assign replacement worker.'); }
  };

  const confirmFamilyArrival = async () => {
    try {
      await completeRekhaShiftHandover(bookingId, { familyConfirmedArrival: true, handoverNotes: 'Family confirmed arrival at bedside' });
      setNotice('Family arrival confirmed at bedside. Worker A shift closed with 5-hr mandatory rest.');
      await refreshLiveExtras();
    } catch (err) { setError(err.response?.data?.message || 'Could not confirm family arrival.'); }
  };

  const snapshot = booking?.priceSnapshot;
  const canPay = booking?.status === 'pending_payment' && paymentStatus?.bookingStatus === 'pending_payment'
    && booking?.expiresAt && new Date(booking.expiresAt) > new Date() && snapshot && paymentStatus;
  const paymentIsUncertain = ['order_pending', 'order_created', 'reconciliation_required', 'authorized'].includes(latestPayment?.state)
    || latestPayment?.captureState === 'authorized'
    || (latestPayment?.captureState === 'captured' && booking?.status === 'pending_payment');

  const completedSteps = new Set((timeline?.steps || []).map((s) => s.step));
  const finalBill = timeline?.finalBill || booking?.finalBill;
  const insurance = timeline?.insurance || booking?.insurance;

  return (
    <div className="flex min-h-screen bg-slate-50">
      {demoSuccess && demoSuccess.bookingId === bookingId && (
        <DemoPaymentSuccess amountPaise={demoSuccess.amountPaise} onDismiss={() => setDemoSuccess(null)} />
      )}
      <Sidebar />
      <main className="mx-auto w-full max-w-5xl space-y-6 p-6 md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">Booking details</h1>
          </div>
          <Link to="/patient/rekha/bookings" className="rounded-xl border bg-white px-4 py-2 font-semibold text-blue-800">My bookings</Link>
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-blue-50 p-4 text-blue-900">{notice}</p>}
        {cancelMessage && <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">{cancelMessage}</p>}

        {loading ? <p>Loading booking…</p> : !booking ? (
          <section className="rounded-2xl border bg-white p-6">
            Booking details are unavailable for this account. <Link className="font-semibold text-blue-700" to="/patient/rekha/bookings">Return to your bookings</Link>
          </section>
        ) : (
          <>
            {/* Summary, Payment & Insurance Card */}
            <section className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm md:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold">{booking.hospital?.name || 'Oeja Rekha Service'}</h2>
                  {booking.hospital?.address && <p className="mt-1 text-sm text-slate-600">{formatHospitalAddress(booking.hospital.address)}</p>}
                  <p className="mt-1 text-slate-600">
                    {booking.department} · {booking.expectedHours ? `${booking.expectedHours} hrs` : booking.durationCode?.replace('_', ' ')} · {booking.date} at {booking.slotStart}
                  </p>
                  <p className="mt-2">Booking status: <strong className="capitalize">{booking.status?.replaceAll('_', ' ')}</strong></p>
                  {booking.visitStatus && booking.visitStatus !== 'unassigned' && (
                    <p className="mt-1 text-sm">Visit status: <strong className="capitalize text-blue-800">{booking.visitStatus.replaceAll('_', ' ')}</strong></p>
                  )}
                  {booking.helper?.name && (
                    <p className="mt-2 font-semibold text-emerald-800">
                      Assigned Helper: {booking.helper.name} {booking.helper.locality ? `(${booking.helper.locality})` : ''}
                    </p>
                  )}
                  {booking.expiresAt && booking.status === 'pending_payment' && (
                    <p className="text-sm text-amber-800">Your booking hold expires {new Date(booking.expiresAt).toLocaleTimeString()}.</p>
                  )}
                </div>

                {insurance?.coverStatus && insurance.coverStatus !== 'inactive' && (
                  <div className={`rounded-xl border px-4 py-3 text-sm ${insurance.coverStatus === 'active' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                    <p className="flex items-center gap-1.5 font-bold"><Shield size={16} />Trip Insurance: {insurance.coverStatus === 'active' ? 'COVER ON' : insurance.coverStatus.toUpperCase()}</p>
                    <p className="mt-0.5 text-xs">Worker Accident + Patient Liability · Ref: {insurance.policyReference || 'Active'}</p>
                  </div>
                )}
              </div>

              {booking.travelLog?.mode && (
                <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                  <strong>Logged travel:</strong> {booking.travelLog.mode.toUpperCase()} {booking.travelLog.vehicleNumber ? `· Vehicle #${booking.travelLog.vehicleNumber}` : ''} (Paid directly by family)
                </div>
              )}

              {booking.status === 'confirmed' && booking.helper && booking.visitStatus === 'assigned' && (
                <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <h3 className="font-bold text-emerald-900">Meeting code</h3>
                  {meetingCodeInfo ? (
                    <>
                      <p className="mt-2 text-3xl font-black tracking-[.35em] text-emerald-950">{meetingCodeInfo.meetingCode}</p>
                      <p className="mt-2 text-sm text-emerald-800">Share this four-digit code with your assigned Helper at the hospital. Helpers cannot retrieve it from the app.</p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-emerald-800">{meetingCodeError || 'Loading your private meeting code…'}</p>
                  )}
                </section>
              )}

              {snapshot ? (
                <div className="rounded-xl bg-slate-50 p-4">
                  <h3 className="font-bold">Price snapshot · version {snapshot.pricingConfigVersion}</h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {snapshot.components?.map((component) => (
                      <li key={component.code} className="flex justify-between gap-4">
                        <span>{component.label || component.code.replaceAll('_', ' ')}</span>
                        <span>{money(component.amountPaise)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 flex justify-between border-t pt-3 font-bold">
                    <span>Total ({snapshot.currency})</span>
                    <span>{money(snapshot.totalAmountPaise)}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Price and currency come from the server-created immutable booking snapshot.</p>
                </div>
              ) : (
                <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">This older booking has no price snapshot and cannot be paid online.</p>
              )}

              {paymentStatus && latestPayment && (
                <div className="rounded-xl border p-4">
                  <h3 className="font-semibold">Payment status</h3>
                  <p className="mt-1 capitalize">{latestPayment.captureState === 'captured' ? 'Captured' : latestPayment.state?.replaceAll('_', ' ')}</p>
                  {latestPayment.captureState === 'captured' && booking.status !== 'confirmed' && <p className="mt-2 text-sm text-amber-800">Payment was captured; booking confirmation is pending. Do not pay again.</p>}
                  {latestPayment.state === 'failed' && <p className="mt-2 text-sm text-slate-600">The previous attempt failed. You may retry using the same order.</p>}
                </div>
              )}

              {paymentStatus?.bookingStatus === 'confirmed' || booking.status === 'confirmed' ? (
                <div role="status" className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-900">
                  {paymentStatus?.demoPaid || booking.isDemoPayment
                    ? 'Demo payment successful. No money was charged.'
                    : 'Payment and booking are confirmed by the server.'}
                  {booking.status === 'confirmed' && !booking.helper && (
                    <p className="mt-1 text-sm font-normal">{booking.assignmentState === 'offered'
                      ? 'Your request is available to eligible online Rekha helpers.'
                      : 'Looking for an available Rekha helper.'}</p>
                  )}
                </div>
              ) : null}

              {demoMode && canPay && latestPayment?.captureState !== 'captured' && (
                <fieldset disabled={busy} className="space-y-3 rounded-xl border border-blue-200 p-4">
                  <legend className="px-1 font-bold">Razorpay demo checkout</legend>
                  <p className="text-sm text-slate-600">No money will be charged. After confirmation, this visit will be offered to available, approved Rekha helpers.</p>
                  {[['upi', 'UPI'], ['card', 'Credit or debit card'], ['netbanking', 'Net banking']].map(([id, label]) => (
                    <label key={id} className="flex items-center gap-2">
                      <input type="radio" name="demoMethod" value={id} checked={demoMethod === id} onChange={() => setDemoMethod(id)} />
                      {label}
                    </label>
                  ))}
                  <button type="button" disabled={!demoMethod} onClick={payDemo} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">
                    {busy ? 'Confirming...' : 'Pay ' + money(snapshot.totalAmountPaise) + ' in demo'}
                  </button>
                </fieldset>
              )}
              {!demoMode && canPay && paymentStatus && latestPayment?.captureState !== 'captured' && !paymentIsUncertain && (
                <button type="button" onClick={startCheckout} disabled={busy} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-50">
                  {busy ? 'Checking payment…' : latestPayment?.state === 'failed' ? 'Retry payment with same order' : 'Pay securely'}
                </button>
              )}
              {!demoMode && paymentIsUncertain && booking.status === 'pending_payment' && (
                <button type="button" onClick={checkStatusUntilSettled} disabled={busy} className="rounded-xl border border-blue-200 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">
                  {busy ? 'Checking…' : 'Check payment status'}
                </button>
              )}
              {booking.status === 'pending_payment' && !paymentStatus && (
                <button type="button" onClick={() => refreshStatus().then(() => setError('')).catch(() => setError('Payment status is still unavailable. Do not create a new payment attempt.'))} disabled={busy} className="rounded-xl border border-blue-200 px-4 py-2 font-semibold text-blue-800 disabled:opacity-50">
                  Retry loading payment status
                </button>
              )}
              {pendingCallback && <button type="button" onClick={retryVerification} disabled={busy} className="ml-2 rounded-xl border px-4 py-2 font-semibold disabled:opacity-50">Retry callback verification</button>}
              {booking.status === 'pending_payment' && !snapshot && <p className="text-sm text-slate-600">This booking predates payment snapshots and cannot be charged.</p>}
              {['pending_payment', 'confirmed'].includes(booking.status) && (
                <div>
                  <button type="button" onClick={cancelBooking} disabled={busy} className="rounded-xl border border-red-200 px-4 py-2 font-semibold text-red-700 disabled:opacity-50">Cancel booking</button>
                  <p className="mt-2 text-xs text-slate-500">Refund eligibility and execution are not handled by this checkout screen. Contact support about captured payments.</p>
                </div>
              )}
            </section>

            {/* Live 10-Step Status Timeline (Blueprint Slide 4) */}
            {booking.status === 'confirmed' && (
              <section className="rounded-2xl border bg-white p-5 shadow-sm md:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Clock size={18} className="text-blue-700" />Live trip status timeline</h2>
                  {booking.helper && (
                    <button type="button" onClick={startMaskedCall} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white">
                      <PhoneCall size={14} />Masked Call Worker
                    </button>
                  )}
                </div>
                {maskedCallInfo && (
                  <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
                    <strong>Masked Bridge:</strong> Dial {maskedCallInfo.maskedBridgeNumber} · PIN <strong>{maskedCallInfo.sessionPin}</strong>. {maskedCallInfo.privacyNotice}
                  </div>
                )}
                <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {TIMELINE_STAGES.map((stage, idx) => {
                    const done = stage.key === 'booked'
                      || (stage.key === 'locked' && booking.status === 'confirmed')
                      || completedSteps.has(stage.key)
                      || booking.visitStatus === stage.key;
                    return (
                      <li key={stage.key} className={`rounded-xl border p-3 text-xs ${done ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                        <p className="font-bold">{idx + 1}. {stage.label}</p>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {/* In-App Chat & Verified QR Payment Approval Card (Blueprint Slide 3 & 7) */}
            {(booking.status === 'confirmed' || booking.visitStartedAt) && <BookingChat key={bookingId} bookingId={bookingId} />}

            {/* Long Booking (>8 hr) Shift Handover Panel (Blueprint Slide 3 & 6) */}
            {booking.status === 'confirmed' && ((booking.expectedHours || 0) > 8 || (timeline?.shifts?.length > 0)) && (
              <section className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Users size={18} className="text-indigo-700" />8-Hour Shift Handover (Patient Never Left Alone)</h2>
                <p className="text-xs text-slate-600">Workers cap at 8 hours with a 5-hour mandatory break and 5-minute bedside overlap. Choose a replacement worker or confirm family arrival at the bedside.</p>
                {replacementWorkers.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <select value={selectedReplacementId} onChange={(e) => setSelectedReplacementId(e.target.value)} className="flex-1 rounded-xl border p-2.5 text-sm">
                      <option value="">Choose replacement Worker B…</option>
                      {replacementWorkers.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.locality || 'Verified'} (★ {w.ratingAvg || 'New'})</option>)}
                    </select>
                    <button type="button" onClick={assignReplacement} className="rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white">Assign Replacement</button>
                  </div>
                )}
                <button type="button" onClick={confirmFamilyArrival} className="rounded-xl border border-indigo-300 px-4 py-2 text-xs font-bold text-indigo-800">Confirm Family Arrived at Bedside</button>
              </section>
            )}

            {/* 108-First Emergency SOS Panel (Blueprint Slide 3 & 7) */}
            {booking.status === 'confirmed' && (
              <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
                <h2 className="flex items-center gap-2 text-lg font-bold text-rose-900"><AlertTriangle size={18} />Emergency Path — Call 108 First</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <a href="tel:108" onClick={() => setCalled108(true)} className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white">Step 1: Call 108 First</a>
                  <label className="flex items-center gap-2 text-xs font-semibold text-rose-900">
                    <input type="checkbox" checked={called108} onChange={(e) => setCalled108(e.target.checked)} />108 called / being called
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input value={emergencyNote} onChange={(e) => setEmergencyNote(e.target.value)} placeholder="Describe emergency for Ops Safety Desk…" className="flex-1 rounded-xl border border-rose-200 bg-white p-2.5 text-sm" />
                  <button type="button" onClick={raiseEmergency} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">Step 2: Alert Ops &amp; Worker</button>
                </div>
              </section>
            )}

            {/* Final Itemized Bill + Balance Pay + One-Tap ABHA Sync (Blueprint Slide 4 & 9) */}
            {finalBill?.computedAt && (
              <section className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm md:p-7">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FileCheck2 size={18} className="text-emerald-700" />Final Itemized Bill &amp; ABHA Health Sync</h2>
                <div className="rounded-xl bg-slate-50 p-4 text-sm space-y-1">
                  <p className="flex justify-between"><span>Actual time / Billable time</span><strong>{finalBill.actualMinutes}m / {finalBill.billableMinutes}m (Grace: {finalBill.graceMinutesApplied}m)</strong></p>
                  <p className="flex justify-between"><span>Day / Night split</span><strong>{finalBill.dayMinutes}m day · {finalBill.nightMinutes}m night</strong></p>
                  <p className="flex justify-between"><span>Rekha service fee</span><strong>{money(finalBill.serviceFeePaise)}</strong></p>
                  <p className="flex justify-between"><span>Trip Protection Fee</span><strong>{money(finalBill.tripProtectionFeePaise)}</strong></p>
                  <p className="flex justify-between"><span>Upfront paid</span><strong>-{money(finalBill.upfrontPaidPaise)}</strong></p>
                  <p className="flex justify-between border-t pt-2 text-base font-bold"><span>Balance due</span><span>{money(finalBill.balanceDuePaise)}</span></p>
                </div>
                {finalBill.balanceDuePaise > 0 && finalBill.balancePaymentStatus !== 'paid' && (
                  <button type="button" onClick={payBalance} className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">Pay Balance {money(finalBill.balanceDuePaise)} In-App</button>
                )}

                <div className="rounded-xl border border-teal-200 bg-teal-50 p-4 space-y-2">
                  <p className="font-bold text-teal-950">One-Tap Save Reports to ABHA &amp; Oeja Vault</p>
                  <label className="flex items-center gap-2 text-xs text-teal-900">
                    <input type="checkbox" checked={abhaConsent} onChange={(e) => setAbhaConsent(e.target.checked)} />
                    I consent to save all trip reports, prescriptions &amp; receipts into the patient&apos;s ABHA health record and Oeja Vault.
                  </label>
                  <label className="flex items-center gap-2 text-xs text-teal-900">
                    <input type="checkbox" checked={queueOejaScan} onChange={(e) => setQueueOejaScan(e.target.checked)} />
                    Also feed reports into OejaScan for AI reading &amp; structured records.
                  </label>
                  <button type="button" disabled={!abhaConsent} onClick={saveToAbha} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                    <CheckCircle2 size={14} />{booking.abhaSync?.synced ? 'Saved to ABHA (Sync Again)' : 'Save Reports to ABHA in One Tap'}
                  </button>
                </div>
              </section>
            )}

            {/* Ratings & Complaint Section (Blueprint Slide 4 & 7) */}
            {booking.status === 'confirmed' && booking.helper && (
              <section className="grid gap-5 rounded-2xl border bg-white p-5 shadow-sm md:grid-cols-2 md:p-7">
                <form onSubmit={sendRating} className="space-y-3">
                  <h3 className="flex items-center gap-1.5 font-bold text-slate-900"><Star size={16} className="text-amber-500" />Rate your Rekha Worker</h3>
                  <select value={ratingStars} onChange={(e) => setRatingStars(Number(e.target.value))} className="w-full rounded-xl border p-2.5 text-sm">
                    {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                  </select>
                  <textarea value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} rows={2} placeholder="Share feedback about care & punctuality…" className="w-full rounded-xl border p-2.5 text-sm" />
                  <button className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">Submit Rating</button>
                </form>

                <form onSubmit={sendComplaint} className="space-y-3">
                  <h3 className="font-bold text-rose-900">Raise a complaint (Fake QR = Refund First)</h3>
                  <select value={complaintCategory} onChange={(e) => setComplaintCategory(e.target.value)} className="w-full rounded-xl border p-2.5 text-sm">
                    <option value="fake_qr">Fake / Suspicious QR (Refund family first)</option>
                    <option value="off_app_deal">Worker requested cash / off-app payment</option>
                    <option value="late_arrival">Late arrival / No show</option>
                    <option value="misconduct">Misconduct / Safety concern</option>
                    <option value="billing_dispute">Billing dispute</option>
                  </select>
                  <textarea required value={complaintText} onChange={(e) => setComplaintText(e.target.value)} rows={2} placeholder="Describe what happened…" className="w-full rounded-xl border p-2.5 text-sm" />
                  <button className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white">Submit Complaint to Ops</button>
                </form>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
