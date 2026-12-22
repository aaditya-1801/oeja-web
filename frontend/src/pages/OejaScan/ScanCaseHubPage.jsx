import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  ArrowRight,
  Loader2,
  RefreshCw,
  AlertTriangle,
  UserCheck,
  PhoneCall,
  Lock,
  Database,
  MessageSquareWarning,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const ELEVEN_STAGE_SUMMARY = [
  { id: 'start', label: '1. Case & Hold', statuses: ['started', 'created'] },
  { id: 'upload', label: '2. Upload (India)', statuses: ['uploaded', 'ops_download_pending'] },
  { id: 'consent', label: '3. DPDP Consent', statuses: ['consented'] },
  { id: 'safety', label: '4. Safety & ID', statuses: ['mismatch_paused', 'checked'] },
  { id: 'copies', label: '5-7. 3 Copies & Clean', statuses: ['queued'] },
  { id: 'read', label: '8-9. Blind Read & Compare', statuses: ['reading', 'in_review', 'signed', 'clinical_lead_review'] },
  { id: 'return', label: '10-11. Report & Vault', statuses: ['delivered'] },
];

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

  const liveRevision = useLiveRevision('scan');
  useEffect(() => {
    fetchCaseDetails(!liveRevision);
    timerRef.current = setInterval(() => fetchCaseDetails(false), 5000);
    return () => clearInterval(timerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, liveRevision]);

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
          ? 'Identity confirmed. Three-copy cleaning completed and queued for radiologist.'
          : 'Case cancelled and payment hold automatically refunded.'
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
      setSuccessMsg(`Complaint ticket ${res.data.complaint.ticketNo} logged with Oeja Ops & Grievance Officer.`);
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
      <div className="min-h-screen flex flex-col bg-[#eaf3fb]">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 size={32} className="animate-spin text-[#0047ab]" />
        </div>
        <Footer />
      </div>
    );
  }

  if (!scanCase) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb]">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-rose-200 rounded-2xl p-8 max-w-md text-center">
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
    );
  }

  const st = scanCase.status;
  const activeStepIdx = Math.max(
    0,
    ELEVEN_STAGE_SUMMARY.findIndex((s) => s.statuses.includes(st))
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs mb-1">
              <span className="font-bold uppercase text-[#0047ab]">OejaScan Case</span>
              <span className="font-mono text-slate-600">{scanCase.caseNo}</span>
              {scanCase.oejaCode && (
                <span className="px-2 py-0.5 rounded bg-[#0047ab]/10 text-[#0047ab] font-mono font-bold">
                  Code: {scanCase.oejaCode}
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                India ap-south-1
              </span>
            </div>
            <h1 className="text-3xl font-serif font-bold text-[#07112e]">Case Pipeline & Safety Status</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchCaseDetails(false)}
              className="p-2.5 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab]"
              title="Refresh"
            >
              <RefreshCw size={16} />
            </button>
            <button
              onClick={() => setShowComplaint(!showComplaint)}
              className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-amber-800 text-xs font-bold flex items-center gap-1.5"
            >
              <MessageSquareWarning size={14} /> Raise Complaint
            </button>
            <Link
              to="/scan"
              className="px-4 py-2 rounded-xl bg-[#0047ab] text-white text-xs font-bold"
            >
              + New Scan
            </Link>
          </div>
        </div>

        {/* Red-Flag / Urgent Emergency Banner */}
        {(scanCase.urgent || scanCase.redFlagTriage?.triggered) && (
          <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <PhoneCall size={22} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-rose-900 text-sm uppercase">
                  URGENT 1-HOUR PRIORITY QUEUE · CALL 108 FOR EMERGENCY SYMPTOMS
                </h4>
                <p className="text-xs text-rose-800 mt-1">
                  {scanCase.redFlagTriage?.matchedKeywords?.length > 0
                    ? `Red-flag terms detected (${scanCase.redFlagTriage.matchedKeywords.join(', ')}). Linked family members were alerted.`
                    : 'Case prioritized to the 1-hour radiologist worklist.'}
                </p>
              </div>
            </div>
            <a
              href="tel:108"
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold uppercase shrink-0"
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

        {/* 11-Step Progress Bar */}
        <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 mb-6 shadow-sm overflow-x-auto">
          <div className="min-w-[700px] flex items-center justify-between relative">
            <div className="absolute left-4 right-4 top-4 h-1 bg-slate-100 z-0" />
            <div
              className="absolute left-4 top-4 h-1 bg-[#0047ab] transition-all z-0"
              style={{ width: `${(activeStepIdx / (ELEVEN_STAGE_SUMMARY.length - 1)) * 94}%` }}
            />
            {ELEVEN_STAGE_SUMMARY.map((stage, idx) => {
              const done = idx < activeStepIdx || st === 'delivered';
              const curr = idx === activeStepIdx && st !== 'delivered';
              return (
                <div key={stage.id} className="relative z-10 flex flex-col items-center">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      done
                        ? 'bg-[#0047ab] text-white'
                        : curr
                        ? 'bg-white border-2 border-[#0047ab] text-[#0047ab] ring-4 ring-[#0047ab]/15'
                        : 'bg-white border border-slate-200 text-slate-400'
                    }`}
                  >
                    {done ? <CheckCircle2 size={15} /> : idx + 1}
                  </div>
                  <span className={`mt-1.5 text-[11px] font-semibold ${curr ? 'text-[#0047ab]' : 'text-slate-600'}`}>
                    {stage.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* STATE: IDENTITY MISMATCH PAUSED (Step 4) */}
        {st === 'mismatch_paused' && (
          <div className="bg-white border-2 border-amber-500 rounded-3xl p-6 mb-6 shadow-lg">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle size={28} className="text-amber-600 shrink-0" />
              <div>
                <h2 className="text-xl font-serif font-bold text-[#07112e]">
                  Paused: Scan Identity Does Not Match Profile
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Before cleaning personal details, our Step 4 identity check found a mismatch between the uploaded DICOM header and the patient profile:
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
                className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase"
              >
                Confirm This Is the Right Patient & Continue
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => handleIdentityAction('cancel')}
                className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold uppercase"
              >
                Wrong Scan — Cancel & Auto-Refund
              </button>
            </div>
          </div>
        )}

        {/* STATE: OPS CENTRE LINK DOWNLOAD PENDING */}
        {st === 'ops_download_pending' && (
          <div className="bg-white border border-blue-300 rounded-2xl p-6 mb-6 shadow-sm">
            <h2 className="text-lg font-serif font-bold text-[#07112e] mb-1">
              Centre Link Received — Ops DICOM Retrieval Queued
            </h2>
            <p className="text-xs text-slate-600">
              Diagnostic centre link ({scanCase.centreLink?.centreName || scanCase.centreLink?.url}) is a viewer-only page. Our Ops team has an active task ({opsTasks.length}) to retrieve the full DICOM into your encrypted Clinical bucket.
            </p>
          </div>
        )}

        {/* STATE: REJECTED / REFUNDED */}
        {['rejected', 'refunded'].includes(st) && (
          <div className="bg-white border-2 border-rose-400 rounded-2xl p-6 mb-6 shadow-sm">
            <h2 className="text-xl font-serif font-bold text-rose-900 mb-1">
              Scan Rejected {scanCase.refunded ? '· Payment Hold Auto-Refunded' : ''}
            </h2>
            <p className="text-xs text-slate-700 mb-3">{scanCase.rejectionReason || 'Safety or modality check failed.'}</p>
            {scanCase.refunded && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-semibold">
                Full payment hold of ₹{scanCase.paymentHold?.amountInr || scanCase.quote?.price || 0} has been automatically refunded.
              </div>
            )}
          </div>
        )}

        {/* STATE: CLINICAL LEAD REVIEW (Major Difference Step 9) */}
        {st === 'clinical_lead_review' && (
          <div className="bg-white border-2 border-amber-400 rounded-2xl p-6 mb-6 shadow-sm">
            <h2 className="text-xl font-serif font-bold text-[#07112e] mb-1">
              Clinical Lead Second-Check In Progress
            </h2>
            <p className="text-xs text-slate-600">
              Our partner radiologist completed a blind read and noted an important difference compared with your centre report. Our Clinical Lead is double-checking the report before releasing it with a direct &quot;Talk to a Doctor&quot; consultation option.
            </p>
          </div>
        )}

        {/* STATE: SIGNED / DELIVERED */}
        {['signed', 'delivered'].includes(st) && (
          <div className="bg-white border-2 border-emerald-500 rounded-3xl p-6 mb-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <UserCheck size={26} />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-emerald-700">OTP Signed & Delivered to Oeja Vault</span>
                <h2 className="text-2xl font-serif font-bold text-[#07112e]">Your Second-Opinion Report Is Ready</h2>
              </div>
            </div>
            <Link
              to={`/scan/${scanCase._id}/report`}
              className="px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase flex items-center gap-2"
            >
              <FileText size={16} /> View Signed Report <ArrowRight size={16} />
            </Link>
          </div>
        )}

        {/* Three-Copy & Retention Status Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 text-xs">
          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm">
            <div className="flex items-center gap-2 font-bold text-[#07112e] mb-1.5">
              <Database size={15} className="text-[#0047ab]" /> Copy 1 · Clinical (Originals)
            </div>
            <p className="text-slate-600">
              Status: <strong>{scanCase.copies?.clinicalReady ? 'Encrypted in ap-south-1' : 'Uploaded'}</strong>
            </p>
            <p className="text-slate-500 mt-1">
              Legal Record (~3 yrs Glacier Deep Archive) · Paid Vault: <strong>{scanCase.paidVaultConsented ? 'Active' : 'Not subscribed'}</strong>
            </p>
          </div>

          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm">
            <div className="flex items-center gap-2 font-bold text-[#07112e] mb-1.5">
              <Lock size={15} className="text-[#0d9488]" /> Copy 2 · Radiologist (Blind)
            </div>
            <p className="text-slate-600">
              Oeja Code: <strong className="font-mono">{scanCase.oejaCode || 'Pending'}</strong> · Leak Check:{' '}
              <strong>{scanCase.copies?.leakCheckPassed ? 'Passed (0 PII)' : 'Pending'}</strong>
            </p>
            <p className="text-slate-500 mt-1">
              Auto-deleted 90 days after sign-off
              {scanCase.copies?.radiologistCopyDeleteAt
                ? ` (${new Date(scanCase.copies.radiologistCopyDeleteAt).toLocaleDateString()})`
                : ''}
              .
            </p>
          </div>

          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm">
            <div className="flex items-center gap-2 font-bold text-[#07112e] mb-1.5">
              <ShieldCheck size={15} className="text-indigo-600" /> Copy 3 · Research (Optional)
            </div>
            <p className="text-slate-600">
              {scanCase.researchConsented && scanCase.copies?.researchReady ? (
                <>
                  Created (<span className="font-mono font-bold">{scanCase.researchCode}</span> · dates shifted, private tags removed)
                </>
              ) : (
                'Not created (research consent not granted or withdrawn).'
              )}
            </p>
            <Link to="/scan/consents" className="text-[#0047ab] font-bold underline mt-1 inline-block">
              Manage / Withdraw in Settings
            </Link>
          </div>
        </div>

        {/* Complaint Form Drawer */}
        {showComplaint && (
          <div className="bg-white border border-amber-300 rounded-2xl p-6 mb-6 shadow-md">
            <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">
              Submit Complaint to Oeja Ops & Grievance Officer
            </h3>
            <form onSubmit={handleSubmitComplaint} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={complaintForm.category}
                  onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value })}
                  className="p-2.5 border rounded-xl bg-white"
                >
                  <option value="turnaround_delay">Turnaround Delay</option>
                  <option value="report_quality">Report Quality / Clarification</option>
                  <option value="billing_refund">Billing / Refund</option>
                  <option value="privacy_consent">Privacy / Consent Concern</option>
                  <option value="data_leak_suspected">Suspected Data Leak (CERT-In 6h Priority)</option>
                  <option value="other">Other</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Short subject"
                  value={complaintForm.subject}
                  onChange={(e) => setComplaintForm({ ...complaintForm, subject: e.target.value })}
                  className="p-2.5 border rounded-xl"
                />
              </div>
              <textarea
                rows={3}
                required
                placeholder="Describe your concern..."
                value={complaintForm.description}
                onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })}
                className="w-full p-2.5 border rounded-xl"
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

        {/* Uploaded Items & Consents Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
            <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">Uploaded Clinical Package ({items.length})</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {items.map((it) => (
                <div key={it._id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#07112e] block">{it.originalFilename}</span>
                    <span className="text-slate-500">
                      Role: {it.itemRole || 'scan_dicom'} · {it.facts?.modality || it.detectedType} ·{' '}
                      {it.safety?.virusScanPassed !== false ? 'Virus Clean' : 'Infected'}
                    </span>
                  </div>
                  <span className="font-mono text-slate-500">{(it.sizeBytes / 1024).toFixed(1)} KB</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
            <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">Recorded DPDP Consents</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {consents.map((c) => (
                <div key={c._id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-[#07112e] uppercase">{c.purpose.replace(/_/g, ' ')}</span>
                    <span className="block text-[11px] text-slate-500">
                      Version {c.textVersion} · {c.language?.toUpperCase()} · Hash {c.textHash?.slice(0, 10) || 'recorded'}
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
      </main>

      <Footer />
    </div>
  );
};

export default ScanCaseHubPage;
