import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Clock,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  CreditCard,
  Layers,
  ArrowRight,
  Loader2,
  RefreshCw,
  AlertTriangle,
  FolderArchive,
  UserCheck,
  Activity,
  HeartPulse,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const STEPPER_STAGES = [
  { id: 'checking', label: '1. Ingest & Detect', matches: ['created', 'uploading', 'uploaded', 'detected'] },
  { id: 'routing', label: '2. Rule Engine', matches: ['detected'] },
  { id: 'quote', label: '3. Quote Ready', matches: ['quoted'] },
  { id: 'paid', label: '4. De-identification', matches: ['paid', 'preparing', 'ready'] },
  { id: 'ai', label: '5. AI Processing', matches: ['ai_running', 'ai_done'] },
  { id: 'review', label: '6. Specialist Review', matches: ['in_review'] },
  { id: 'done', label: '7. Report Signed', matches: ['signed', 'delivered'] },
];

const ScanCaseHubPage = () => {
  const { id } = useParams();

  const [scanCase, setScanCase] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
  const [vaultSaved, setVaultSaved] = useState(false);
  const [error, setError] = useState('');
  const [pollInterval, setPollInterval] = useState(3000);

  const timerRef = useRef(null);

  const fetchCaseDetails = async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true);
      const res = await oejaScanService.getCaseById(id);
      setScanCase(res.data.case);
      setItems(res.data.items || []);

      // If in final states, slow down or stop polling
      const terminalStates = ['delivered', 'signed', 'unroutable', 'prep_failed', 'rejected'];
      if (terminalStates.includes(res.data.case?.status)) {
        setPollInterval(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load case');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCaseDetails(true);
  }, [id]);

  // Polling mechanism for live pipeline progress
  useEffect(() => {
    if (!pollInterval) return;
    timerRef.current = setInterval(() => {
      fetchCaseDetails(false);
    }, pollInterval);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [pollInterval, id]);

  const handleAcceptAndPay = async () => {
    setError('');
    try {
      setPaying(true);
      // 1. Accept quote and get order
      const quoteRes = await oejaScanService.acceptQuote(id);
      const order = quoteRes.data.order;

      // 2. Mock payment capture verification (Test Mode)
      await oejaScanService.verifyPayment(id, {
        paymentId: order.id,
        razorpayPaymentId: `pay_test_${Date.now()}`,
      });

      // 3. Immediately re-fetch to advance pipeline
      await fetchCaseDetails(false);
      setPollInterval(2500); // Poll actively for AI draft & specialist review
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Payment failed');
    } finally {
      setPaying(false);
    }
  };

  const handleSaveToVault = async () => {
    try {
      setSavingVault(true);
      await oejaScanService.saveToVault(id);
      setVaultSaved(true);
      await fetchCaseDetails(false);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save to vault');
    } finally {
      setSavingVault(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Loader2 size={36} className="animate-spin text-[#0047ab] mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-600">Loading Diagnostic Case Details...</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (!scanCase) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-rose-200 rounded-2xl p-8 max-w-md text-center">
            <AlertCircle size={40} className="text-rose-500 mx-auto mb-3" />
            <h2 className="text-xl font-serif font-bold text-[#07112e] mb-2">Case Not Found</h2>
            <p className="text-xs text-slate-500 mb-6">{error || 'The requested scan case could not be located.'}</p>
            <Link to="/scan" className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase">
              Return to Upload
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const primaryItem = items[0] || {};
  const currentStatus = scanCase.status;

  // Determine active step index
  const getActiveStepIndex = () => {
    switch (currentStatus) {
      case 'created':
      case 'uploading':
      case 'uploaded':
        return 0;
      case 'detected':
        return 1;
      case 'quoted':
        return 2;
      case 'paid':
      case 'preparing':
      case 'ready':
        return 3;
      case 'ai_running':
      case 'ai_done':
        return 4;
      case 'in_review':
        return 5;
      case 'signed':
      case 'delivered':
        return 6;
      default:
        return 1;
    }
  };

  const activeStepIdx = getActiveStepIndex();

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0047ab]">Diagnostic Case</span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 font-mono">{scanCase.caseNo}</span>
            </div>
            <h1 className="text-3xl font-serif font-bold text-[#07112e]">
              Case Status & Clinical Action Hub
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => fetchCaseDetails(false)}
              className="p-2.5 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab] transition-all shadow-sm"
              title="Refresh status"
            >
              <RefreshCw size={16} />
            </button>
            <Link
              to="/scan"
              className="px-4 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-[#0047ab] hover:bg-slate-50 transition-all shadow-sm"
            >
              + New Scan
            </Link>
          </div>
        </div>

        {/* Clinical Alert Banner (If flagged urgent by radiologist) */}
        {scanCase.urgent && (
          <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex items-start gap-3 shadow-md animate-pulse">
            <AlertTriangle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-rose-900 text-sm uppercase tracking-wide">
                URGENT CLINICAL ALERT IDENTIFIED BY SPECIALIST
              </h4>
              <p className="text-xs text-rose-800 leading-relaxed mt-1">
                The evaluating specialist radiologist has flagged this case for priority clinical attention. Please consult your primary treating physician promptly.
              </p>
            </div>
          </div>
        )}

        {/* State Machine Progress Stepper */}
        <div className="bg-white border border-[#c2d6ec] rounded-2xl p-6 mb-8 shadow-sm overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="flex items-center justify-between relative">
              <div className="absolute left-4 right-4 top-1/2 -translate-y-1/2 h-1 bg-slate-100 z-0" />
              <div
                className="absolute left-4 top-1/2 -translate-y-1/2 h-1 bg-[#0047ab] transition-all duration-500 z-0"
                style={{ width: `${(activeStepIdx / (STEPPER_STAGES.length - 1)) * 95}%` }}
              />

              {STEPPER_STAGES.map((stg, idx) => {
                const isComplete = idx < activeStepIdx;
                const isCurrent = idx === activeStepIdx;
                return (
                  <div key={stg.id} className="relative z-10 flex flex-col items-center">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                        isComplete
                          ? 'bg-[#0047ab] text-white shadow-sm'
                          : isCurrent
                          ? 'bg-white border-2 border-[#0047ab] text-[#0047ab] shadow-md ring-4 ring-[#0047ab]/10'
                          : 'bg-white border border-slate-200 text-slate-400'
                      }`}
                    >
                      {isComplete ? <CheckCircle2 size={16} /> : idx + 1}
                    </div>
                    <span
                      className={`mt-2 text-[11px] font-semibold whitespace-nowrap ${
                        isCurrent ? 'text-[#0047ab] font-bold' : isComplete ? 'text-slate-700' : 'text-slate-400'
                      }`}
                    >
                      {stg.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* MAIN DYNAMIC STATE CARDS */}

        {/* STATE A: QUOTE READY (status: 'quoted') */}
        {currentStatus === 'quoted' && scanCase.quote && (
          <div className="bg-white border-2 border-[#0047ab] rounded-3xl p-8 mb-8 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 px-6 py-1.5 bg-[#0047ab] text-white text-xs font-bold uppercase tracking-wider rounded-bl-2xl">
              Server Quote Ready · BR-04
            </div>

            <div className="max-w-2xl">
              <span className="text-xs font-bold text-[#0d9488] uppercase tracking-wider flex items-center gap-1.5 mb-2">
                <CheckCircle2 size={16} /> Automated Content Detection & Routing Complete
              </span>

              <h2 className="text-3xl font-serif font-bold text-[#07112e] mb-3">
                {scanCase.quote.serviceName || 'Oeja Diagnostic Consultation'}
              </h2>

              <p className="text-slate-600 text-sm leading-relaxed mb-6">
                Our backend analyzed your file headers and matched the clinical manifest for{' '}
                <strong className="text-[#07112e]">{primaryItem.facts?.modality || 'Diagnostic'} ({primaryItem.facts?.bodyPart || 'Scan'})</strong>. No AI computation runs until payment is captured and patient data is completely de-identified.
              </p>

              {/* Detected Facts Chips */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 p-4 bg-[#f8fafd] border border-[#c2d6ec] rounded-2xl text-xs">
                <div>
                  <span className="text-slate-400 block font-medium">Modality</span>
                  <span className="font-bold text-[#07112e] text-sm">{primaryItem.facts?.modality || 'Standard'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">Body Part</span>
                  <span className="font-bold text-[#07112e] text-sm">{primaryItem.facts?.bodyPart || 'Unspecified'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">Turnaround SLA</span>
                  <span className="font-bold text-[#0d9488] text-sm">{scanCase.quote.slaMinutes / 60} Hours</span>
                </div>
                <div>
                  <span className="text-slate-400 block font-medium">Files Ingested</span>
                  <span className="font-bold text-[#07112e] text-sm">{items.length} file(s)</span>
                </div>
              </div>

              {/* Pricing & CTA */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-[#eaf3fb] border border-[#c2d6ec] rounded-2xl">
                <div>
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                    Fixed Healthcare Platform Fee
                  </span>
                  <div className="text-3xl font-bold font-serif text-[#0047ab]">
                    ₹{scanCase.quote.price}{' '}
                    <span className="text-xs font-sans font-normal text-slate-500">incl. specialist sign-off & report</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAcceptAndPay}
                  disabled={paying}
                  className="px-6 py-4 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-sm tracking-wide uppercase shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {paying ? (
                    <>
                      <Loader2 size={18} className="animate-spin" /> Processing Payment...
                    </>
                  ) : (
                    <>
                      <CreditCard size={18} /> Pay & Start Processing (Test Mode)
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STATE B: UNROUTABLE (status: 'unroutable' — BR-05) */}
        {currentStatus === 'unroutable' && (
          <div className="bg-white border border-slate-300 rounded-3xl p-8 mb-8 shadow-md">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mb-4">
              <FolderArchive size={28} />
            </div>

            <span className="inline-block px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold uppercase tracking-wider mb-2">
              Rule Engine Notice · Zero Fee (BR-05)
            </span>

            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">
              No Certified AI Partner Currently Accepts This Scan Type
            </h2>

            <p className="text-slate-600 text-sm leading-relaxed mb-6 max-w-2xl">
              We detected <strong className="text-[#07112e]">{primaryItem.detectedType?.toUpperCase()} ({primaryItem.facts?.modality || 'General'})</strong>. Our platform only routes data to clinically validated specialists. Since no active AI service supports this file type yet, <strong className="text-emerald-700">₹0 was charged</strong>.
            </p>

            <div className="p-4 bg-[#f8fafd] border border-slate-200 rounded-2xl mb-6 max-w-xl text-xs text-slate-600 space-y-1">
              <div><strong>Your files are safe:</strong> You can keep these scans organized securely inside your Personal Health Vault at no cost.</div>
              <div><strong>Ecosystem demand:</strong> This case has been logged anonymously to prioritize onboarding our next specialized AI partner.</div>
            </div>

            {vaultSaved || scanCase.savedToVault ? (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                <CheckCircle2 size={16} /> Saved to Your Personal Health Vault (Records)
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSaveToVault}
                disabled={savingVault}
                className="px-6 py-3.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {savingVault ? <Loader2 size={16} className="animate-spin" /> : <FolderArchive size={16} />}
                Keep in Health Vault for Free
              </button>
            )}
          </div>
        )}

        {/* STATE C: NEEDS MORE DATA (status: 'needs_more') */}
        {currentStatus === 'needs_more' && (
          <div className="bg-white border-2 border-amber-400 rounded-3xl p-8 mb-8 shadow-md">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
              <Layers size={28} />
            </div>

            <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold uppercase tracking-wider mb-2">
              Additional Series Required Before Quote
            </span>

            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">
              Missing Essential Diagnostic Series
            </h2>

            <p className="text-slate-600 text-sm leading-relaxed mb-4 max-w-2xl">
              {scanCase.needsMoreDetails?.message || 'The matched AI service requires additional MRI series to formulate a clinical opinion.'}
            </p>

            {scanCase.needsMoreDetails?.neededSeries && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl mb-6 max-w-md">
                <span className="text-xs font-bold text-amber-900 block mb-1">Required Series Missing:</span>
                <div className="flex flex-wrap gap-2">
                  {scanCase.needsMoreDetails.neededSeries.map((s, idx) => (
                    <span key={idx} className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-slate-500 mb-4">
              You have not been charged. Please re-upload your scan package including the missing series.
            </p>

            <Link
              to="/scan"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider"
            >
              Upload Additional Files <ArrowRight size={16} />
            </Link>
          </div>
        )}

        {/* STATE D: PREPARATION / QC FAILED (status: 'prep_failed') */}
        {currentStatus === 'prep_failed' && (
          <div className="bg-white border border-rose-300 rounded-3xl p-8 mb-8 shadow-md">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <AlertCircle size={28} />
            </div>

            <span className="inline-block px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-bold uppercase tracking-wider mb-2">
              Quality Assurance Notice · 100% Refunded (BR-02)
            </span>

            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">
              Scan Preparation & Quality Check Unsuccessful
            </h2>

            <p className="text-slate-600 text-sm leading-relaxed mb-4 max-w-2xl">
              During clinical de-identification and quality assurance, the scan failed diagnostic criteria: <strong className="text-rose-800">{scanCase.prepFailureReason || 'Pixel resolution or tag integrity below diagnostic threshold'}</strong>.
            </p>

            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl max-w-md text-xs text-emerald-900 font-semibold mb-6">
              ✓ Full refund of ₹{scanCase.quote?.price || 299} has been processed automatically to your payment source. Ledger reversal transaction logged.
            </div>

            <Link to="/scan" className="px-5 py-3 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase">
              Upload High-Quality Scan
            </Link>
          </div>
        )}

        {/* STATE E: PROCESSING PIPELINE (preparing, ready, ai_running, in_review) */}
        {['paid', 'preparing', 'ready', 'ai_running', 'in_review'].includes(currentStatus) && (
          <div className="bg-white border border-[#c2d6ec] rounded-3xl p-8 mb-8 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#0047ab]/10 text-[#0047ab] flex items-center justify-center">
                  <Activity size={24} className="animate-spin" />
                </div>
                <div>
                  <h3 className="text-xl font-serif font-bold text-[#07112e]">
                    {currentStatus === 'in_review'
                      ? 'Case Under Specialist Radiologist Review'
                      : 'AI Analysis & Preparation Running'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {currentStatus === 'in_review'
                      ? 'AI draft has completed. An assigned specialist radiologist is examining your de-identified scans.'
                      : 'Running de-identification, series segmentation, and multi-scale deep learning models.'}
                  </p>
                </div>
              </div>

              <div className="text-right">
                <span className="text-[11px] text-slate-400 block uppercase tracking-wider font-semibold">Estimated SLA</span>
                <span className="text-base font-bold text-[#0d9488]">
                  {scanCase.dueAt ? `Target: ${new Date(scanCase.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Within 12 Hours'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 bg-[#f8fafd] border border-slate-100 rounded-xl">
                <span className="text-slate-400 block mb-1">De-identification</span>
                <span className="font-bold text-emerald-700 flex items-center gap-1">
                  <ShieldCheck size={14} /> Completed (Zero PII)
                </span>
              </div>
              <div className="p-4 bg-[#f8fafd] border border-slate-100 rounded-xl">
                <span className="text-slate-400 block mb-1">AI Draft Findings</span>
                <span className="font-bold text-[#0047ab]">
                  {['ai_running', 'paid', 'preparing'].includes(currentStatus) ? 'Running compute...' : 'Draft findings generated'}
                </span>
              </div>
              <div className="p-4 bg-[#f8fafd] border border-slate-100 rounded-xl">
                <span className="text-slate-400 block mb-1">Clinical Review</span>
                <span className="font-bold text-[#07112e]">
                  {currentStatus === 'in_review' ? 'In reading queue with Radiologist' : 'Queued'}
                </span>
              </div>
            </div>

            <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-center gap-2">
              <ShieldCheck size={16} className="text-blue-700 shrink-0" />
              <span>
                <strong>Human Sign-Off Rule (BR-03):</strong> To protect patient safety, raw AI inferences are never released directly to patients. The page will automatically update once the specialist approves and signs the report.
              </span>
            </div>
          </div>
        )}

        {/* STATE F: SIGNED / DELIVERED */}
        {['signed', 'delivered'].includes(currentStatus) && (
          <div className="bg-white border-2 border-emerald-500 rounded-3xl p-8 mb-8 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <UserCheck size={32} />
                </div>
                <div>
                  <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold uppercase tracking-wider mb-1">
                    Specialist Verified & Signed
                  </span>
                  <h2 className="text-2xl font-serif font-bold text-[#07112e]">
                    Your Official Radiology Report Is Ready
                  </h2>
                  <p className="text-xs text-slate-500">
                    Digitally signed by Consultant Radiologist. Stored securely in your Health Vault.
                  </p>
                </div>
              </div>

              <Link
                to={`/scan/${scanCase._id}/report`}
                className="px-6 py-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm tracking-wide uppercase transition-all shadow-md flex items-center justify-center gap-2"
              >
                <FileText size={18} /> View Signed Report <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        )}

        {/* Ingested Scan Items Table */}
        <div className="bg-white border border-[#c2d6ec] rounded-2xl p-6 shadow-sm">
          <h3 className="text-lg font-serif font-bold text-[#07112e] mb-4">Ingested Diagnostic Items</h3>
          <div className="divide-y divide-slate-100">
            {items.map((it) => (
              <div key={it._id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-[#07112e] block">{it.originalFilename}</span>
                  <span className="text-slate-400">
                    Type: <span className="font-medium text-slate-600">{it.detectedType}</span> · Modality:{' '}
                    <span className="font-medium text-slate-600">{it.facts?.modality || 'N/A'}</span> · Body Part:{' '}
                    <span className="font-medium text-slate-600">{it.facts?.bodyPart || 'N/A'}</span>
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 font-mono block">{(it.sizeBytes / 1024).toFixed(1)} KB</span>
                  <span className="text-emerald-700 font-semibold text-[11px]">
                    {it.deidentified?.isDeidentified ? 'De-identified' : 'Quarantined'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ScanCaseHubPage;
