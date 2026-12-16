import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Database,
  FileSearch,
  KeyRound,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import oejaScanService from '../../services/oejaScanService';

const AdminOejaScanPage = () => {
  const { role } = useSelector((state) => state.auth);
  const isResearcherOnly = role === 'Researcher';

  const [activeTab, setActiveTab] = useState(isResearcherOnly ? 'research' : 'ops');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Tab 1: Ops Overview & Cases
  const [overview, setOverview] = useState(null);
  const [cases, setCases] = useState([]);
  const [opsTasks, setOpsTasks] = useState([]);
  const [searchQ, setSearchQ] = useState('');

  // Tab 2: Clinical Lead Major-Diff Queue
  const [leadQueue, setLeadQueue] = useState([]);

  // Tab 3: Weekly QA Spot-Checks
  const [spotChecks, setSpotChecks] = useState([]);

  // Tab 4: Complaints & CERT-In 6h Desk
  const [complaints, setComplaints] = useState([]);

  // Tab 5: Radiologists & Break-Glass / Audit Logs
  const [radiologists, setRadiologists] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [breakGlassForm, setBreakGlassForm] = useState({ oejaCode: '', reason: '' });
  const [breakGlassResult, setBreakGlassResult] = useState(null);

  // Tab 6: Research Copy 3 Exports (Withdrawal-Checked)
  const [researchData, setResearchData] = useState({ datasets: [], withdrawalsCount: 0, eligibleItems: 0 });
  const [exportForm, setExportForm] = useState({ studyTitle: '', ethicsApprovalRef: '', notes: '' });
  const [lastExportRecords, setLastExportRecords] = useState([]);

  // Tab 7: Isolated Legacy / Future-AI Registry
  const [aiServices, setAiServices] = useState([]);

  useEffect(() => {
    loadTab();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const loadTab = async () => {
    try {
      setLoading(true);
      setError('');
      if (activeTab === 'ops') {
        const [ov, cs, tasks] = await Promise.all([
          oejaScanService.getOpsOverview(),
          oejaScanService.searchScanCases({ q: searchQ }),
          oejaScanService.getOpsTasks(),
        ]);
        setOverview(ov.data);
        setCases(cs.data.cases || []);
        setOpsTasks(tasks.data.tasks || []);
      } else if (activeTab === 'clinical_lead') {
        const res = await oejaScanService.getClinicalLeadQueue();
        setLeadQueue(res.data.queue || []);
      } else if (activeTab === 'qa') {
        const res = await oejaScanService.listSpotChecks();
        setSpotChecks(res.data.spotChecks || []);
      } else if (activeTab === 'complaints') {
        const res = await oejaScanService.listAdminComplaints();
        setComplaints(res.data.complaints || []);
      } else if (activeTab === 'audit') {
        const [rads, logs] = await Promise.all([
          oejaScanService.listRadiologists(),
          oejaScanService.getAuditLogs(),
        ]);
        setRadiologists(rads.data.radiologists || []);
        setAuditLogs(logs.data.logs || []);
      } else if (activeTab === 'research') {
        const res = await oejaScanService.listResearchDatasets();
        setResearchData(res.data);
      } else if (activeTab === 'legacy_ai') {
        const res = await oejaScanService.getAiServices();
        setAiServices(res.data.services || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunLifecycle = async () => {
    try {
      const res = await oejaScanService.runLifecycleWorkers();
      setSuccessMsg(
        `Lifecycle workers completed: Reassigned ${res.data.reassignRes.reassignedCount}, Purged Copy-2 ${res.data.purgeRes.purgedCases}, Archived Glacier ${res.data.archiveRes.transitioned}.`
      );
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleApproveMajorDiff = async (caseId) => {
    try {
      await oejaScanService.reviewMajorDifference(caseId, {
        decision: 'approved',
        notes: 'Clinical Lead verified major difference; released with Talk-to-a-Doctor CTA.',
      });
      setSuccessMsg('Major difference reviewed by Clinical Lead and released to patient.');
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleSampleSpotChecks = async (copyType) => {
    try {
      const res = await oejaScanService.sampleSpotChecks({ copyType, count: 5 });
      setSuccessMsg(`Sampled ${res.data.count} cleaned ${copyType} file(s) for ${res.data.weekLabel}.`);
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleReviewSpotCheck = async (id, leakFound) => {
    try {
      await oejaScanService.reviewSpotCheck(id, {
        leakFound,
        leakSeverity: leakFound ? 'high' : 'none',
        leakDetails: leakFound ? 'Flagged during weekly QA spot-check' : '',
        remediationAction: leakFound ? 'Stop, fix cleaner rule & re-clean file' : 'Verified zero leaks',
      });
      setSuccessMsg(leakFound ? 'Leak logged & remediation Ops task created.' : 'Spot-check marked PASSED.');
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleResolveComplaint = async (id, markCertIn = false) => {
    try {
      await oejaScanService.updateAdminComplaint(id, {
        status: 'resolved',
        resolutionNotes: 'Resolved by Oeja Grievance Officer & Ops Desk.',
        markCertInReported: markCertIn,
        certInReferenceId: markCertIn ? `CERTIN-${Date.now().toString().slice(-6)}` : undefined,
      });
      setSuccessMsg('Complaint updated and audited.');
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleBreakGlass = async (e) => {
    e.preventDefault();
    try {
      setError('');
      const res = await oejaScanService.breakGlassLookup({
        oejaCode: breakGlassForm.oejaCode.trim(),
        reason: breakGlassForm.reason.trim(),
        breakGlass: true,
      });
      setBreakGlassResult(res.data.entry);
      setSuccessMsg('Break-glass Identity Vault lookup completed and recorded in append-only WORM audit log.');
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleExportResearch = async (e) => {
    e.preventDefault();
    try {
      setError('');
      const res = await oejaScanService.exportResearchDataset(exportForm);
      setLastExportRecords(res.data.records || []);
      setSuccessMsg(
        `Exported Copy 3 dataset ${res.data.datasetVersion.datasetVersion}: ${res.data.datasetVersion.recordCount} record(s) included, ${res.data.datasetVersion.excludedWithdrawnCodesCount} withdrawn case(s) excluded.`
      );
      setExportForm({ studyTitle: '', ethicsApprovalRef: '', notes: '' });
      loadTab();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const tabs = isResearcherOnly
    ? [{ id: 'research', label: 'Copy 3 Research Datasets', icon: Database }]
    : [
        { id: 'ops', label: '1. Ops & KPIs', icon: Activity },
        { id: 'clinical_lead', label: '2. Clinical Lead (Major Diff)', icon: Stethoscope },
        { id: 'qa', label: '3. Weekly QA Spot-Checks', icon: ClipboardCheck },
        { id: 'complaints', label: '4. Complaints & CERT-In', icon: MessageSquareWarning },
        { id: 'audit', label: '5. Audit, Break-Glass & Rads', icon: FileSearch },
        { id: 'research', label: '6. Research Copy 3 Exports', icon: Database },
        { id: 'legacy_ai', label: '7. Legacy / Future AI (Isolated)', icon: Cpu },
      ];

  return (
    <div
      className="flex flex-col lg:flex-row bg-[#eaf3fb] text-slate-900 font-sans"
      style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}
    >
      <Sidebar />

      <main className="flex-1 min-w-0 max-w-7xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#0047ab]/10 text-[#0047ab] text-xs font-bold uppercase">
              {isResearcherOnly ? 'Researcher Portal · Copy 3 Only' : 'OejaScan Ops, Compliance & QA Panel (Step 11)'}
            </span>
            <h1 className="text-3xl font-serif font-bold text-[#07112e] mt-1">
              {isResearcherOnly ? 'De-Identified Research Dataset Exports' : 'OejaScan Operations & Governance Cockpit'}
            </h1>
          </div>

          <div className="flex gap-2">
            {!isResearcherOnly && (
              <button
                type="button"
                onClick={handleRunLifecycle}
                className="px-3.5 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-[#0047ab]"
              >
                Run SLA / 90d Purge / Glacier Workers
              </button>
            )}
            <button
              type="button"
              onClick={loadTab}
              className="p-2.5 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab]"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertTriangle size={15} /> <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={15} /> <span>{successMsg}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-[#c2d6ec] mb-6 overflow-x-auto pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === t.id
                    ? 'bg-white border-t-2 border-x border-[#c2d6ec] border-t-[#0047ab] text-[#0047ab]'
                    : 'text-slate-600 hover:text-[#0047ab]'
                }`}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OPS & KPIS */}
        {activeTab === 'ops' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
              {[
                { label: 'Total Cases', val: overview.metrics.totalCases },
                { label: '1h Urgent', val: overview.metrics.urgentCases, cls: 'text-rose-600' },
                { label: 'Queued / Reading', val: `${overview.metrics.queuedCases}/${overview.metrics.readingCases}` },
                { label: 'Delivered', val: overview.metrics.deliveredCases, cls: 'text-emerald-700' },
                { label: 'Major Diff Pending', val: overview.metrics.clinicalLeadPending, cls: 'text-amber-600' },
                { label: 'QA Leaks Found', val: overview.metrics.spotChecksLeaks, cls: overview.metrics.spotChecksLeaks ? 'text-rose-600' : 'text-emerald-700' },
              ].map((k) => (
                <div key={k.label} className="bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm">
                  <span className="text-slate-500 block">{k.label}</span>
                  <span className={`text-2xl font-serif font-bold ${k.cls || 'text-[#07112e]'}`}>{k.val}</span>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold">
                <ShieldCheck size={16} /> India-Only Residency Confirmed: Primary {overview.residencyProof.primaryRegion} (Mumbai) · Backup {overview.residencyProof.backupRegion} (Hyderabad) · Signed URLs 10m · Audit Logs 180d WORM
              </div>
              <div className="text-slate-500">
                RADPEER Concordance: Agrees {overview.metrics.concordance.agrees} · Small {overview.metrics.concordance.smallDifference} · Major {overview.metrics.concordance.majorDifference}
              </div>
            </div>

            {/* Cases Search */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="font-serif font-bold text-[#07112e] text-base">Case Search & SLA Monitor</h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Search caseNo / OP-code..."
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    className="px-3 py-1.5 text-xs border rounded-lg"
                  />
                  <button type="button" onClick={loadTab} className="px-3 py-1.5 rounded-lg bg-[#0047ab] text-white text-xs font-bold">
                    Search
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="p-2.5">Case / Oeja Code</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Turnaround</th>
                      <th className="p-2.5">3 Copies</th>
                      <th className="p-2.5 text-right">Ops Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cases.map((c) => (
                      <tr key={c._id}>
                        <td className="p-2.5 font-mono">
                          <div className="font-bold text-[#07112e]">{c.caseNo}</div>
                          <div className="text-[10px] text-[#0047ab]">{c.oejaCode || '—'}</div>
                        </td>
                        <td className="p-2.5 uppercase font-bold">{c.status.replace(/_/g, ' ')}</td>
                        <td className="p-2.5">{c.urgent ? '1h URGENT' : '24h Normal'}</td>
                        <td className="p-2.5 text-[11px]">
                          C1:{c.copies?.clinicalReady ? '✓' : '·'} C2:{c.copies?.radiologistReady ? '✓' : '·'} C3:{c.copies?.researchReady ? '✓' : '—'}
                        </td>
                        <td className="p-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => oejaScanService.reassignCaseRadiologist(c._id, { reason: 'Ops manual return to worklist' }).then(loadTab)}
                            className="text-[#0047ab] font-bold hover:underline"
                          >
                            Re-Queue
                          </button>
                          <button
                            type="button"
                            onClick={() => oejaScanService.opsRefundCase(c._id, { reason: 'Ops manual refund' }).then(loadTab)}
                            className="text-rose-600 font-bold hover:underline"
                          >
                            Refund
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Ops Tasks */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <h3 className="font-serif font-bold text-[#07112e] text-base mb-3">Open Ops Tasks ({opsTasks.length})</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {opsTasks.map((t) => (
                  <div key={t._id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-bold text-[#07112e]">{t.title}</span>
                      <span className="block text-slate-500">{t.details}</span>
                    </div>
                    {t.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => oejaScanService.resolveOpsTask(t._id, { status: 'completed', resolutionNote: 'Completed by Ops' }).then(loadTab)}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        Mark Done
                      </button>
                    ) : (
                      <span className="text-emerald-700 font-bold">Completed</span>
                    )}
                  </div>
                ))}
                {opsTasks.length === 0 && <p className="text-slate-400 py-4 text-center">No Ops tasks.</p>}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CLINICAL LEAD MAJOR DIFFERENCE REVIEW */}
        {activeTab === 'clinical_lead' && (
          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="font-serif font-bold text-[#07112e] text-lg">Major Difference Clinical Lead Queue</h3>
            {leadQueue.map(({ case: c, report }) => (
              <div key={c._id} className="p-4 border border-amber-300 bg-amber-50/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold font-mono text-[#07112e]">{c.caseNo} · {c.oejaCode}</div>
                  <div className="text-slate-700 mt-1"><strong>Impression:</strong> {report?.impression}</div>
                  <div className="text-amber-900 mt-1"><strong>Comparison Note:</strong> {report?.centreComparison?.note || 'Major difference flagged'}</div>
                </div>
                {c.status === 'clinical_lead_review' ? (
                  <button
                    type="button"
                    onClick={() => handleApproveMajorDiff(c._id)}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold uppercase shrink-0"
                  >
                    Approve & Release With Doctor CTA
                  </button>
                ) : (
                  <span className="text-emerald-700 font-bold uppercase">Reviewed & Released</span>
                )}
              </div>
            ))}
            {leadQueue.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No major-difference cases pending Clinical Lead review.</p>}
          </div>
        )}

        {/* TAB 3: WEEKLY QA SPOT-CHECKS */}
        {activeTab === 'qa' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSampleSpotChecks('radiologist')}
                className="px-4 py-2 rounded-xl bg-[#0047ab] text-white text-xs font-bold"
              >
                Sample 5 Copy-2 (Radiologist) Files
              </button>
              <button
                type="button"
                onClick={() => handleSampleSpotChecks('research')}
                className="px-4 py-2 rounded-xl bg-[#0d9488] text-white text-xs font-bold"
              >
                Sample 5 Copy-3 (Research) Files
              </button>
            </div>
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="p-2.5">Week</th>
                    <th className="p-2.5">Case / Copy</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">QA Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {spotChecks.map((sc) => (
                    <tr key={sc._id}>
                      <td className="p-2.5 font-mono">{sc.weekLabel}</td>
                      <td className="p-2.5">
                        <span className="font-bold">{sc.case?.caseNo}</span> ({sc.copyType})
                      </td>
                      <td className="p-2.5 font-bold uppercase">{sc.status}</td>
                      <td className="p-2.5 text-right space-x-2">
                        {sc.status === 'pending' && (
                          <>
                            <button onClick={() => handleReviewSpotCheck(sc._id, false)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">
                              Pass (0 Leaks)
                            </button>
                            <button onClick={() => handleReviewSpotCheck(sc._id, true)} className="px-2.5 py-1 rounded bg-rose-600 text-white font-bold">
                              Flag Leak
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {spotChecks.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No spot-checks sampled yet.</p>}
            </div>
          </div>
        )}

        {/* TAB 4: COMPLAINTS & CERT-IN 6-HOUR DESK */}
        {activeTab === 'complaints' && (
          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="font-serif font-bold text-[#07112e] text-lg">Complaints & CERT-In 6-Hour Incident Tracker</h3>
            {complaints.map((cmp) => (
              <div key={cmp._id} className="p-4 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#07112e]">{cmp.ticketNo}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase text-[10px]">{cmp.category}</span>
                    {cmp.certInReportable && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold uppercase text-[10px]">
                        CERT-In 6h Window
                      </span>
                    )}
                  </div>
                  <div className="font-bold mt-1">{cmp.subject}</div>
                  <div className="text-slate-600">{cmp.description}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {cmp.status !== 'resolved' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleResolveComplaint(cmp._id, false)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        Resolve
                      </button>
                      {cmp.certInReportable && (
                        <button
                          type="button"
                          onClick={() => handleResolveComplaint(cmp._id, true)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold"
                        >
                          Log CERT-In Report & Resolve
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-emerald-700 font-bold uppercase">Resolved</span>
                  )}
                </div>
              </div>
            ))}
            {complaints.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No open complaints.</p>}
          </div>
        )}

        {/* TAB 5: AUDIT LOGS, BREAK-GLASS IDENTITY VAULT & RADIOLOGISTS */}
        {activeTab === 'audit' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Break-Glass Lookup */}
              <div className="bg-white border border-amber-300 rounded-2xl p-5 shadow-sm text-xs">
                <h3 className="font-serif font-bold text-[#07112e] text-base mb-2 flex items-center gap-1.5">
                  <KeyRound size={16} className="text-amber-600" /> Break-Glass Identity Vault Lookup (Audited)
                </h3>
                <form onSubmit={handleBreakGlass} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Enter Oeja Code (e.g. OP-7F3K9Q2M)"
                    value={breakGlassForm.oejaCode}
                    onChange={(e) => setBreakGlassForm({ ...breakGlassForm, oejaCode: e.target.value })}
                    className="w-full p-2 border rounded-lg font-mono"
                  />
                  <input
                    type="text"
                    required
                    minLength={6}
                    placeholder="Mandatory documented reason (logged to WORM audit)..."
                    value={breakGlassForm.reason}
                    onChange={(e) => setBreakGlassForm({ ...breakGlassForm, reason: e.target.value })}
                    className="w-full p-2 border rounded-lg"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold uppercase">
                    Execute Audited Lookup
                  </button>
                </form>
                {breakGlassResult && (
                  <div className="mt-3 p-3 bg-slate-50 border rounded-xl font-mono text-[11px]">
                    <div>Name: {breakGlassResult.clinicalIdentitySnapshot?.fullName || 'N/A'}</div>
                    <div>Oeja Code: {breakGlassResult.oejaCode}</div>
                    <div>Research Excluded: {String(breakGlassResult.researchExcluded)}</div>
                  </div>
                )}
              </div>

              {/* Verified Partner Radiologists */}
              <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm text-xs">
                <h3 className="font-serif font-bold text-[#07112e] text-base mb-2 flex items-center gap-1.5">
                  <UserCheck size={16} className="text-[#0d9488]" /> Verified Partner Radiologists ({radiologists.length})
                </h3>
                <div className="divide-y divide-slate-100">
                  {radiologists.map((r) => (
                    <div key={r._id} className="py-2 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-[#07112e]">
                          Dr. {r.user?.firstName} {r.user?.lastName} ({r.qualification})
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          Reg: {r.nmcRegistrationNumber} · HPR: {r.abdmHprId || 'N/A'} {r.isClinicalLead ? '· CLINICAL LEAD' : ''}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold uppercase text-[10px]">
                        {r.verificationStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Append-Only Audit Events */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <h3 className="font-serif font-bold text-[#07112e] text-base mb-3">
                Append-Only Audit Log (180-Day CERT-In WORM Mirror)
              </h3>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="p-2">Time</th>
                      <th className="p-2">Action</th>
                      <th className="p-2">Case</th>
                      <th className="p-2">Actor Role / Copy</th>
                      <th className="p-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((l) => (
                      <tr key={l._id} className={l.breakGlass ? 'bg-amber-50' : ''}>
                        <td className="p-2 whitespace-nowrap text-slate-500">{new Date(l.createdAt).toLocaleString('en-IN')}</td>
                        <td className="p-2 font-mono font-bold text-[#07112e]">{l.action}</td>
                        <td className="p-2 font-mono">{l.caseNo || '—'}</td>
                        <td className="p-2">{l.actorRole} ({l.copyType})</td>
                        <td className="p-2 text-slate-600">{l.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: COPY 3 RESEARCH DATASET EXPORTS */}
        {activeTab === 'research' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm text-xs">
              <h3 className="font-serif font-bold text-[#07112e] text-base mb-2">
                Export Ethics-Approved Research Dataset (Copy 3 ONLY · Withdrawal-Filtered)
              </h3>
              <p className="text-slate-600 mb-3">
                Eligible Copy-3 items: <strong>{researchData.eligibleItems}</strong> · Active research withdrawals excluded automatically: <strong>{researchData.withdrawalsCount}</strong>. Zero access to Clinical Copy or Identity Vault.
              </p>
              <form onSubmit={handleExportResearch} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Ethics-approved study title"
                  value={exportForm.studyTitle}
                  onChange={(e) => setExportForm({ ...exportForm, studyTitle: e.target.value })}
                  className="p-2 border rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Ethics Committee Approval Ref (e.g. IEC-2026-041)"
                  value={exportForm.ethicsApprovalRef}
                  onChange={(e) => setExportForm({ ...exportForm, ethicsApprovalRef: e.target.value })}
                  className="p-2 border rounded-lg"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#0047ab] text-white font-bold uppercase">
                  Export Copy 3 Dataset
                </button>
              </form>
              {lastExportRecords.length > 0 && (
                <div className="mt-4 p-3 bg-slate-50 rounded-xl">
                  <div className="font-bold mb-1">Exported Research Codes ({lastExportRecords.length}):</div>
                  <div className="flex flex-wrap gap-2">
                    {lastExportRecords.map((r, i) =>
                      r.signedUrl ? (
                        <a
                          key={i}
                          href={r.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          download={r.filename || `${r.researchCode}.dcm`}
                          className="px-2.5 py-1 rounded bg-white border border-[#cfe0f3] hover:border-[#0047ab] text-[#0047ab] font-mono text-[11px] font-semibold"
                        >
                          {r.researchCode} · {r.modality} ({r.ageBand}, {r.sex}) ↓
                        </a>
                      ) : (
                        <span key={i} className="px-2 py-1 rounded bg-white border font-mono text-[11px]">
                          {r.researchCode} · {r.modality} ({r.ageBand}, {r.sex})
                        </span>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm text-xs">
              <h3 className="font-serif font-bold text-[#07112e] text-base mb-3">Dataset Version Log</h3>
              <div className="divide-y divide-slate-100">
                {(researchData.datasets || []).map((ds) => (
                  <div key={ds._id} className="py-2 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-[#07112e]">{ds.datasetVersion}</span> — {ds.studyTitle} ({ds.ethicsApprovalRef})
                    </div>
                    <span className="text-slate-500">
                      Included: {ds.recordCount} · Excluded Withdrawn: {ds.excludedWithdrawnCodesCount}
                    </span>
                  </div>
                ))}
                {(researchData.datasets || []).length === 0 && (
                  <p className="text-slate-400 text-center py-4">No research datasets exported yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: ISOLATED LEGACY / FUTURE-AI REGISTRY */}
        {activeTab === 'legacy_ai' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm text-xs space-y-3">
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900">
              <strong>Build Plan Scope Notice (Slide 2):</strong> AI model building, training, and inference are tracked under a separate future plan and are <strong>not executed</strong> in the active v1.0 blind-first second-opinion clinical workflow.
            </div>
            <div className="divide-y divide-slate-100">
              {aiServices.map((s) => (
                <div key={s.code} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#07112e]">{s.name}</span>{' '}
                    <span className="font-mono text-slate-400">({s.code} · v{s.version})</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase text-[10px]">
                    {s.status} · {s.mode}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminOejaScanPage;
