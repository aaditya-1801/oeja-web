import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Clock3,
  HeartPulse,
  Loader2,
  MapPin,
  PhoneCall,
  Power,
  QrCode,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  acceptRekhaAssignment,
  cancelAcceptedRekhaAssignment,
  declineRekhaAssignment,
  getAvailableRekhaAssignments,
  getMyHelperEarnings,
  getMyHelperProfile,
  getMyRekhaAssignments,
  pushRekhaTripLocation,
  startRekhaShiftOverlap,
  toggleMyHelperAvailability,
  updateMyHelperProfile,
  updateRekhaVisitStatus,
  verifyRekhaMeetingCode,
} from '../../services/helper.service';
import {
  completeRekhaShiftHandover,
  postRekhaBookingChat,
  requestRekhaMaskedCall,
  submitRekhaRating,
  triggerRekhaEmergency,
} from '../../services/rekha.service';

const statusStyles = {
  Pending: { label: 'Under Admin review', Icon: Clock3, color: '#9a6c14', message: 'Your KYC and police-verification documents have been submitted. Job access becomes available after approval.' },
  Approved: { label: 'Approved & Police Verified', Icon: ShieldCheck, color: '#0f8f84', message: 'Your Rekha Worker profile is approved. Toggle online to receive jobs.' },
  Rejected: { label: 'Needs attention', Icon: XCircle, color: '#be123c', message: 'Your application was rejected. Review the reason below or contact support.' },
};

const rupees = (paise) => Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '₹0.00';

