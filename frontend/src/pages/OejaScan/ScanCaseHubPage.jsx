import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  ArrowRight,
  ArrowLeft,
  Loader2,
  RefreshCw,
  AlertTriangle,
  UserCheck,
  PhoneCall,
  ChevronDown,
  ChevronUp,
  MessageSquareWarning,
  Clock,
  Settings,
} from 'lucide-react';
import Footer from '../../components/common/Footer';
import Sidebar from '../../components/common/Sidebar';
import oejaScanService from '../../services/oejaScanService';

const PATIENT_STEPS = [
  {
    id: 'received',
    label: 'Scan Received',
    sub: 'Files safely stored',
    statuses: ['started', 'created', 'uploaded', 'ops_download_pending', 'consented'],
  },
  {
    id: 'checked',
    label: 'Privacy & Safety Checked',
    sub: 'Identity & quality verified',
    statuses: ['mismatch_paused', 'checked', 'queued'],
  },
  {
    id: 'reviewing',
    label: 'Specialist Reviewing',
    sub: 'Unbiased MD review',
    statuses: ['reading', 'in_review', 'clinical_lead_review'],
  },
  {
    id: 'ready',
    label: 'Report Ready',
    sub: 'Signed & delivered',
    statuses: ['signed', 'delivered'],
  },
];

const PURPOSE_LABELS = {
  second_opinion: 'Clinical Second-Opinion Review',
  research: 'Anonymous Medical Research',
  abha_link: 'ABHA Health ID Link',
  paid_vault: 'Oeja Patient Vault Access',
};

const ROLE_LABELS = {
  scan_dicom: 'Medical Scan',
  film_photo: 'X-Ray Film Photo',
  centre_report: 'Original Centre Report',
  patient_document: 'Supporting Document',
};

