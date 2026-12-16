import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { io } from 'socket.io-client';
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock3,
  Loader2,
  MapPin,
  MessageSquare,
  Power,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import RekhaChatWindow from '../../components/rekha/RekhaChatWindow';
import {
  acceptRekhaAssignment,
  getAvailableRekhaAssignments,
  getMyHelperEarnings,
  getMyHelperProfile,
  getMyRekhaAssignments,
  toggleMyHelperAvailability,
} from '../../services/helper.service';

const statusMeta = {
  Pending: {
    label: 'Pending Admin Approval',
    Icon: Clock3,
    cls: 'border-amber-200 bg-amber-50 text-amber-900',
    message: 'Your KYC & police verification documents are under Admin review. You can accept jobs as soon as Admin approves your account.',
  },
  Approved: {
    label: 'Approved & Verified Helper',
    Icon: ShieldCheck,
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    message: 'Your account is verified. Stay ONLINE to see live jobs — first approved helper to accept gets the booking.',
  },
  Rejected: {
    label: 'Application Needs Attention',
    Icon: XCircle,
    cls: 'border-red-200 bg-red-50 text-red-900',
    message: 'Your helper application was not approved. Please review the reason or contact support.',
  },
};

const rupees = (paise) => (Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '₹0.00');

export default function HelperHome() {
  const { token } = useSelector((state) => state.auth);
  const [helper, setHelper] = useState(null);
  const [earnings, setEarnings] = useState(null);
  const [openJobs, setOpenJobs] = useState([]);
  const [myJobs, setMyJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [acceptingId, setAcceptingId] = useState('');
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDutyLists = useCallback(async () => {
    const [availRes, mineRes, earnRes] = await Promise.all([
      getAvailableRekhaAssignments().catch(() => ({ data: { assignments: [] } })),
      getMyRekhaAssignments().catch(() => ({ data: { assignments: [] } })),
      getMyHelperEarnings().catch(() => ({ data: null })),
    ]);
    const avail = availRes.data?.assignments || [];
    const mine = mineRes.data?.assignments || [];
    setOpenJobs(avail);
    setMyJobs(mine);
    if (earnRes.data) setEarnings(earnRes.data);
    setSelectedJobId((cur) => {
      if (cur && mine.some((j) => j._id === cur)) return cur;
      const active = mine.find((j) => j.chatSession?.status !== 'closed');
      return active?._id || mine[0]?._id || '';
    });
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const { data } = await getMyHelperProfile();
      const h = data.helper;
      setHelper(h);
      if (h?.verificationStatus === 'Approved') {
        await loadDutyLists();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your Rekha Helper portal.');
    } finally {
      setLoading(false);
    }
  }, [loadDutyLists]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Real-time Socket.io broadcast listener for First-to-Accept job pool
  useEffect(() => {
    if (helper?.verificationStatus !== 'Approved' || !token) return undefined;
    let socket;
    try {
      const socketUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/api\/?$/, '');
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        auth: { token },
      });
      socket.on('connect', () => {
        socket.emit('join_rekha_helpers');
      });
      socket.on('rekha:new_job', () => {
        loadDutyLists().catch(() => {});
      });
      socket.on('rekha:job_claimed', ({ bookingId }) => {
        setOpenJobs((prev) => prev.filter((j) => String(j._id) !== String(bookingId)));
      });
    } catch {
      // Optional in test env
    }

    const poll = window.setInterval(() => {
      loadDutyLists().catch(() => {});
    }, 15_000);

    return () => {
      window.clearInterval(poll);
      if (socket) socket.disconnect();
    };
  }, [helper?.verificationStatus, token, loadDutyLists]);

  const handleToggleOnline = async () => {
    setToggling(true);
    setError('');
    setNotice('');
    try {
      const { data } = await toggleMyHelperAvailability({ isOnline: !helper.isOnline });
      setHelper((cur) => ({ ...cur, isOnline: data.isOnline }));
      setNotice(data.isOnline ? 'You are ONLINE and ready to accept open Rekha jobs.' : 'You are now OFFLINE.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update online status.');
    } finally {
      setToggling(false);
    }
  };

  const handleAcceptJob = async (bookingId) => {
    setAcceptingId(bookingId);
    setError('');
    setNotice('');
    try {
      const { data } = await acceptRekhaAssignment(bookingId);
      setNotice('Job accepted! Live chat with the booker is now open below.');
      await loadDutyLists();
      if (data?.assignment?._id) setSelectedJobId(data.assignment._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Another helper accepted this job first.');
      await loadDutyLists().catch(() => {});
    } finally {
      setAcceptingId('');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDutyLists();
    } finally {
      setRefreshing(false);
    }
  };

  const selectedJob = useMemo(
    () => myJobs.find((j) => j._id === selectedJobId) || null,
    [myJobs, selectedJobId],
  );

  const meta = statusMeta[helper?.verificationStatus || 'Pending'] || statusMeta.Pending;
  const StatusIcon = meta.Icon;

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-6xl p-6 md:p-8">
        {/* Top Bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0047ab]">Oeja Rekha Helper</p>
            <h1 className="mt-1 text-3xl font-bold text-[#07112e]">Helper Job & Live Chat Portal</h1>
          </div>

          {helper?.verificationStatus === 'Approved' && (
            <div className="flex flex-wrap items-center gap-3">
              {earnings && (
                <div className="flex items-center gap-2 rounded-2xl border border-[#cde0f5] bg-white px-4 py-2 text-xs shadow-sm">
                  <Wallet className="h-4 w-4 text-emerald-600" />
                  <div>
                    <p className="text-slate-500">Net Earnings</p>
                    <p className="font-bold text-[#07112e]">{rupees(earnings.summary?.netEarningsPaise || 0)}</p>
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={toggling}
                onClick={handleToggleOnline}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold shadow-sm transition ${
                  helper.isOnline
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                <Power className="h-4 w-4" />
                {helper.isOnline ? 'ONLINE' : 'OFFLINE'}
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-[#c8dcf2] bg-white px-3.5 py-2.5 text-xs font-bold text-[#10265f] hover:bg-[#eef6ff]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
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
          <div className="flex items-center gap-2 rounded-3xl border bg-white p-6 sm:p-10 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading your Helper portal…
          </div>
        ) : helper?.verificationStatus !== 'Approved' ? (
          <div className={`rounded-3xl border p-5 sm:p-8 ${meta.cls}`}>
            <div className="flex items-center gap-3">
              <StatusIcon className="h-7 w-7" />
              <h2 className="text-xl font-bold">{meta.label}</h2>
            </div>
            <p className="mt-2 text-sm">{meta.message}</p>
            {helper?.rejectionReason && (
              <p className="mt-3 rounded-xl bg-white/70 p-3 text-xs font-semibold">Reason: {helper.rejectionReason}</p>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {/* ── Section 1: Open Broadcast Jobs Pool (First-to-Accept) ──── */}
            <section className="rounded-3xl border border-[#c8dcf2] bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-bold text-[#07112e]">
                    <Briefcase className="h-4 w-4 text-[#0047ab]" /> Available Open Jobs ({openJobs.length})
                  </h2>
                  <p className="text-xs text-slate-500">First approved helper to click Accept claims the booking & opens live chat with the family.</p>
                </div>
              </div>

              {openJobs.length === 0 ? (
                <p className="rounded-2xl bg-[#f8fbff] p-6 text-center text-sm text-slate-500">
                  No open jobs right now. Keep your toggle ONLINE — new bookings appear here automatically.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {openJobs.map((job) => (
                    <article key={job._id} className="flex flex-col justify-between rounded-2xl border border-[#d6e5f5] bg-[#f8fbff] p-4">
                      <div>
                        <h3 className="text-base font-bold text-[#07112e]">{job.hospitalName || job.hospital?.name || 'Hospital Visit'}</h3>
                        <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-600">
                          {job.pickupAddress?.locality && (
                            <span className="inline-flex items-center gap-1 font-medium text-[#10265f]">
                              <MapPin className="h-3.5 w-3.5 text-rose-500" /> {job.pickupAddress.locality}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[#0047ab]" /> {job.date} at {job.slotStart}
                          </span>
                          <span className="font-semibold text-emerald-700">{job.expectedHours || 2} hrs expected</span>
                        </div>
                        {job.notes && <p className="mt-2 text-xs italic text-slate-500">Note: {job.notes}</p>}
                      </div>
                      <button
                        type="button"
                        disabled={acceptingId === job._id}
                        onClick={() => handleAcceptJob(job._id)}
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0047ab] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#003a8c] disabled:opacity-60"
                      >
                        {acceptingId === job._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        Accept Job & Open Chat
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* ── Section 2: My Accepted Jobs + Live Auditable Chat Window ── */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_1fr]">
              <aside className="rounded-3xl border border-[#c8dcf2] bg-white p-4 shadow-sm">
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold text-[#07112e]">
                  <MessageSquare className="h-4 w-4 text-[#0047ab]" /> My Jobs ({myJobs.length})
                </h2>
                {myJobs.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">Accept an open job above to start chatting with the booker.</p>
                ) : (
                  <div className="space-y-2">
                    {myJobs.map((job) => {
                      const active = job._id === selectedJobId;
                      const closed = job.chatSession?.status === 'closed';
                      return (
                        <button
                          key={job._id}
                          type="button"
                          onClick={() => setSelectedJobId(job._id)}
                          className={`w-full rounded-2xl border p-3 text-left transition ${
                            active
                              ? 'border-[#0047ab] bg-[#e8f2ff] shadow-sm'
                              : 'border-[#e2edf8] bg-[#f8fbff] hover:bg-[#eef6ff]'
                          }`}
                        >
                          <p className="truncate text-sm font-bold text-[#07112e]">
                            {job.hospitalName || job.hospital?.name || 'Hospital Visit'}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {job.pickupAddress?.locality || job.date} · {job.slotStart}
                          </p>
                          <span className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            closed ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {closed ? 'Closed' : job.visitStatus?.replaceAll('_', ' ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              <div>
                {selectedJob ? (
                  <RekhaChatWindow
                    booking={selectedJob}
                    viewerRole="Helper"
                    onBookingUpdated={loadDutyLists}
                  />
                ) : (
                  <div className="flex min-h-[260px] sm:h-[420px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#bdd4ed] bg-white p-5 sm:p-8 text-center text-slate-500">
                    <MessageSquare className="mb-2 h-8 w-8 text-[#4a7ab5]" />
                    <p className="text-sm font-bold text-[#10265f]">Select a job to open the Live Chat</p>
                    <p className="mt-1 max-w-sm text-xs">
                      Inside chat you can see the booker&apos;s pinned address, upload slips/receipts, tap Start Job & End Job, and confirm closure together.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