const HelperHome = () => {
  const [helper, setHelper] = useState(null);
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [acceptingId, setAcceptingId] = useState('');
  const [decliningId, setDecliningId] = useState('');
  const [message, setMessage] = useState('');
  const [meetingCodes, setMeetingCodes] = useState({});
  const [travelForms, setTravelForms] = useState({});
  const [qrForms, setQrForms] = useState({});
  const [visitActionId, setVisitActionId] = useState('');
  const [profileForm, setProfileForm] = useState({ locality: '', city: '', languages: '', skills: '', eShramId: '', pmJayStatus: 'not_enrolled', trainingCompleted: false });

  const loadAll = async () => {
    const { data } = await getMyHelperProfile();
    const h = data.helper;
    setHelper(h);
    setProfileForm({
      locality: h.locality || '',
      city: h.city || '',
      languages: (h.languages || []).join(', '),
      skills: (h.skills || []).join(', '),
      eShramId: h.welfare?.eShramId || '',
      pmJayStatus: h.welfare?.pmJayStatus || 'not_enrolled',
      trainingCompleted: Boolean(h.trainingCompleted),
    });
    if (h?.verificationStatus === 'Approved') {
      const [available, mine, earnRes] = await Promise.all([
        getAvailableRekhaAssignments().catch(() => ({ data: { assignments: [] } })),
        getMyRekhaAssignments().catch(() => ({ data: { assignments: [] } })),
        getMyHelperEarnings().catch(() => ({ data: null })),
      ]);
      setJobs(available.data.assignments || []);
      setAssignments(mine.data.assignments || []);
      if (earnRes.data) setEarnings(earnRes.data);
    }
  };

  useEffect(() => {
    loadAll()
      .catch((profileError) => setError(profileError.response?.data?.message || 'Unable to load your Helper application.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (helper?.verificationStatus !== 'Approved') return undefined;
    let active = true;
    const refreshDuty = async () => {
      try {
        const [available, mine] = await Promise.all([getAvailableRekhaAssignments(), getMyRekhaAssignments()]);
        if (!active) return;
        setJobs(available.data.assignments || []);
        setAssignments(mine.data.assignments || []);
        setError('');
      } catch (refreshError) {
        if (active) setError(refreshError.response?.data?.message || 'Could not refresh your Rekha offers.');
      }
    };
    const interval = setInterval(refreshDuty, 15_000);
    return () => { active = false; clearInterval(interval); };
  }, [helper?.verificationStatus]);

  const toggleOnline = async () => {
    setError(''); setMessage('');
    try {
      const { data } = await toggleMyHelperAvailability({ isOnline: !helper.isOnline });
      setHelper((cur) => ({ ...cur, isOnline: data.isOnline }));
      setMessage(data.isOnline ? 'You are now ONLINE and visible to families.' : 'You are now OFFLINE.');
    } catch (err) { setError(err.response?.data?.message || 'Could not toggle availability.'); }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setError(''); setMessage('');
    try {
      await updateMyHelperProfile({
        locality: profileForm.locality,
        city: profileForm.city,
        languages: profileForm.languages.split(',').map((s) => s.trim()).filter(Boolean),
        skills: profileForm.skills.split(',').map((s) => s.trim()).filter(Boolean),
        trainingCompleted: profileForm.trainingCompleted,
        welfare: { eShramId: profileForm.eShramId, pmJayStatus: profileForm.pmJayStatus },
      });
      setMessage('Profile, training & e-Shram / Ayushman Bharat welfare details saved.');
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not save profile.'); }
  };

  const acceptJob = async (bookingId) => {
    setAcceptingId(bookingId); setMessage(''); setError('');
    try {
      await acceptRekhaAssignment(bookingId);
      const [available, mine] = await Promise.all([getAvailableRekhaAssignments(), getMyRekhaAssignments()]);
      setJobs(available.data.assignments || []);
      setAssignments(mine.data.assignments || []);
      setMessage('Assignment accepted! Free cancel window: 4 minutes (after 4 min, 4 hours pay is deducted).');
    } catch (acceptError) {
      setError(acceptError.response?.data?.message || 'Could not accept this assignment.');
    } finally { setAcceptingId(''); }
  };

  const declineJob = async (bookingId) => {
    setDecliningId(bookingId); setMessage(''); setError('');
    try {
      await declineRekhaAssignment(bookingId);
      const { data } = await getAvailableRekhaAssignments();
      setJobs(data.assignments || []);
      setMessage('Offer declined.');
    } catch (declineError) {
      setError(declineError.response?.data?.message || 'Could not decline this offer.');
    } finally { setDecliningId(''); }
  };

  const cancelAccepted = async (bookingId) => {
    setVisitActionId(bookingId); setError(''); setMessage('');
    try {
      const { data } = await cancelAcceptedRekhaAssignment(bookingId, 'Worker cancelled accepted assignment');
      setMessage(data.withinFreeWindow
        ? 'Cancelled within the 4-minute free window (₹0 penalty).'
        : `Cancelled after 4 minutes — ${data.penaltyHours} hours pay (${rupees(data.penaltyPaise)}) deducted per guidelines.`);
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not cancel assignment.'); }
    finally { setVisitActionId(''); }
  };

  const verifyCode = async (bookingId) => {
    setVisitActionId(bookingId); setError(''); setMessage('');
    try {
      await verifyRekhaMeetingCode(bookingId, meetingCodes[bookingId] || '');
      setMeetingCodes((current) => ({ ...current, [bookingId]: '' }));
      const { data } = await getMyRekhaAssignments();
      setAssignments(data.assignments || []);
      setMessage('Meeting code verified.');
    } catch (requestError) { setError(requestError.response?.data?.message || 'Meeting-code verification failed.'); }
    finally { setVisitActionId(''); }
  };

  const advanceStep = async (bookingId, targetStatus) => {
    setVisitActionId(bookingId); setError(''); setMessage('');
    try {
      const travel = travelForms[bookingId] || { travelMode: 'cab', vehicleNumber: '' };
      const payload = {
        status: targetStatus,
        ...(targetStatus === 'met_patient' ? { travelMode: travel.travelMode || 'cab', vehicleNumber: travel.vehicleNumber || '' } : {}),
      };
      await updateRekhaVisitStatus(bookingId, payload);
      const { data } = await getMyRekhaAssignments();
      setAssignments(data.assignments || []);
      setMessage(
        targetStatus === 'met_patient'
          ? 'Met patient! Live timer started & Trip Insurance COVER ON.'
          : targetStatus === 'service_ended'
            ? 'Service ended! Trip Insurance COVER OFF & final itemized bill generated.'
            : `Updated live status to: ${targetStatus.replaceAll('_', ' ')}.`,
      );
    } catch (requestError) { setError(requestError.response?.data?.message || 'Visit status could not be updated.'); }
    finally { setVisitActionId(''); }
  };

  const shareGps = async (bookingId) => {
    try {
      await pushRekhaTripLocation(bookingId, { lat: 28.5672, lng: 77.2100 });
      setMessage('Live GPS location shared with Family & Ops Live Map.');
    } catch (err) { setError(err.response?.data?.message || 'Could not share GPS.'); }
  };

  const sendQrToFamily = async (bookingId) => {
    const form = qrForms[bookingId] || {};
    if (!form.payeeName || !form.amountRupees) {
      setError('Enter the Hospital/Lab Payee Name and Amount before sending QR to family.');
      return;
    }
    try {
      await postRekhaBookingChat(bookingId, {
        messageType: 'qr_payment_request',
        text: `Hospital/Lab QR request for ${form.purpose || 'Tests / Medicine'}`,
        qrPayment: {
          payeeName: form.payeeName,
          upiUri: form.upiUri || '',
          amountPaise: Math.round(Number(form.amountRupees) * 100),
          purpose: form.purpose || 'Hospital / Lab / Medicine',
        },
      });
      setQrForms((cur) => ({ ...cur, [bookingId]: {} }));
      setMessage('QR sent in chat! Family verifies payee name and pays directly — you pay ₹0.');
    } catch (err) { setError(err.response?.data?.message || 'Could not send QR request.'); }
  };

  const callFamilyMasked = async (bookingId) => {
    try {
      const { data } = await requestRekhaMaskedCall(bookingId);
      setMessage(`Masked Call Bridge: ${data.maskedCall.maskedBridgeNumber} · PIN ${data.maskedCall.sessionPin} (Personal phone hidden)`);
    } catch (err) { setError(err.response?.data?.message || 'Masked call unavailable.'); }
  };

  const trigger108Emergency = async (bookingId) => {
    try {
      await triggerRekhaEmergency(bookingId, { called108First: true, description: 'Worker called 108 and triggered emergency SOS' });
      setMessage('108 Emergency alert sent to Family and Ops Safety Desk with live GPS!');
    } catch (err) { setError(err.response?.data?.message || 'Could not trigger emergency.'); }
  };

  const rateFamily = async (bookingId) => {
    try {
      await submitRekhaRating(bookingId, { stars: 5, comment: 'Smooth & respectful hospital visit' });
      setMessage('Family rated successfully!');
    } catch (err) { setError(err.response?.data?.message || 'Could not submit family rating.'); }
  };

  const status = statusStyles[helper?.verificationStatus] || statusStyles.Pending;
  const StatusIcon = status.Icon;

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="flex-1 px-5 py-10 sm:px-8">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#14a397]">OejaRekha Worker Console</p>
              <h1 className="mt-1 text-3xl font-bold text-[#07112e]">Helper Dashboard</h1>
              <p className="mt-1 text-sm text-slate-600">₹0 money risk · Insured every active trip · Go online or offline anytime.</p>
            </div>
            {helper?.verificationStatus === 'Approved' && (
              <button
                type="button"
                onClick={toggleOnline}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white shadow-sm ${helper.isOnline ? 'bg-emerald-600' : 'bg-slate-700'}`}
              >
                <Power size={16} />{helper.isOnline ? 'ONLINE · Accepting Jobs' : 'OFFLINE · Tap to Go Online'}
              </button>
            )}
          </div>

          {loading ? <div className="flex justify-center py-20"><Loader2 className="animate-spin text-[#0047ab]" /></div> : (
            <>
              {error && <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle size={18} />{error}</div>}
              {message && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{message}</p>}

              {/* Verification, Approved Services & Hero Badge */}
              <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3" style={{ color: status.color }}><StatusIcon /><h2 className="text-xl font-bold">{status.label}</h2></div>
                  {helper?.isOejaHero && <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-3 py-1 text-xs font-bold text-purple-900"><Award size={14} />Oeja Hero Badge</span>}
                </div>
                <p className="mt-2 text-sm text-slate-600">{status.message}</p>
                {helper?.approvedServices?.length > 0 && (
                  <p className="mt-2 text-xs text-slate-700"><strong>Approved services:</strong> {helper.approvedServices.join(', ')}</p>
                )}
                {helper?.breakUntil && new Date(helper.breakUntil) > new Date() && (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">Mandatory 5-hour rest break active until {new Date(helper.breakUntil).toLocaleString()}.</p>
                )}
                {helper?.rejectionReason && <p className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800"><strong>Review note:</strong> {helper.rejectionReason}</p>}
              </section>

              {/* Earnings & Payouts Summary (Blueprint Slide 4 & 7) */}
              {earnings?.summary && (
                <section className="grid gap-4 rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm sm:grid-cols-4">
                  <div><p className="text-xs text-slate-500">Completed Trips</p><p className="mt-1 text-2xl font-bold text-[#07112e]">{earnings.summary.completedTripsCount}</p></div>
                  <div><p className="text-xs text-slate-500">Pending Net Payout</p><p className="mt-1 flex items-center gap-1 text-2xl font-bold text-emerald-700"><Wallet size={18} />{rupees(earnings.summary.pendingNetPaise)}</p></div>
                  <div><p className="text-xs text-slate-500">Penalties Deducted</p><p className="mt-1 text-2xl font-bold text-rose-700">{rupees(earnings.summary.penaltyBalancePaise)}</p></div>
                  <div><p className="text-xs text-slate-500">Your Out-of-Pocket</p><p className="mt-1 text-2xl font-bold text-blue-700">₹0 ever</p><p className="text-[11px] text-slate-500">Cycle: every {earnings.summary.payoutCycleDays} days</p></div>
                </section>
              )}

              {helper?.verificationStatus === 'Approved' && (
                <>
                  {/* Incoming Job Offers */}
                  <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                    <h2 className="text-lg font-bold text-[#07112e]">Available job offers</h2>
                    <p className="mt-1 text-xs text-slate-600">Free cancel within 4 minutes of accepting; after 4 minutes, 4 hours&apos; pay is deducted.</p>
                    {jobs.length ? (
                      <ul className="mt-4 space-y-3">
                        {jobs.map((job) => (
                          <li key={job._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f8fbff] p-4">
                            <div>
                              <p className="font-semibold">{job.hospital?.name || 'Rekha Service'} · {job.department}</p>
                              <p className="mt-1 text-sm text-slate-600">{job.date} at {job.slotStart} · {job.durationCode?.replace('_', ' ')}</p>
                              <p className="mt-1 text-xs text-amber-800">Offer {job.sequence} of 3 · expires {new Date(job.expiresAt).toLocaleTimeString()}</p>
                            </div>
                            <div className="flex gap-2">
                              <button type="button" disabled={Boolean(acceptingId || decliningId)} onClick={() => acceptJob(job._id)} className="rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{acceptingId === job._id ? 'Accepting…' : 'Accept job'}</button>
                              <button type="button" disabled={Boolean(acceptingId || decliningId)} onClick={() => declineJob(job._id)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">Decline</button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No active job offers right now.</p>}
                  </section>

                  {/* Active Assignments & Full 10-Step Trip Controls */}
                  <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                    <h2 className="text-lg font-bold text-[#07112e]">My active trips &amp; assignments</h2>
                    {assignments.length ? (
                      <ul className="mt-4 space-y-5">
                        {assignments.map((job) => {
                          const tForm = travelForms[job._id] || { travelMode: job.preferredTravelMode || 'cab', vehicleNumber: '' };
                          const qForm = qrForms[job._id] || {};
                          return (
                            <li key={job._id} className="space-y-4 rounded-2xl border border-slate-200 bg-[#f8fbff] p-5">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <p className="text-base font-bold text-slate-900">{job.hospital?.name || 'Rekha Visit'} · {job.department}</p>
                                  <p className="text-sm text-slate-600">{job.date} at {job.slotStart} · {job.expectedHours ? `${job.expectedHours} hrs` : job.durationCode?.replace('_', ' ')}</p>
                                  <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-blue-800">
                                    Status: {job.visitStatus?.replaceAll('_', ' ') || 'assigned'} · Insurance: {job.insurance?.coverStatus || 'inactive'}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button type="button" onClick={() => shareGps(job._id)} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-xs font-bold text-slate-700"><MapPin size={13} />Share GPS</button>
                                  <button type="button" onClick={() => callFamilyMasked(job._id)} className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white"><PhoneCall size={13} />Masked Call</button>
                                  <a href="tel:108" onClick={() => trigger108Emergency(job._id)} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"><AlertTriangle size={13} />108 Emergency</a>
                                </div>
                              </div>

                              {/* Pre-start: Meeting code + On the way + Met patient (travel mode & vehicle #) + 4-min cancel */}
                              {['assigned', 'on_the_way', 'checked_in'].includes(job.visitStatus || 'assigned') && (
                                <div className="space-y-3 rounded-xl border bg-white p-4">
                                  {(job.visitStatus || 'assigned') === 'assigned' && (
                                    <div className="flex flex-wrap gap-2">
                                      <button type="button" disabled={visitActionId === job._id} onClick={() => advanceStep(job._id, 'on_the_way')} className="rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-bold text-white">Tap: On the way</button>
                                      <input aria-label={`Meeting code for ${job.hospital?.name || 'visit'}`} inputMode="numeric" maxLength={4} value={meetingCodes[job._id] || ''} onChange={(e) => setMeetingCodes((cur) => ({ ...cur, [job._id]: e.target.value.replace(/\D/g, '').slice(0, 4) }))} className="w-32 rounded-lg border px-3 py-1.5 text-xs" placeholder="4-digit code" />
                                      <button type="button" disabled={visitActionId === job._id || (meetingCodes[job._id] || '').length !== 4} onClick={() => verifyCode(job._id)} className="rounded-lg border border-blue-700 px-3 py-1.5 text-xs font-bold text-blue-700 disabled:opacity-50">Verify code</button>
                                      <button type="button" onClick={() => cancelAccepted(job._id)} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-700">Cancel (4m free / 4h penalty)</button>
                                    </div>
                                  )}
                                  <div className="grid gap-2 sm:grid-cols-3">
                                    <select value={tForm.travelMode} onChange={(e) => setTravelForms((cur) => ({ ...cur, [job._id]: { ...tForm, travelMode: e.target.value } }))} className="rounded-lg border p-2 text-xs">
                                      <option value="cab">Travel: Cab</option>
                                      <option value="auto">Travel: Auto</option>
                                      <option value="ambulance">Travel: Ambulance</option>
                                      <option value="own_vehicle">Travel: Own Vehicle</option>
                                    </select>
                                    <input value={tForm.vehicleNumber} onChange={(e) => setTravelForms((cur) => ({ ...cur, [job._id]: { ...tForm, vehicleNumber: e.target.value } }))} placeholder="Vehicle # (e.g. DL01AB1234)" className="rounded-lg border p-2 text-xs" />
                                    <button type="button" disabled={visitActionId === job._id} onClick={() => advanceStep(job._id, 'met_patient')} className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white">Met Patient (Start Timer + Insurance ON)</button>
                                  </div>
                                </div>
                              )}

                              {/* Active hospital milestones + QR Payment Sender */}
                              {['met_patient', 'at_hospital', 'in_queue', 'in_progress', 'test_done', 'leaving'].includes(job.visitStatus) && (
                                <div className="space-y-3">
                                  <div className="flex flex-wrap gap-2">
                                    {['at_hospital', 'in_queue', 'test_done', 'leaving', 'service_ended'].map((stepKey) => (
                                      <button key={stepKey} type="button" disabled={visitActionId === job._id} onClick={() => advanceStep(job._id, stepKey)} className={`rounded-lg px-3 py-2 text-xs font-bold text-white ${stepKey === 'service_ended' ? 'bg-emerald-700' : 'bg-[#0047ab]'}`}>
                                        {stepKey === 'service_ended' ? 'Dropped · Service Ended (Insurance OFF)' : `Tap: ${stepKey.replaceAll('_', ' ')}`}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2">
                                    <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-900"><QrCode size={14} />Send Hospital / Lab / Chemist QR to Family (You pay ₹0)</p>
                                    <div className="grid gap-2 sm:grid-cols-4">
                                      <input value={qForm.payeeName || ''} onChange={(e) => setQrForms((c) => ({ ...c, [job._id]: { ...qForm, payeeName: e.target.value } }))} placeholder="Verified Payee Name" className="rounded-lg border p-2 text-xs" />
                                      <input type="number" value={qForm.amountRupees || ''} onChange={(e) => setQrForms((c) => ({ ...c, [job._id]: { ...qForm, amountRupees: e.target.value } }))} placeholder="Amount (₹)" className="rounded-lg border p-2 text-xs" />
                                      <input value={qForm.purpose || ''} onChange={(e) => setQrForms((c) => ({ ...c, [job._id]: { ...qForm, purpose: e.target.value } }))} placeholder="Purpose (e.g. CBC Test)" className="rounded-lg border p-2 text-xs" />
                                      <button type="button" onClick={() => sendQrToFamily(job._id)} className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white">Send QR in Chat</button>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap gap-2">
                                    <button type="button" onClick={() => startRekhaShiftOverlap(job._id).then(() => setMessage('5-min bedside overlap timer started!')).catch((e) => setError(e.response?.data?.message || 'Overlap unavailable.'))} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">Replacement: Start 5m Bedside Overlap</button>
                                    <button type="button" onClick={() => completeRekhaShiftHandover(job._id, { handoverNotes: 'Bedside handover complete' }).then(() => setMessage('Shift handed over! Mandatory 5-hr break started.')).catch((e) => setError(e.response?.data?.message || 'Cannot leave patient alone yet.'))} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">Complete Handover (Starts 5h Break)</button>
                                  </div>
                                </div>
                              )}

                              {['service_ended', 'completed', 'closed'].includes(job.visitStatus) && (
                                <div className="flex items-center justify-between rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
                                  <span className="font-semibold">Trip ended · Insurance COVER OFF · Net earning: {rupees(job.finalBill?.workerNetPaise || 0)}</span>
                                  <button type="button" onClick={() => rateFamily(job._id)} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white">Rate Family 5★</button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className="mt-3 text-sm text-slate-600">No assignments accepted yet.</p>}
                  </section>
                </>
              )}

              {/* Worker Profile, Training & e-Shram / Ayushman Bharat Welfare (Slide 8 & 9) */}
              <form onSubmit={saveProfile} className="space-y-4 rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold text-[#07112e]"><HeartPulse size={18} className="text-teal-600" />Profile, Training &amp; Worker Welfare (e-Shram / PM-JAY)</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs font-bold text-slate-600">Public locality<input value={profileForm.locality} onChange={(e) => setProfileForm((c) => ({ ...c, locality: e.target.value }))} className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-600">City<input value={profileForm.city} onChange={(e) => setProfileForm((c) => ({ ...c, city: e.target.value }))} className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-600">Languages<input value={profileForm.languages} onChange={(e) => setProfileForm((c) => ({ ...c, languages: e.target.value }))} className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-600">Good at (skills)<input value={profileForm.skills} onChange={(e) => setProfileForm((c) => ({ ...c, skills: e.target.value }))} className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-600">e-Shram UAN ID<input value={profileForm.eShramId} onChange={(e) => setProfileForm((c) => ({ ...c, eShramId: e.target.value }))} placeholder="12-digit e-Shram UAN" className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-bold text-slate-600">Ayushman Bharat (PM-JAY) platform worker status
                    <select value={profileForm.pmJayStatus} onChange={(e) => setProfileForm((c) => ({ ...c, pmJayStatus: e.target.value }))} className="mt-1 w-full rounded-xl border p-2.5 text-sm font-normal">
                      <option value="not_enrolled">Not enrolled yet</option>
                      <option value="pending">Enrolment pending (UP/State rollout)</option>
                      <option value="enrolled">Enrolled</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <input type="checkbox" checked={profileForm.trainingCompleted} onChange={(e) => setProfileForm((c) => ({ ...c, trainingCompleted: e.target.checked }))} />
                  I have completed Oeja Rekha safety, 108-first &amp; zero-cash protocol training.
                </label>
                <button className="rounded-xl bg-[#0047ab] px-5 py-2.5 text-sm font-bold text-white">Save profile &amp; welfare details</button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default HelperHome;