const ScanCaseHubPage = () => {
  const { id } = useParams();

  const [scanCase, setScanCase] = useState(null);
  const [items, setItems] = useState([]);
  const [consents, setConsents] = useState([]);
  const [opsTasks, setOpsTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  // Complaint drawer state
  const [showComplaint, setShowComplaint] = useState(false);
  const [complaintForm, setComplaintForm] = useState({
    category: 'turnaround_delay',
    subject: '',
    description: '',
  });

  const timerRef = useRef(null);

  const fetchCaseDetails = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const res = await oejaScanService.getCaseById(id);
      setScanCase(res.data.case);
      setItems(res.data.items || []);
      setConsents(res.data.consents || []);
      setOpsTasks(res.data.opsTasks || []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load case');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCaseDetails(true);
    timerRef.current = setInterval(() => fetchCaseDetails(false), 5000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleIdentityAction = async (action) => {
    try {
      setActionLoading(true);
      setError('');
      await oejaScanService.resolveIdentityMismatch(id, {
        action,
        note: action === 'confirm' ? 'Confirmed scan belongs to the patient' : 'Wrong patient scan — cancel & refund',
      });
      setSuccessMsg(
        action === 'confirm'
          ? 'Thank you for confirming. Your scan has been forwarded to our specialist.'
          : 'Case cancelled and your payment hold has been automatically refunded.'
      );
      await fetchCaseDetails(false);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitComplaint = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      setError('');
      const res = await oejaScanService.createComplaint({
        caseId: scanCase._id,
        ...complaintForm,
      });
      setSuccessMsg(`Support ticket ${res.data.complaint.ticketNo} logged with our Care & Grievance team.`);
      setShowComplaint(false);
      setComplaintForm({ category: 'turnaround_delay', subject: '', description: '' });
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc]">
        <Sidebar />
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 flex items-center justify-center">
            <Loader2 size={32} className="animate-spin text-[#0047ab]" />
          </div>
          <Footer />
        </div>
      </div>
    );
  }

  if (!scanCase) {
    return (
      <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc]">
        <Sidebar />
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
            <div className="bg-white border border-rose-200 rounded-3xl p-8 max-w-md text-center shadow-sm">
              <AlertCircle size={36} className="text-rose-500 mx-auto mb-3" />
              <h2 className="text-xl font-serif font-bold text-[#07112e] mb-2">Case Unavailable</h2>
              <p className="text-xs text-slate-500 mb-5">{error || 'Case not found or access denied.'}</p>
              <Link to="/scan" className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase">
                Back to OejaScan
              </Link>
            </div>
          </div>
          <Footer />
        </div>
      </div>
    );
  }

  const st = scanCase.status;
  const isRejected = ['rejected', 'refunded'].includes(st);
  const isReady = ['signed', 'delivered'].includes(st);
  const activeStepIdx = Math.max(
    0,
    PATIENT_STEPS.findIndex((s) => s.statuses.includes(st))
  );

  const getStatusSummary = () => {
    if (isReady) {
      return {
        title: 'Your second-opinion report is ready',
        desc: 'Our certified radiologist has completed and signed your review.',
      };
    }
    if (isRejected) {
      return {
        title: scanCase.refunded ? 'Scan could not be reviewed — Refund issued' : 'Scan could not be reviewed',
        desc: scanCase.rejectionReason || 'There was a safety or scan-type issue with the uploaded files.',
      };
    }
    if (st === 'mismatch_paused') {
      return {
        title: 'Quick confirmation needed',
        desc: 'The name or details on the scan look slightly different from your profile. Please confirm below so we can proceed safely.',
      };
    }
    if (st === 'ops_download_pending') {
      return {
        title: 'Fetching your scan from the diagnostic centre',
        desc: `We received your link${scanCase.centreLink?.centreName ? ` from ${scanCase.centreLink.centreName}` : ''}. Our care team is retrieving your scan files securely (${opsTasks.length || 1} task active).`,
      };
    }
    if (st === 'clinical_lead_review') {
      return {
        title: 'Senior specialist double-checking your report',
        desc: 'Our radiologist noticed an important difference from your earlier centre report. Our Clinical Lead is reviewing it carefully before release.',
      };
    }
    if (['reading', 'in_review'].includes(st)) {
      return {
        title: 'A certified specialist is reviewing your scan',
        desc: 'Your personal name is kept hidden during the review so the medical opinion stays 100% unbiased.',
      };
    }
    if (['checked', 'queued'].includes(st)) {
      return {
        title: 'Privacy & safety checks complete — Waiting for specialist',
        desc: scanCase.urgent
          ? 'Your scan is in our 1-hour priority queue.'
          : 'Your scan is queued for our radiologist panel (target within 24 hours).',
      };
    }
    return {
      title: 'Scan received — Running quick privacy & safety checks',
      desc: 'We are verifying your files and preparing an anonymous copy for the specialist. This page updates automatically.',
    };
  };

  const summary = getStatusSummary();

  return (
    <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc] text-slate-900 font-sans">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047ab] hover:underline mb-2"
            >
              <ArrowLeft size={14} /> All My Scans
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#07112e]">Track Your Scan Review</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#c2d6ec] text-xs font-mono font-bold text-slate-700">
                {scanCase.caseNo}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchCaseDetails(false)}
              className="p-2.5 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab]"
              title="Refresh status"
            >
              <RefreshCw size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowComplaint((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-800 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-50"
            >
              <MessageSquareWarning size={14} /> Need Help / Complaint
            </button>
            <Link
              to="/scan"
              className="px-4 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold"
            >
              + New Scan
            </Link>
          </div>
        </div>

        {/* Red-Flag / Urgent Emergency Banner */}
        {(scanCase.urgent || scanCase.redFlagTriage?.triggered) && !isRejected && (
          <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3">
              <PhoneCall size={22} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-rose-900 text-sm uppercase">
                  Urgent 1-Hour Priority · Call 108 in Emergency
                </h4>
                <p className="text-xs text-rose-800 mt-1">
                  {scanCase.redFlagTriage?.matchedKeywords?.length > 0
                    ? 'Urgent symptoms were noted, so your scan is prioritized for 1-hour review and linked family members were alerted. Please seek emergency care if symptoms worsen.'
                    : 'Your scan is in the 1-hour urgent review queue.'}
                </p>
              </div>
            </div>
            <a
              href="tel:108"
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase shrink-0 text-center"
            >
              Call 108
            </a>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={16} /> <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={16} /> <span>{successMsg}</span>
          </div>
        )}

        {/* Clean 4-Step Patient Progress Bar */}
        {!isRejected && (
          <div className="bg-white border border-[#c2d6ec] rounded-3xl p-6 mb-6 shadow-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 relative">
              {PATIENT_STEPS.map((stage, idx) => {
                const done = idx < activeStepIdx || isReady;
                const curr = idx === activeStepIdx && !isReady;
                return (
                  <div key={stage.id} className="flex flex-col items-center text-center">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold mb-2 transition-all ${
                        done
                          ? 'bg-emerald-600 text-white'
                          : curr
                          ? 'bg-[#0047ab] text-white ring-4 ring-[#0047ab]/20'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {done ? <CheckCircle2 size={18} /> : idx + 1}
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        curr ? 'text-[#0047ab]' : done ? 'text-[#07112e]' : 'text-slate-400'
                      }`}
                    >
                      {stage.label}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">{stage.sub}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Primary Action / Status Card */}
        {isReady ? (
          <div className="bg-white border-2 border-emerald-500 rounded-3xl p-6 sm:p-7 mb-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <UserCheck size={26} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-emerald-700">Signed &amp; Saved to Oeja Vault</span>
                <h2 className="text-2xl font-serif font-bold text-[#07112e]">{summary.title}</h2>
                <p className="text-xs text-slate-600 mt-1">{summary.desc}</p>
              </div>
            </div>
            <Link
              to={`/scan/${scanCase._id}/report`}
              className="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase flex items-center justify-center gap-2 shrink-0 shadow-sm"
            >
              <FileText size={16} /> View Signed Report <ArrowRight size={16} />
            </Link>
          </div>
        ) : st === 'mismatch_paused' ? (
          <div className="bg-white border-2 border-amber-500 rounded-3xl p-6 mb-6 shadow-lg">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle size={26} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xl font-serif font-bold text-[#07112e]">Please Confirm the Name on This Scan</h2>
                <p className="text-xs text-slate-600 mt-1">
                  To protect your safety, we paused before sending this scan to a doctor because of a small mismatch:
                </p>
                <ul className="list-disc pl-5 text-xs text-amber-900 font-semibold mt-2 space-y-1">
                  {(scanCase.identityCheck?.mismatchReasons || []).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleIdentityAction('confirm')}
                className="px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold"
              >
                Yes, This Is the Right Patient — Continue
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleIdentityAction('cancel')}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Wrong Scan — Cancel &amp; Auto-Refund
              </button>
            </div>
          </div>
        ) : isRejected ? (
          <div className="bg-white border-2 border-rose-400 rounded-3xl p-6 mb-6 shadow-sm">
            <h2 className="text-xl font-serif font-bold text-rose-900 mb-1">{summary.title}</h2>
            <p className="text-xs text-slate-700 mb-3">{summary.desc}</p>
            {scanCase.refunded && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-semibold">
                Your full payment hold of ₹{scanCase.paymentHold?.amountInr || scanCase.quote?.price || 0} has been automatically refunded.
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-[#c2d6ec] rounded-3xl p-6 mb-6 shadow-sm flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[#e8f2ff] text-[#0047ab] flex items-center justify-center shrink-0">
              <Clock size={22} />
            </div>
            <div>
              <h2 className="text-lg font-serif font-bold text-[#07112e]">{summary.title}</h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{summary.desc}</p>
              <p className="text-[11px] text-slate-400 mt-2">
                {scanCase.urgent ? '1-hour Urgent Queue' : '24-hour Standard Review'} · Auto-refreshing every 5 seconds
              </p>
            </div>
          </div>
        )}

        {/* Complaint / Support Form Drawer */}
        {showComplaint && (
          <div className="bg-white border border-amber-300 rounded-3xl p-6 mb-6 shadow-md">
            <h3 className="text-base font-serif font-bold text-[#07112e] mb-1">
              Need Help or Have a Privacy Concern?
            </h3>
            <p className="text-[11px] text-slate-500 mb-4">
              Your ticket goes directly to our Care Operations &amp; Grievance Officer (grievance@oejaswasthsetu.com).
            </p>
            <form onSubmit={handleSubmitComplaint} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={complaintForm.category}
                  onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value })}
                  className="p-2.5 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="turnaround_delay">Report Taking Longer Than Expected</option>
                  <option value="report_quality">Question About My Report</option>
                  <option value="billing_refund">Payment or Refund Help</option>
                  <option value="privacy_consent">Privacy or Consent Concern</option>
                  <option value="data_leak_suspected">Urgent Data Security Concern (6h Priority)</option>
                  <option value="other">Other</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Short summary of your issue"
                  value={complaintForm.subject}
                  onChange={(e) => setComplaintForm({ ...complaintForm, subject: e.target.value })}
                  className="p-2.5 border border-slate-200 rounded-xl"
                />
              </div>
              <textarea
                rows={3}
                required
                placeholder="Tell us how we can help..."
                value={complaintForm.description}
                onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })}
                className="w-full p-2.5 border border-slate-200 rounded-xl"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowComplaint(false)} className="px-4 py-2 text-slate-600 font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={actionLoading} className="px-5 py-2 rounded-xl bg-[#0047ab] text-white font-bold">
                  Submit Ticket
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Collapsible Privacy, Files & Consent Details (Keeps main screen calm) */}
        <div className="bg-white border border-[#c2d6ec] rounded-3xl overflow-hidden shadow-sm">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#f8fbff]"
          >
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-[#0d9488]" />
              <div>
                <div className="text-sm font-bold text-[#07112e]">Uploaded Files &amp; Privacy Details</div>
                <div className="text-[11px] text-slate-500">
                  {items.length} file(s) · Encrypted in India · Blind specialist review enabled
                </div>
              </div>
            </div>
            {showDetails ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
          </button>

          {showDetails && (
            <div className="px-6 pb-6 pt-2 border-t border-slate-100 space-y-5 text-xs">
              {/* Plain-Language Privacy Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#f8fafd] border border-slate-200">
                  <div className="font-bold text-[#07112e] mb-1">Stored Privately in India</div>
                  <p className="text-slate-600">
                    Your original files stay encrypted in India. Paid Vault: <strong>{scanCase.paidVaultConsented ? 'Active' : 'Not added'}</strong>.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#f8fafd] border border-slate-200">
                  <div className="font-bold text-[#07112e] mb-1">Anonymous Doctor Review</div>
                  <p className="text-slate-600">
                    Personal details removed before specialist review ({scanCase.copies?.leakCheckPassed ? 'Verified clean' : 'In progress'}). Temporary review copy auto-deletes after 90 days.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#f8fafd] border border-slate-200">
                  <div className="font-bold text-[#07112e] mb-1">Research Sharing</div>
                  <p className="text-slate-600">
                    {scanCase.researchConsented && scanCase.copies?.researchReady
                      ? 'Opted in (fully anonymized).'
                      : 'Not shared for research.'}
                  </p>
                  <Link
                    to="/scan/consents"
                    className="inline-flex items-center gap-1 text-[#0047ab] font-bold hover:underline mt-1"
                  >
                    <Settings size={11} /> Manage Privacy &amp; Consents
                  </Link>
                </div>
              </div>

              {/* Files & Consents */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-bold text-[#07112e] mb-2">Uploaded Files ({items.length})</h4>
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl px-3">
                    {items.map((it) => (
                      <div key={it._id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#07112e] block truncate">{it.originalFilename}</span>
                          <span className="text-[11px] text-slate-500">
                            {ROLE_LABELS[it.itemRole] || 'Scan File'} · {it.safety?.virusScanPassed !== false ? 'Safety Checked' : 'Flagged'}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {(it.sizeBytes / 1024).toFixed(0)} KB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-[#07112e] mb-2">Your Recorded Consents</h4>
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl px-3">
                    {consents.map((c) => (
                      <div key={c._id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#07112e] block">
                            {PURPOSE_LABELS[c.purpose] || c.purpose.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {c.textVersion} · {c.language?.toUpperCase()}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                            c.withdrawnAt
                              ? 'bg-rose-100 text-rose-700'
                              : c.granted
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {c.withdrawnAt ? 'Withdrawn' : c.granted ? 'Granted' : 'Declined'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
      </div>
    </div>
  );
};

export default ScanCaseHubPage;
