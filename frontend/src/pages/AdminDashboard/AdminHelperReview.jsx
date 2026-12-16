import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Award, CheckCircle2, ExternalLink, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  approveHelper,
  getHelperDocumentUrl,
  getPendingHelpers,
  rejectHelper,
  updateHelperApprovedServices,
  updateHelperHeroBadge,
} from '../../services/helper.service';

const ALL_SERVICES = [
  { code: 'hospital_visit', label: 'Core Hospital Visit (A)' },
  { code: 'report_pickup', label: 'Report Collection & Drop (B)' },
  { code: 'park_walk', label: 'Park Walk Add-on (C)' },
  { code: 'approved_addon', label: 'Other Approved Add-ons (C)' },
];

const AdminHelperReview = () => {
  const [statusTab, setStatusTab] = useState('Pending');
  const [helpers, setHelpers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [approvedServices, setApprovedServices] = useState(['hospital_visit']);
  const [trainingCompleted, setTrainingCompleted] = useState(true);
  const [heroReason, setHeroReason] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async (tab = statusTab) => {
    const { data } = await getPendingHelpers(tab);
    const list = data.helpers || [];
    setHelpers(list);
    setSelected((current) => {
      const next = (current && list.find((helper) => helper.id === current.id)) || list[0] || null;
      if (next) {
        setApprovedServices(next.approvedServices?.length ? next.approvedServices : (next.requestedServices?.length ? next.requestedServices : ['hospital_visit']));
        setTrainingCompleted(Boolean(next.trainingCompleted));
        setHeroReason(next.heroReason || '');
      }
      return next;
    });
  }, [statusTab]);

  useEffect(() => {
    setLoading(true);
    refresh(statusTab)
      .catch((loadError) => setError(loadError.response?.data?.message || 'Unable to load Helper applications.'))
      .finally(() => setLoading(false));
  }, [statusTab, refresh]);

  const selectHelper = (helper) => {
    setSelected(helper);
    setApprovedServices(helper.approvedServices?.length ? helper.approvedServices : (helper.requestedServices?.length ? helper.requestedServices : ['hospital_visit']));
    setTrainingCompleted(Boolean(helper.trainingCompleted));
    setHeroReason(helper.heroReason || '');
    setError('');
    setNotice('');
  };

  const toggleService = (code) => {
    setApprovedServices((cur) => cur.includes(code) ? cur.filter((s) => s !== code) : [...cur, code]);
  };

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
    setWorking(true); setError(''); setNotice('');
    try {
      if (action === 'approve') {
        await approveHelper(selected.id, { approvedServices, trainingCompleted });
        setNotice('Rekha Worker approved for selected services!');
      } else {
        await rejectHelper(selected.id, reason.trim());
        setNotice('Application rejected.');
      }
      setSelected(null);
      setReason('');
      await refresh(statusTab);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to update this application.');
    } finally { setWorking(false); }
  };

  const saveServices = async () => {
    if (!selected) return;
    setWorking(true); setError(''); setNotice('');
    try {
      await updateHelperApprovedServices(selected.id, { approvedServices, trainingCompleted });
      setNotice('Per-service approvals & training status updated.');
      await refresh(statusTab);
    } catch (err) { setError(err.response?.data?.message || 'Unable to update services.'); }
    finally { setWorking(false); }
  };

  const toggleHero = async () => {
    if (!selected) return;
    setWorking(true); setError(''); setNotice('');
    try {
      await updateHelperHeroBadge(selected.id, { isOejaHero: !selected.isOejaHero, heroReason: heroReason || 'Emergency / social-good recognition' });
      setNotice(!selected.isOejaHero ? 'Oeja Hero badge granted!' : 'Oeja Hero badge removed.');
      await refresh(statusTab);
    } catch (err) { setError(err.response?.data?.message || 'Unable to update Oeja Hero badge.'); }
    finally { setWorking(false); }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="flex-1 px-5 py-10 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-[#14a397]">Admin · OejaRekha</p>
              <h1 className="mt-2 text-3xl font-bold text-[#07112e]">Rekha Worker Verification &amp; Hero Badges</h1>
              <p className="mt-1 text-sm text-slate-600">Review private KYC &amp; police verification, approve each service individually, and award Oeja Hero badges.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Filter:</span>
              {['Pending', 'Approved', 'Rejected'].map((tab) => (
                <button key={tab} type="button" onClick={() => { setSelected(null); setStatusTab(tab); }} className={`rounded-xl px-4 py-2 text-sm font-bold ${statusTab === tab ? 'bg-[#0047ab] text-white' : 'border bg-white text-slate-700'}`}>
                  {tab}{statusTab === tab ? ` (${helpers.length})` : ''}
                </button>
              ))}
            </div>
          </div>

          {error && <div role="alert" className="mt-6 flex gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle size={18} />{error}</div>}
          {notice && <div role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</div>}

          {loading ? <div className="flex justify-center py-20"><Loader2 className="animate-spin text-[#0047ab]" /></div> : (
            <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
              <section className="space-y-3">
                {helpers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#cfe0f3] bg-white p-8 text-center text-sm text-slate-500">No {statusTab.toLowerCase()} Helper applications.</div>
                ) : helpers.map((helper) => (
                  <button key={helper.id} type="button" onClick={() => selectHelper(helper)} className={`w-full rounded-2xl border bg-white p-5 text-left shadow-sm transition ${selected?.id === helper.id ? 'border-[#0047ab] ring-1 ring-[#0047ab]' : 'border-[#cfe0f3] hover:border-[#8fb2d8]'}`}>
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-[#07112e]">{helper.user?.firstName} {helper.user?.lastName}</p>
                      {helper.isOejaHero && <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-900"><Award size={12} />Hero</span>}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">{helper.locality || 'No locality'} · {helper.user?.email} · {helper.user?.phone}</p>
                    <p className="mt-1 text-xs text-slate-500">Services: {(helper.approvedServices?.length ? helper.approvedServices : helper.requestedServices || []).join(', ')}</p>
                  </button>
                ))}
              </section>

              <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm sm:p-8">
                {!selected ? <p className="text-sm text-slate-500">Select a Rekha Worker to review documents, approve per service, or award Oeja Hero.</p> : (
                  <div className="space-y-5">
                    <div>
                      <h2 className="text-xl font-bold text-[#07112e]">{selected.user?.firstName} {selected.user?.lastName}</h2>
                      <p className="mt-1 text-sm text-slate-500">{selected.gender || '—'} · {selected.locality || 'No locality'} · {selected.user?.email} · {selected.user?.phone}</p>
                      <p className="mt-1 text-xs text-slate-600">Languages: {(selected.languages || []).join(', ') || '—'} · Skills: {(selected.skills || []).join(', ') || '—'}</p>
                      <p className="mt-1 text-xs text-slate-600">Welfare: e-Shram {selected.welfare?.eShramId || 'Not registered'} · PM-JAY {selected.welfare?.pmJayStatus || 'not_enrolled'}</p>
                    </div>

                    <div className="space-y-2.5">
                      {(selected.documents || []).map((document) => (
                        <div key={document.documentType} className="flex items-center justify-between rounded-xl bg-[#f8fbff] p-4">
                          <div><p className="font-semibold text-slate-700">{document.documentType === 'Kyc' ? 'KYC document' : 'Police verification'}</p><p className="text-xs text-slate-500">{document.originalName}</p></div>
                          <button type="button" onClick={() => openDocument(document.documentType)} className="inline-flex items-center gap-2 rounded-lg bg-[#e8f2ff] px-3 py-2 text-sm font-bold text-[#0047ab]"><ExternalLink size={15} /> Open</button>
                        </div>
                      ))}
                    </div>

                    {/* Per-Service Approval Checkboxes (Blueprint Slide 2) */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Approve each service</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {ALL_SERVICES.map((svc) => (
                          <label key={svc.code} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={approvedServices.includes(svc.code)} onChange={() => toggleService(svc.code)} />
                            {svc.label}
                          </label>
                        ))}
                      </div>
                      <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                        <input type="checkbox" checked={trainingCompleted} onChange={(e) => setTrainingCompleted(e.target.checked)} />
                        Training verified &amp; completed
                      </label>
                    </div>

                    {statusTab === 'Pending' && (
                      <>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">Rejection reason (required to reject)
                          <textarea className="mt-2 w-full rounded-xl border border-[#d4e2ef] bg-[#f8fbff] p-3 text-sm font-normal normal-case tracking-normal text-slate-700 outline-none focus:border-[#0047ab]" rows="3" maxLength="500" value={reason} onChange={(event) => setReason(event.target.value)} />
                        </label>
                        <div className="flex flex-wrap gap-3">
                          <button type="button" disabled={working} onClick={() => review('approve')} className="inline-flex items-center gap-2 rounded-xl bg-[#0f8f84] px-4 py-3 text-sm font-bold text-white disabled:opacity-60"><CheckCircle2 size={17} /> Approve Worker &amp; Services</button>
                          <button type="button" disabled={working} onClick={() => review('reject')} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"><XCircle size={17} /> Reject</button>
                        </div>
                      </>
                    )}

                    {statusTab === 'Approved' && (
                      <div className="space-y-4">
                        <button type="button" disabled={working} onClick={saveServices} className="rounded-xl bg-[#0047ab] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">Save Service Approvals</button>
                        <div className="rounded-xl border border-purple-200 bg-purple-50 p-4 space-y-2">
                          <p className="flex items-center gap-1.5 text-sm font-bold text-purple-950"><Award size={16} />Oeja Hero Badge Recognition</p>
                          <input value={heroReason} onChange={(e) => setHeroReason(e.target.value)} placeholder="Reason (e.g. Handled cardiac emergency with 108)" className="w-full rounded-lg border bg-white p-2.5 text-sm" />
                          <button type="button" disabled={working} onClick={toggleHero} className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-bold text-white">
                            {selected.isOejaHero ? 'Revoke Oeja Hero Badge' : 'Approve Oeja Hero Badge'}
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="flex items-start gap-2 text-xs leading-5 text-slate-500"><ShieldCheck size={16} className="mt-0.5 shrink-0" />Approval controls only Rekha Worker verification. It does not change SOS Volunteer status or permissions.</p>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default AdminHelperReview;
