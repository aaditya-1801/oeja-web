import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  approveHelper,
  getHelperDocumentUrl,
  getPendingHelpers,
  rejectHelper,
} from '../../services/helper.service';

const AdminHelperReview = () => {
  const [helpers, setHelpers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    const { data } = await getPendingHelpers();
    setHelpers(data.helpers || []);
    setSelected((current) => current ? (data.helpers || []).find((helper) => helper.id === current.id) || null : null);
  };

  useEffect(() => {
    refresh().catch((loadError) => setError(loadError.response?.data?.message || 'Unable to load Helper applications.'))
      .finally(() => setLoading(false));
  }, []);

  const openDocument = async (documentType) => {
    setError('');
    const previewWindow = window.open('about:blank', '_blank');
    if (!previewWindow) {
      setError('Allow pop-ups to open the temporary private document link.');
      return;
    }
    previewWindow.opener = null;
    try {
      const { data } = await getHelperDocumentUrl(selected.id, documentType);
      previewWindow.location.replace(data.url);
    } catch (requestError) {
      previewWindow.close();
      setError(requestError.response?.data?.message || 'Unable to open the private document.');
    }
  };

  const review = async (action) => {
    if (!selected) return;
    if (action === 'reject' && !reason.trim()) {
      setError('Enter a rejection reason before rejecting this application.');
      return;
    }
    setWorking(true);
    setError('');
    try {
      if (action === 'approve') await approveHelper(selected.id);
      else await rejectHelper(selected.id, reason.trim());
      setSelected(null);
      setReason('');
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update this application.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]"><Sidebar />
      <main className="flex-1 px-5 py-10 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-[#14a397]">Admin · OejaRekha</p>
          <h1 className="mt-2 text-4xl font-bold text-[#07112e]">Helper verification</h1>
          <p className="mt-2 text-sm text-slate-600">Review private KYC and police-verification submissions.</p>
          {error && <div role="alert" className="mt-6 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle size={18} />{error}</div>}
          {loading ? <div className="flex justify-center py-20"><Loader2 className="animate-spin text-[#0047ab]" /></div> : (
            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <section className="space-y-3">
                {helpers.length === 0 ? <div className="rounded-2xl border border-dashed border-[#cfe0f3] bg-white p-8 text-center text-sm text-slate-500">No pending Helper applications.</div> : helpers.map((helper) => (
                  <button key={helper.id} type="button" onClick={() => { setSelected(helper); setError(''); }} className={`w-full rounded-2xl border bg-white p-5 text-left shadow-sm transition ${selected?.id === helper.id ? 'border-[#0047ab]' : 'border-[#cfe0f3] hover:border-[#8fb2d8]'}`}>
                    <p className="font-bold text-[#07112e]">{helper.user?.firstName} {helper.user?.lastName}</p>
                    <p className="mt-1 text-sm text-slate-500">{helper.user?.email} · {helper.user?.phone}</p>
                  </button>
                ))}
              </section>
              <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm sm:p-8">
                {!selected ? <p className="text-sm text-slate-500">Select an application to review.</p> : <>
                  <h2 className="text-xl font-bold text-[#07112e]">{selected.user?.firstName} {selected.user?.lastName}</h2>
                  <p className="mt-1 text-sm text-slate-500">{selected.user?.email} · {selected.user?.phone}</p>
                  <div className="mt-6 space-y-3">
                    {(selected.documents || []).map((document) => (
                      <div key={document.documentType} className="flex items-center justify-between rounded-xl bg-[#f8fbff] p-4">
                        <div><p className="font-semibold text-slate-700">{document.documentType === 'Kyc' ? 'KYC document' : 'Police verification'}</p><p className="text-xs text-slate-500">{document.originalName}</p></div>
                        <button type="button" onClick={() => openDocument(document.documentType)} className="inline-flex items-center gap-2 rounded-lg bg-[#e8f2ff] px-3 py-2 text-sm font-bold text-[#0047ab]"><ExternalLink size={15} /> Open</button>
                      </div>
                    ))}
                  </div>
                  <label className="mt-6 block text-xs font-bold uppercase tracking-wider text-slate-500">Rejection reason (required to reject)
                    <textarea className="mt-2 w-full rounded-xl border border-[#d4e2ef] bg-[#f8fbff] p-3 text-sm font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-[#0047ab]" rows="3" maxLength="500" value={reason} onChange={(event) => setReason(event.target.value)} />
                  </label>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button type="button" disabled={working} onClick={() => review('approve')} className="inline-flex items-center gap-2 rounded-xl bg-[#0f8f84] px-4 py-3 text-sm font-bold text-white disabled:opacity-60"><CheckCircle2 size={17} /> Approve</button>
                    <button type="button" disabled={working} onClick={() => review('reject')} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"><XCircle size={17} /> Reject</button>
                  </div>
                  <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0" />Approval controls only Helper verification. It does not change SOS Volunteer status or permissions.</p>
                </>}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default AdminHelperReview;
