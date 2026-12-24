import { startOfVisit, liveVisit, upcomingVisit } from '../../utils/visitTime';
import { useLiveRevision } from '../../services/useLiveRevision';
import { zoomLink } from '../../utils/zoomLink';
import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Calendar, Clock, User, Building2, MapPin, IndianRupee, Loader2 } from 'lucide-react';

const MyAppointments = () => {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [past, setPast] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(false);
  const liveRevision = useLiveRevision('appointments askdoc records');
  useEffect(() => {
    if (!past) return;
    let active = true;
    api.get('/prescriptions/history').then(({ data }) => {
      if (active) { setHistory(data); setHistoryError(false); }
    }).catch(() => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, [past, liveRevision]);
  const now = Date.now();
  const shown = appointments.filter(visit => past !== (upcomingVisit(visit, now) || liveVisit(visit, now)))
    .sort((a, b) => (past ? -1 : 1) * (startOfVisit(a) - startOfVisit(b)));
  useEffect(() => {
    let mounted = true;
    let loading = false;
    const fetchAppointments = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await api.get('/appointments/my-appointments');
        if (mounted) {
          setAppointments(response.data || []);
          setError('');
        }
      } catch {
        // --> FIX: Removed '(err)' here to satisfy ESLint <--
        console.error("Failed to fetch appointments");
        if (mounted) setError('Could not load your appointments. Please try again later.');
      } finally {
        loading = false;
        if (mounted) setLoading(false);
      }
    };

    fetchAppointments();
    const refresh = () => { if (!document.hidden) void fetchAppointments(); };
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [liveRevision]);

  // Helper function for status badges, aligned to the shared brand palette.
  // "Scheduled" and "Accepted" previously used the same blue at two opacities
  // and were hard to tell apart at a glance — Accepted now uses the app's
  // secondary navy token so the two states read as visually distinct.
  const getStatusBadge = (status) => {
    const badgeStyle = (bg, color) => ({ background: bg, color, fontFamily: "'DM Sans', sans-serif" });
    switch (status) {
      case 'Scheduled':
        return (
          <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider" style={badgeStyle('#e8f2ff', '#0047ab')}>
            Awaiting doctor approval
          </span>
        );
      case 'Accepted':
        return (
          <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider" style={badgeStyle('#e9eefb', '#10265f')}>
            Confirmed
          </span>
        );
      case 'Completed':
        return (
          <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider" style={badgeStyle('#ddf7f4', '#14a397')}>
            Completed
          </span>
        );
      case 'Cancelled':
        return (
          <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider" style={badgeStyle('rgba(225,29,72,0.1)', '#e11d48')}>
            Cancelled
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 text-xs font-bold rounded-full uppercase tracking-wider" style={badgeStyle('#f1f5f9', '#64748b')}>
            {status || 'Pending'}
          </span>
        );
    }
  };

  if (loading) return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden flex flex-col items-center justify-center">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        <Loader2 className="relative w-10 h-10 animate-spin mb-4" style={{ color: '#0047ab' }} />
        <p className="relative text-[#49617f] font-medium text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
          Loading your appointments...
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8 overflow-y-auto">
          <div className="max-w-5xl mx-auto">

            <div className="mb-8">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                My <span className="text-3xl font-bold text-[#07112e]">Appointments</span>
              </h1>
              <p className="mt-1.5 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                View and manage your upcoming and past consultations.
              </p>
            </div>

            <div className="mb-6 flex gap-2">
              {[false, true].map(value => <button key={String(value)} aria-pressed={past === value}
                className={'rounded-xl p-3 font-bold ' + (past === value ? 'bg-[#0047ab] text-white' : 'bg-white text-[#0047ab]')}
                onClick={() => setPast(value)}>{value ? 'Past appointments' : 'Upcoming appointments'}</button>)}
            </div>
            {error ? (
              <div className="p-4 rounded-xl border" style={{ background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#e11d48' }}>
                {error}
              </div>
            ) : shown.length === 0 ? (
              <div className="py-20 text-center bg-white/86 backdrop-blur border-2 border-dashed rounded-2xl" style={{ borderColor: '#cfe0f3' }}>
                <Calendar className="w-12 h-12 mx-auto text-slate-300 mb-4" />
                <h3 className="text-lg font-bold text-[#07112e]">No appointments found</h3>
                <p className="mt-1 text-sm text-slate-500">No visits in this section.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {shown.map((apt) => (
                  <div
                    key={apt._id}
                    className="bg-white/86 backdrop-blur border rounded-2xl p-6 hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)] transition-shadow flex flex-col"
                    style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                  >

                    {/* Doctor Info Header */}
                    <div className="flex items-start space-x-4 mb-5">
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"
                        style={{ background: '#e8f2ff', color: '#0047ab' }}
                      >
                        <User className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-bold text-[#07112e] text-lg leading-tight">
                          Dr. {apt.doctor?.user?.firstName || 'Unknown'} {apt.doctor?.user?.lastName || ''}
                        </h3>
                        <p className="text-xs font-medium text-slate-500 mt-1">{apt.doctor?.specialization || 'Specialist'}</p>
                      </div>
                    </div>

                    {/* Appointment Details */}
                    <div className="flex-1 space-y-3 py-4 border-t" style={{ borderColor: '#e9eefb' }}>
                      <div className="flex items-center text-sm text-slate-600">
                        <Calendar className="w-4 h-4 mr-3" style={{ color: '#0047ab' }} />
                        <span className="font-medium">
                          {new Date(apt.date).toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}
                        </span>
                      </div>

                      <div className="flex items-center text-sm text-slate-600">
                        <Clock className="w-4 h-4 mr-3" style={{ color: '#0047ab' }} />
                        <span className="font-medium">{apt.timeSlot} IST{apt.durationMinutes ? ` · ${apt.durationMinutes} min` : ''}</span>
                      </div>
                      {apt.durationMinutes && typeof apt.consultationFee === 'number' && (
                        <div className="flex items-center text-sm text-slate-600">
                          <IndianRupee className="mr-3 h-4 w-4 text-[#0047ab]" />
                          <span className="font-medium">Consultation fee ₹{apt.consultationFee.toLocaleString('en-IN')}</span>
                        </div>
                      )}

                      {/* Displaying Hospital Location if the doctor has it saved */}
                      {apt.doctor?.hospitalName && (
                        <div className="flex items-center text-sm text-slate-600">
                          <Building2 className="w-4 h-4 mr-3" style={{ color: '#0047ab' }} />
                          <span className="font-medium truncate" title={apt.doctor?.hospitalName}>
                            {apt.doctor?.hospitalName}
                          </span>
                        </div>
                      )}

                      {apt.mode === 'Offline' && (apt.doctor?.clinicAddress || apt.doctor?.workingLocation) && (
                        <div className="flex items-center text-sm text-slate-600">
                          <MapPin className="w-4 h-4 mr-3" style={{ color: '#0047ab' }} />
                          <span className="font-medium">{apt.doctor?.clinicAddress || apt.doctor?.workingLocation}</span>
                        </div>
                      )}

                      {apt.consultationFee == null && !!apt.doctor?.consultationFee && (
                        <div className="flex items-center text-sm text-slate-600">
                          <IndianRupee className="w-4 h-4 mr-3" style={{ color: '#14a397' }} />
                          <span className="font-bold" style={{ color: '#14a397' }}>₹{apt.doctor?.consultationFee}</span>
                        </div>
                      )}
                    </div>

                    <details className="mb-4 text-sm text-slate-700">
                      <summary className="cursor-pointer font-bold text-[#0047ab]">Visit details</summary>
                      <p>{apt.mode === 'Online' ? 'Online consultation' : 'Clinic visit'} {apt.doctor?.clinicName}</p>
                      <p>Reference {apt._id}</p>
                      {apt.demoPayment && <p>Demo payment {apt.demoPayment.reference}</p>}
                      {past && (historyError ? <p>Could not load prescriptions.</p> :
                        history.filter(rx => (rx.appointment?._id || rx.appointment) === apt._id).map(rx => (
                          <div key={rx._id} className="mt-2 rounded-lg bg-blue-50 p-3">
                            <strong>{rx.diagnosis}</strong>
                            {rx.medicines?.map((med, i) => <p key={i}>{[med.name, med.dosage, med.frequency, med.duration, med.instructions].filter(Boolean).join(' / ')}</p>)}
                            <p>{rx.advice}</p>
                            {rx.followUpDate && <p>Follow-up {rx.followUpDate.slice(0, 10)}</p>}
                          </div>)))}
                    </details>
                    {liveVisit(apt, now) && apt.videoReady && zoomLink(apt.meetingLink) && (
                      <a href={zoomLink(apt.meetingLink)} target="_blank" rel="noreferrer"
                        className="mb-4 inline-flex w-fit rounded-md bg-[#0047ab] px-4 py-2 text-sm font-semibold text-white">
                        Go For Consultation
                      </a>
                    )}
                    {!past && apt.mode === 'Online' && apt.status === 'Scheduled' && !apt.videoReady && (
                      <p className="mb-4 text-sm text-slate-600">{apt.paymentVerified || apt.demoPayment ? 'Your Zoom link is being prepared. Refresh this page shortly.' : 'Your Zoom link will appear when the doctor accepts the appointment.'}</p>
                    )}
                    {/* Footer with Status */}
                    <div className="mt-auto pt-4 border-t flex items-center justify-between" style={{ borderColor: '#e9eefb' }}>
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Status</span>
                      {getStatusBadge(apt.status)}
                    </div>

                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MyAppointments;