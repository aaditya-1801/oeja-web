import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileWarning,
  MapPin,
  MessageSquare,
  RefreshCw,
  Settings,
  Shield,
  Wallet,
  X,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import RekhaChatWindow from '../../components/rekha/RekhaChatWindow';
import {
  getAdminInsuranceClaims,
  getAdminRekhaAuditChat,
  getAdminRekhaComplaints,
  getAdminRekhaEmergencies,
  getAdminRekhaLiveDesk,
  getAdminRekhaPricing,
  getAdminWorkerPayouts,
  markAdminWorkerPayoutPaid,
  publishAdminRekhaPricing,
  resolveAdminRekhaComplaint,
  updateAdminInsuranceClaim,
  updateAdminRekhaEmergency,
} from '../../services/rekha.service';

const rupees = (paise) => Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '₹0.00';

export default function AdminRekhaOpsDesk() {
  const [tab, setTab] = useState('live');
  const [liveDesk, setLiveDesk] = useState(null);
  const [emergencies, setEmergencies] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [claims, setClaims] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [pricingConfig, setPricingConfig] = useState(null);
  const [pricingDraft, setPricingDraft] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [auditModal, setAuditModal] = useState(null);
  const [auditLoading, setAuditLoading] = useState(false);

  const openAuditChat = async (bookingId) => {
    setAuditLoading(true);
    setError('');
    try {
      const { data } = await getAdminRekhaAuditChat(bookingId);
      setAuditModal(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load auditable chat log.');
    } finally {
      setAuditLoading(false);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [deskRes, emRes, compRes, claimRes, payRes, priceRes] = await Promise.all([
        getAdminRekhaLiveDesk(),
        getAdminRekhaEmergencies(),
        getAdminRekhaComplaints(),
        getAdminInsuranceClaims(),
        getAdminWorkerPayouts(),
        getAdminRekhaPricing().catch(() => ({ data: null })),
      ]);
      setLiveDesk(deskRes.data.liveDesk);
      setEmergencies(emRes.data.incidents || []);
      setComplaints(compRes.data.complaints || []);
      setClaims(claimRes.data.claims || []);
      setPayouts(payRes.data.payouts || []);
      if (priceRes.data?.pricing) {
        setPricingConfig(priceRes.data.pricing);
        setPricingDraft({
          nightEndHour: priceRes.data.pricing.hourly?.nightEndHour ?? 6,
          platformFeeBps: priceRes.data.pricing.hourly?.platformFeeBps ?? 1500,
          payoutCycleDays: priceRes.data.pricing.hourly?.payoutCycleDays ?? 30,
          tripProtectionFeePaise: priceRes.data.pricing.hourly?.tripProtectionFeePaise ?? 1500,
          defaultLockLeadMinutes: priceRes.data.pricing.hourly?.defaultLockLeadMinutes ?? 120,
          gigWorkerFundBps: priceRes.data.pricing.hourly?.gigWorkerFundBps ?? 0,
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load Ops & Safety Desk.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  const updateEmergency = async (id, status, heroNominated = false) => {
    setError(''); setNotice('');
    try {
      await updateAdminRekhaEmergency(id, { status, note: `Ops updated status to ${status}`, heroNominated });
      setNotice(`Emergency updated to ${status}.`);
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not update emergency.'); }
  };

  const refundFakeQrFirst = async (complaint) => {
    setError(''); setNotice('');
    try {
      await resolveAdminRekhaComplaint(complaint._id, {
        markFamilyRefunded: true,
        workerAction: 'suspended',
        status: 'resolved',
        opsNotes: 'Refund-first executed for family; worker suspended.',
      });
      setNotice('Family marked refunded FIRST and worker action applied.');
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not resolve complaint.'); }
  };

  const updateClaim = async (claimId, status) => {
    setError(''); setNotice('');
    try {
      await updateAdminInsuranceClaim(claimId, { status, opsNotes: `Updated by Ops to ${status}` });
      setNotice(`Insurance claim moved to ${status}.`);
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not update claim.'); }
  };

  const payPayout = async (payoutId) => {
    setError(''); setNotice('');
    try {
      await markAdminWorkerPayoutPaid(payoutId, {});
      setNotice('Worker payout marked PAID.');
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not settle payout.'); }
  };

  const savePricingPolicy = async (e) => {
    e.preventDefault();
    if (!pricingConfig || !pricingDraft) return;
    setError(''); setNotice('');
    try {
      await publishAdminRekhaPricing({
        expectedVersion: pricingConfig.version,
        pricesPaise: {
          REKHA_HALF: pricingConfig.components.REKHA_HALF.amountPaise,
          REKHA_FULL: pricingConfig.components.REKHA_FULL.amountPaise,
          REKHA_EXTRA_30: pricingConfig.components.REKHA_EXTRA_30.amountPaise,
        },
        hourlyConfig: {
          nightEndHour: Number(pricingDraft.nightEndHour),
          platformFeeBps: Number(pricingDraft.platformFeeBps),
          payoutCycleDays: Number(pricingDraft.payoutCycleDays),
          tripProtectionFeePaise: Number(pricingDraft.tripProtectionFeePaise),
          defaultLockLeadMinutes: Number(pricingDraft.defaultLockLeadMinutes),
          gigWorkerFundBps: Number(pricingDraft.gigWorkerFundBps),
        },
      });
      setNotice('New immutable Pricing & Policy version published!');
      await loadAll();
    } catch (err) { setError(err.response?.data?.message || 'Could not publish pricing version.'); }
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-slate-50">
      <Sidebar />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-6 md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Admin · Oeja Rekha</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">Ops &amp; Safety Control Tower</h1>
            <p className="mt-1 text-sm text-slate-600">Live trip map monitoring, 108 emergency desk, Fake QR refund-first complaints, insurance claims, worker payouts &amp; launch parameters.</p>
          </div>
          <button type="button" onClick={loadAll} className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-bold text-slate-800 shadow-sm"><RefreshCw size={15} />Refresh</button>
        </div>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{notice}</p>}

        {/* KPI Summary Strip */}
        {liveDesk && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Active Live Trips</p><p className="mt-1 text-2xl font-bold text-blue-700">{liveDesk.activeTripsCount}</p></div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4"><p className="text-xs text-rose-700">Active 108 Emergencies</p><p className="mt-1 text-2xl font-bold text-rose-800">{liveDesk.activeEmergenciesCount}</p></div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-xs text-amber-800">Fake QR Pending Refund-First</p><p className="mt-1 text-2xl font-bold text-amber-900">{liveDesk.fakeQrPendingCount}</p></div>
            <div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Open Insurance Claims</p><p className="mt-1 text-2xl font-bold text-emerald-700">{liveDesk.openClaimsCount}</p></div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'live', label: 'Live Trips & GPS', icon: <MapPin size={15} /> },
            { id: 'emergencies', label: `108 Safety Desk (${emergencies.length})`, icon: <AlertTriangle size={15} /> },
            { id: 'complaints', label: `Complaints & Fake QR (${complaints.length})`, icon: <FileWarning size={15} /> },
            { id: 'claims', label: `Insurance Claims (${claims.length})`, icon: <Shield size={15} /> },
            { id: 'payouts', label: 'Payouts & Policy', icon: <Wallet size={15} /> },
          ].map(({ id, label, icon }) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold ${tab === id ? 'bg-blue-700 text-white' : 'border bg-white text-slate-700'}`}>
              {icon}{label}
            </button>
          ))}
        </div>

        {loading ? <p>Loading Ops Desk…</p> : (
          <>
            {tab === 'live' && (
              <section className="space-y-3">
                {(liveDesk?.activeTrips || []).length === 0 ? <p className="rounded-2xl border bg-white p-6 text-sm text-slate-600">No active live trips right now.</p> : liveDesk.activeTrips.map((trip) => (
                  <article key={trip._id} className={`rounded-2xl border bg-white p-5 shadow-sm ${trip.hasActiveEmergency ? 'border-rose-400 ring-2 ring-rose-200' : ''}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900">{trip.hospitalName || trip.hospital?.name || 'Rekha Trip'} · {trip.pickupAddress?.locality || trip.department}</p>
                        <p className="text-xs text-slate-600">Worker: {trip.helper?.user ? `${trip.helper.user.firstName} ${trip.helper.user.lastName}` : 'Unassigned'} · Status: <strong className="uppercase">{trip.visitStatus}</strong> · Chat: <strong className="uppercase">{trip.chatSession?.status || 'open'}</strong></p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">Insurance: {trip.insurance?.coverStatus || 'inactive'}</span>
                        <button
                          type="button"
                          disabled={auditLoading}
                          onClick={() => openAuditChat(trip._id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0047ab] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#003a8c]"
                        >
                          <MessageSquare size={13} /> Inspect Audit Chat
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
                      <span>Travel: {trip.travelLog?.mode || '—'} {trip.travelLog?.vehicleNumber ? `(#${trip.travelLog.vehicleNumber})` : ''}</span>
                      <span>GPS: {trip.tripTimer?.lastKnownGps?.lat ? `${trip.tripTimer.lastKnownGps.lat.toFixed(4)}, ${trip.tripTimer.lastKnownGps.lng.toFixed(4)}` : 'Waiting for GPS'}</span>
                      <span>Shifts: {trip.shiftCount || 1}</span>
                    </div>
                  </article>
                ))}
              </section>
            )}

            {tab === 'emergencies' && (
              <section className="space-y-3">
                {emergencies.length === 0 ? <p className="rounded-2xl border bg-white p-6 text-sm text-slate-600">No emergency incidents recorded.</p> : emergencies.map((inc) => (
                  <article key={inc._id} className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-rose-900">{inc.description}</p>
                        <p className="mt-1 text-xs text-slate-600">108 called first: <strong>{inc.called108First ? 'YES' : 'NO — CALL 108 IMMEDIATELY'}</strong> · Status: <strong className="uppercase">{inc.status}</strong></p>
                        {inc.gps?.lat && <p className="text-xs text-slate-500">Live GPS: {inc.gps.lat}, {inc.gps.lng}</p>}
                      </div>
                      {inc.status !== 'resolved' && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => updateEmergency(inc._id, 'ambulance_dispatched')} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">108 Dispatched</button>
                          <button type="button" onClick={() => updateEmergency(inc._id, 'resolved', true)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Resolve &amp; Nominate Hero</button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            )}

            {tab === 'complaints' && (
              <section className="space-y-3">
                {complaints.length === 0 ? <p className="rounded-2xl border bg-white p-6 text-sm text-slate-600">No complaints filed.</p> : complaints.map((c) => (
                  <article key={c._id} className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-slate-900 uppercase">{c.category.replaceAll('_', ' ')} · <span className="text-xs font-semibold text-rose-700">{c.severity}</span></p>
                        <p className="mt-1 text-sm text-slate-700">{c.description}</p>
                        <p className="mt-1 text-xs text-slate-500">Refund-first status: <strong>{c.refundFirstStatus}</strong> · Worker action: <strong>{c.workerAction}</strong> · Status: <strong>{c.status}</strong></p>
                      </div>
                      {c.status !== 'resolved' && (
                        <button type="button" onClick={() => refundFakeQrFirst(c)} className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white">
                          {c.refundFirstRequired ? 'Refund Family First & Suspend Worker' : 'Resolve Complaint'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            )}

            {tab === 'claims' && (
              <section className="space-y-3">
                {claims.length === 0 ? <p className="rounded-2xl border bg-white p-6 text-sm text-slate-600">No insurance claims submitted.</p> : claims.map((cl) => (
                  <article key={cl._id} className="rounded-2xl border bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold uppercase text-slate-900">{cl.coverType.replaceAll('_', ' ')} · Policy: {cl.policyReference || 'Group Policy'}</p>
                        <p className="mt-1 text-sm text-slate-700">{cl.incidentDescription}</p>
                        <p className="mt-1 text-xs text-slate-500">Status: <strong>{cl.status}</strong></p>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => updateClaim(cl._id, 'insurer_filed')} className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white">File with Insurer</button>
                        <button type="button" onClick={() => updateClaim(cl._id, 'settled')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Mark Settled</button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            )}

            {tab === 'payouts' && (
              <div className="space-y-6">
                <section className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-slate-900">Worker Payout Batches</h2>
                  {payouts.length === 0 ? <p className="text-sm text-slate-500">No payout batches generated yet.</p> : payouts.map((p) => (
                    <div key={p._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
                      <div>
                        <p className="font-bold">{p.helper?.user ? `${p.helper.user.firstName} ${p.helper.user.lastName}` : 'Worker'} · {p.bookingsCount} trips</p>
                        <p className="text-xs text-slate-600">Gross {rupees(p.grossEarningsPaise)} − Fee {rupees(p.platformFeePaise)} − Penalties {rupees(p.penaltiesDeductedPaise)} = <strong>Net {rupees(p.netPayoutPaise)}</strong></p>
                      </div>
                      {p.status !== 'paid' ? (
                        <button type="button" onClick={() => payPayout(p._id)} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white">Mark Paid</button>
                      ) : <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">PAID · {p.payoutReference}</span>}
                    </div>
                  ))}
                </section>

                {pricingDraft && (
                  <form onSubmit={savePricingPolicy} className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Settings size={17} />Blueprint Launch Policy Parameters (Slide 11 Configurable Settings)</h2>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <label className="text-xs font-bold text-slate-600">Night End Hour (0–23 IST)
                        <input type="number" min={0} max={23} value={pricingDraft.nightEndHour} onChange={(e) => setPricingDraft((c) => ({ ...c, nightEndHour: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Platform Fee (bps · 1500 = 15%)
                        <input type="number" min={0} max={5000} value={pricingDraft.platformFeeBps} onChange={(e) => setPricingDraft((c) => ({ ...c, platformFeeBps: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Payout Cycle Days (7 weekly / 30 monthly)
                        <input type="number" min={7} max={31} value={pricingDraft.payoutCycleDays} onChange={(e) => setPricingDraft((c) => ({ ...c, payoutCycleDays: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Trip Protection Fee (paise · 1500 = ₹15)
                        <input type="number" min={0} value={pricingDraft.tripProtectionFeePaise} onChange={(e) => setPricingDraft((c) => ({ ...c, tripProtectionFeePaise: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Default Lock Lead (minutes)
                        <input type="number" min={15} max={1440} value={pricingDraft.defaultLockLeadMinutes} onChange={(e) => setPricingDraft((c) => ({ ...c, defaultLockLeadMinutes: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                      <label className="text-xs font-bold text-slate-600">Gig-Worker Fund (bps · 100–200 = 1–2%)
                        <input type="number" min={0} max={500} value={pricingDraft.gigWorkerFundBps} onChange={(e) => setPricingDraft((c) => ({ ...c, gigWorkerFundBps: e.target.value }))} className="mt-1 w-full rounded-lg border p-2 text-sm font-normal" />
                      </label>
                    </div>
                    <button className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">Publish New Policy Version</button>
                  </form>
                )}
              </div>
            )}
          </>
        )}

        {/* Admin Auditable Chat Inspector Modal */}
        {auditModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#07112e]">Auditable Booking Chat Log</h2>
                  <p className="text-xs text-slate-600">
                    Consent: <strong>{auditModal.auditSummary?.chatAuditConsent?.consented ? 'Recorded ✓' : 'Legacy'}</strong>
                    {' · '}Messages: <strong>{auditModal.auditSummary?.totalMessages || 0}</strong>
                    {' · '}Map Pins: <strong>{auditModal.auditSummary?.pinnedLocationsCount || 0}</strong>
                    {' · '}Documents: <strong>{auditModal.auditSummary?.sharedDocumentsCount || 0}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuditModal(null)}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  aria-label="Close audit modal"
                >
                  <X size={18} />
                </button>
              </div>
              <RekhaChatWindow
                booking={auditModal.booking}
                viewerRole="Admin"
                readOnly
                initialMessages={auditModal.messages || []}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
