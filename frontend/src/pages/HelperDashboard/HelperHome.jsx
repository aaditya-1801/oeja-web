import { useEffect, useState } from 'react';
import { AlertCircle, Clock3, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import { acceptRekhaAssignment, declineRekhaAssignment, getAvailableRekhaAssignments, getMyHelperProfile, getMyRekhaAssignments, updateRekhaVisitStatus, verifyRekhaMeetingCode } from '../../services/helper.service';

const statusStyles = {
  Pending: { label: 'Under Admin review', Icon: Clock3, color: '#9a6c14', message: 'Your KYC and police-verification documents have been submitted. Job access becomes available after approval.' },
  Approved: { label: 'Approved', Icon: ShieldCheck, color: '#0f8f84', message: 'Your Helper application is approved.' },
  Rejected: { label: 'Needs attention', Icon: XCircle, color: '#be123c', message: 'Your application was rejected. Review the reason below or contact support.' },
};

const HelperHome = () => {
  const [helper, setHelper] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [acceptingId, setAcceptingId] = useState('');
  const [decliningId, setDecliningId] = useState('');
  const [message, setMessage] = useState('');
  const [meetingCodes, setMeetingCodes] = useState({});
  const [visitActionId, setVisitActionId] = useState('');

  useEffect(() => {
    getMyHelperProfile()
      .then(async ({ data }) => {
        setHelper(data.helper);
        if (data.helper?.verificationStatus === 'Approved') {
          const [available, mine] = await Promise.all([getAvailableRekhaAssignments(), getMyRekhaAssignments()]);
          setJobs(available.data.assignments || []);
          setAssignments(mine.data.assignments || []);
        }
      })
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

  const acceptJob = async (bookingId) => {
    setAcceptingId(bookingId);
    setMessage('');
    setError('');
    try {
      await acceptRekhaAssignment(bookingId);
      const [available, mine] = await Promise.all([getAvailableRekhaAssignments(), getMyRekhaAssignments()]);
      setJobs(available.data.assignments || []);
      setAssignments(mine.data.assignments || []);
      setMessage('Assignment accepted. Review the visit details and follow the verified visit workflow.');
    } catch (acceptError) {
      setError(acceptError.response?.data?.message || 'Could not accept this assignment. Refresh and try again.');
    } finally { setAcceptingId(''); }
  };

  const declineJob = async (bookingId) => {
    setDecliningId(bookingId); setMessage(''); setError('');
    try {
      await declineRekhaAssignment(bookingId);
      const { data } = await getAvailableRekhaAssignments();
      setJobs(data.assignments || []);
      setMessage('Offer declined. The booking has moved to the next eligible Helper.');
    } catch (declineError) {
      setError(declineError.response?.data?.message || 'Could not decline this offer. Refresh and try again.');
    } finally { setDecliningId(''); }
  };

  const verifyCode = async (bookingId) => {
    setVisitActionId(bookingId); setError(''); setMessage('');
    try {
      await verifyRekhaMeetingCode(bookingId, meetingCodes[bookingId] || '');
      setMeetingCodes((current) => ({ ...current, [bookingId]: '' }));
      const { data } = await getMyRekhaAssignments();
      setAssignments(data.assignments || []);
      setMessage('Meeting code verified. The visit is checked in.');
    } catch (requestError) { setError(requestError.response?.data?.message || 'Meeting-code verification failed.'); }
    finally { setVisitActionId(''); }
  };

  const changeVisitStatus = async (bookingId, status) => {
    setVisitActionId(bookingId); setError(''); setMessage('');
    try {
      await updateRekhaVisitStatus(bookingId, status);
      const { data } = await getMyRekhaAssignments();
      setAssignments(data.assignments || []);
      setMessage(status === 'completed' ? 'Visit marked completed.' : 'Visit started.');
    } catch (requestError) { setError(requestError.response?.data?.message || 'Visit status could not be updated.'); }
    finally { setVisitActionId(''); }
  };

  const status = statusStyles[helper?.verificationStatus] || statusStyles.Pending;
  const StatusIcon = status.Icon;

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]"><Sidebar />
      <main className="flex-1 px-5 py-10 sm:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#14a397]">OejaRekha</p>
          <h1 className="mt-2 text-4xl font-bold text-[#07112e]">Helper application</h1>
          <p className="mt-2 text-sm text-slate-600">Check your verification status and submitted documents.</p>
          {loading ? <div className="flex justify-center py-20"><Loader2 className="animate-spin text-[#0047ab]" /></div> : error ? (
            <div role="alert" className="mt-8 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700"><AlertCircle />{error}</div>
          ) : (
            <div className="mt-8 space-y-6">
              <section className="rounded-2xl border border-[#cfe0f3] bg-white p-7 shadow-sm">
                <div className="flex items-center gap-3" style={{ color: status.color }}><StatusIcon /><h2 className="text-xl font-bold">{status.label}</h2></div>
                <p className="mt-3 text-sm leading-6 text-slate-600">{status.message}</p>
                {helper?.rejectionReason && <p className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800"><strong>Review note:</strong> {helper.rejectionReason}</p>}
              </section>
              {helper?.verificationStatus === 'Approved' && <>
                {message && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{message}</p>}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-7 shadow-sm">
                  <h2 className="text-lg font-bold text-[#07112e]">Available assignments</h2>
                  <p className="mt-1 text-sm text-slate-600">Only bookings confirmed by the payment service are offered. Patient names and notes are not shown before acceptance.</p>
                  {jobs.length ? <ul className="mt-4 space-y-3">{jobs.map((job) => <li key={job._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f8fbff] p-4">
                    <div><p className="font-semibold">{job.hospital?.name} · {job.department}</p><p className="mt-1 text-sm text-slate-600">{job.date} at {job.slotStart} · {job.durationCode?.replace('_', ' ')}</p><p className="text-sm text-slate-500">{job.hospital?.address?.city}</p><p className="mt-1 text-xs text-amber-800">Offer {job.sequence} of 3 · expires {new Date(job.expiresAt).toLocaleTimeString()}</p></div>
                    <div className="flex gap-2"><button type="button" disabled={Boolean(acceptingId || decliningId)} onClick={() => acceptJob(job._id)} className="rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{acceptingId === job._id ? 'Accepting…' : 'Accept offer'}</button><button type="button" disabled={Boolean(acceptingId || decliningId)} onClick={() => declineJob(job._id)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">{decliningId === job._id ? 'Declining…' : 'Decline'}</button></div>
                  </li>)}</ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No active assignment offers right now.</p>}
                </section>
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-7 shadow-sm">
                  <h2 className="text-lg font-bold text-[#07112e]">My assignments</h2>
                  {assignments.length ? <ul className="mt-4 space-y-3">{assignments.map((job) => <li key={job._id} className="rounded-xl bg-[#f8fbff] p-4"><p className="font-semibold">{job.hospital?.name} · {job.department}</p><p className="text-sm text-slate-600">{job.date} at {job.slotStart} · {job.durationCode?.replace('_', ' ')}</p><p className="text-xs capitalize text-slate-500">Visit status: {job.visitStatus?.replaceAll('_', ' ') || 'assigned'}</p>
                    {(job.visitStatus || 'assigned') === 'assigned' && <div className="mt-3 flex flex-wrap gap-2"><input aria-label={`Meeting code for ${job.hospital?.name || 'visit'}`} inputMode="numeric" autoComplete="one-time-code" maxLength={4} pattern="[0-9]{4}" value={meetingCodes[job._id] || ''} onChange={(event) => setMeetingCodes((current) => ({ ...current, [job._id]: event.target.value.replace(/\D/g, '').slice(0, 4) }))} className="w-40 rounded-lg border px-3 py-2" placeholder="4-digit code"/><button type="button" disabled={visitActionId === job._id || (meetingCodes[job._id] || '').length !== 4} onClick={() => verifyCode(job._id)} className="rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{visitActionId === job._id ? 'Verifying…' : 'Verify code & check in'}</button></div>}
                    {job.visitStatus === 'checked_in' && <button type="button" disabled={Boolean(visitActionId)} onClick={() => changeVisitStatus(job._id, 'in_progress')} className="mt-3 rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{visitActionId === job._id ? 'Updating…' : 'Start visit'}</button>}
                    {job.visitStatus === 'in_progress' && <button type="button" disabled={Boolean(visitActionId)} onClick={() => changeVisitStatus(job._id, 'completed')} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{visitActionId === job._id ? 'Updating…' : 'Complete visit'}</button>}
                    {job.visitStatus === 'completed' && <p className="mt-3 text-sm font-semibold text-emerald-800">Visit completed</p>}
                  </li>)}</ul> : <p className="mt-3 text-sm text-slate-600">No assignments accepted yet.</p>}
                </section>
              </>}
              <section className="rounded-2xl border border-[#cfe0f3] bg-white p-7 shadow-sm">
                <h2 className="text-lg font-bold text-[#07112e]">Submitted verification documents</h2>
                <ul className="mt-4 space-y-3">
                  {(helper?.documents || []).map((document) => (
                    <li key={document.documentType} className="flex items-center justify-between rounded-xl bg-[#f8fbff] px-4 py-3 text-sm">
                      <span className="font-semibold text-slate-700">{document.documentType === 'Kyc' ? 'KYC document' : 'Police verification'}</span>
                      <span className="text-slate-500">Submitted {new Date(document.submittedAt).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default HelperHome;
