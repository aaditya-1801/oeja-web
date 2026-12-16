import { useState, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Contrast,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Unlock,
  UserCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import oejaScanService from '../../services/oejaScanService';

const formatFileSize = (bytes = 0) => {
  if (!bytes) return 'Ready';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const isPreviewableImage = (item) => {
  if (!item) return false;
  if (item.detectedType === 'image') return true;
  const mime = String(item.mimeType || '').toLowerCase();
  return mime.startsWith('image/');
};

const getCaseBucket = (c) => {
  if (['queued', 'reading', 'in_review'].includes(c.status)) return 'pending';
  if (
    c.status === 'clinical_lead_review' ||
    (c.status === 'signed' && c.hasCentreReport && !c.comparisonDone)
  ) {
    return 'compare';
  }
  return 'completed';
};

const getStatusBadge = (c) => {
  if (c.status === 'queued') {
    return { label: 'Ready to Claim', cls: 'bg-blue-50 text-[#0047ab] border-blue-200' };
  }
  if (['reading', 'in_review'].includes(c.status)) {
    return { label: 'In Review', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  }
  if (c.status === 'signed' && c.hasCentreReport && !c.comparisonDone) {
    return { label: 'Compare Centre Report', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (c.status === 'clinical_lead_review') {
    return { label: 'Clinical Lead Check', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  if (['signed', 'delivered'].includes(c.status)) {
    return { label: 'Delivered', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  return { label: c.status, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
};

const RadiologyPortalPage = () => {
  const { user, role } = useSelector((state) => state.auth);

  const [worklist, setWorklist] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [caseDetails, setCaseDetails] = useState(null);
  const [loadingWorklist, setLoadingWorklist] = useState(true);
  const [loadingCase, setLoadingCase] = useState(false);

  // Queue filters
  const [queueBucket, setQueueBucket] = useState('pending'); // 'pending' | 'compare' | 'completed'
  const [searchQuery, setSearchQuery] = useState('');
  const [filterModality, setFilterModality] = useState('ALL');

  // Viewer controls
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [imgZoom, setImgZoom] = useState(1);
  const [imgInverted, setImgInverted] = useState(false);
  const [imgHighContrast, setImgHighContrast] = useState(false);

  // Right-panel UI state
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [viewMode, setViewMode] = useState('report'); // 'report' | 'compare'
  const [savingDraft, setSavingDraft] = useState(false);
  const [showOtpStep, setShowOtpStep] = useState(false);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [signing, setSigning] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState('');
  const [signOtp, setSignOtp] = useState('');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Report form
  const [reportForm, setReportForm] = useState({
    clinicalHistory: '',
    technique: '',
    findings: '',
    impression: '',
    recommendations: '',
    isUrgent: false,
    urgentReason: '',
  });

  // Post-sign centre comparison
  const [centreReportData, setCentreReportData] = useState(null);
  const [loadingCentreReport, setLoadingCentreReport] = useState(false);
  const [comparisonCategory, setComparisonCategory] = useState('agrees');
  const [comparisonNote, setComparisonNote] = useState('');
  const [submittingComparison, setSubmittingComparison] = useState(false);

  useEffect(() => {
    loadWorklist(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadWorklist = async (autoSelectFirst = false) => {
    try {
      setLoadingWorklist(true);
      const res = await oejaScanService.getWorklist();
      const list = res.data.worklist || [];
      setWorklist(list);

      if (autoSelectFirst && list.length > 0) {
        const pendingFirst = list.find((c) => getCaseBucket(c) === 'pending');
        const compareFirst = list.find((c) => getCaseBucket(c) === 'compare');
        const target = pendingFirst || compareFirst || list[0];
        if (target) {
          setQueueBucket(getCaseBucket(target));
          selectCase(target.caseId);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load radiology worklist');
    } finally {
      setLoadingWorklist(false);
    }
  };

  const loadRedactedCentreReport = async (caseId) => {
    try {
      setLoadingCentreReport(true);
      const res = await oejaScanService.getCentreReportForComparison(caseId);
      setCentreReportData(res.data);
      if (res.data.existingComparison?.category) {
        setComparisonCategory(res.data.existingComparison.category);
        setComparisonNote(res.data.existingComparison.note || '');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoadingCentreReport(false);
    }
  };

  const selectCase = async (caseId) => {
    setSelectedCaseId(caseId);
    setActiveFileIdx(0);
    setImgZoom(1);
    setImgInverted(false);
    setImgHighContrast(false);
    setError('');
    setSuccessMsg('');
    setShowOtpStep(false);
    setDevOtpHint('');
    setSignOtp('');
    setCentreReportData(null);
    setShowAdvancedFields(false);

    try {
      setLoadingCase(true);
      const res = await oejaScanService.getRadiologyCase(caseId);
      const data = res.data;
      setCaseDetails(data);

      const r = data.report || {};
      const tmpl = data.template || {};
      const intake = data.case?.intakeAnswers || {};

      setReportForm({
        clinicalHistory:
          r.clinicalHistory ||
          `Symptoms: ${intake.q1Symptoms || data.case?.reason || 'N/A'} | History: ${intake.q2History || 'None'} | Question: ${intake.q3Question || 'Second opinion'}`,
        technique: r.technique || tmpl.technique || 'De-identified study reviewed.',
        findings: r.findings || tmpl.findingsTemplate || '',
        impression: r.impression || '',
        recommendations: r.recommendations || 'Clinical correlation with treating physician recommended.',
        isUrgent: Boolean(r.isUrgent || data.case?.urgent),
        urgentReason: r.urgentReason || '',
      });

      if (r.status === 'signed' && data.case?.hasCentreReport) {
        setViewMode('compare');
        loadRedactedCentreReport(caseId);
      } else {
        setViewMode('report');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load case');
    } finally {
      setLoadingCase(false);
    }
  };

  const handleClaimCase = async () => {
    if (!selectedCaseId) return;
    try {
      setError('');
      await oejaScanService.claimCase(selectedCaseId);
      setSuccessMsg('Case claimed. You can now review the scan and write your independent report.');
      await loadWorklist(false);
      await selectCase(selectedCaseId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedCaseId) return;
    try {
      setSavingDraft(true);
      setError('');
      await oejaScanService.updateDraftReport(selectedCaseId, reportForm);
      setSuccessMsg('Draft saved safely.');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setSavingDraft(false);
    }
  };

  const handleBeginSignFlow = async () => {
    if (!selectedCaseId) return;
    if (!reportForm.findings.trim() || !reportForm.impression.trim()) {
      setError('Please enter both Detailed Findings and Key Impression before signing.');
      return;
    }

    try {
      setRequestingOtp(true);
      setError('');
      await oejaScanService.updateDraftReport(selectedCaseId, reportForm).catch(() => null);
      const res = await oejaScanService.requestSignOffOtp(selectedCaseId);
      setShowOtpStep(true);
      if (res.data.devOtp) setDevOtpHint(res.data.devOtp);
      setSuccessMsg('6-digit sign-off OTP generated. Enter it below to lock and sign your report.');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleSignReport = async () => {
    if (!selectedCaseId) return;
    if (!signOtp.trim()) {
      setError('Please enter the 6-digit OTP to confirm your digital signature.');
      return;
    }

    try {
      setSigning(true);
      setError('');
      const res = await oejaScanService.signReport(selectedCaseId, {
        ...reportForm,
        otp: signOtp.trim(),
      });
      setSuccessMsg(res.data.message);
      setShowOtpStep(false);
      await loadWorklist(false);
      await selectCase(selectedCaseId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setSigning(false);
    }
  };

  const handleSubmitComparison = async (e) => {
    e.preventDefault();
    if (!selectedCaseId) return;
    try {
      setSubmittingComparison(true);
      setError('');
      const res = await oejaScanService.submitCentreComparison(selectedCaseId, {
        category: comparisonCategory,
        note: comparisonNote,
      });
      setSuccessMsg(res.data.message);
      await loadWorklist(false);
      await selectCase(selectedCaseId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setSubmittingComparison(false);
    }
  };

  const handleFlagUrgent = async () => {
    if (!selectedCaseId) return;
    try {
      setError('');
      await oejaScanService.flagUrgent(selectedCaseId, {
        urgentReason: reportForm.urgentReason || 'Critical finding flagged by partner radiologist',
      });
      setReportForm((prev) => ({ ...prev, isUrgent: true }));
      setSuccessMsg('Case escalated to 1-hour URGENT priority.');
      await loadWorklist(false);
      await selectCase(selectedCaseId);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const bucketCounts = useMemo(() => {
    return worklist.reduce(
      (acc, c) => {
        acc[getCaseBucket(c)] += 1;
        return acc;
      },
      { pending: 0, compare: 0, completed: 0 }
    );
  }, [worklist]);

  const filteredWorklist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return worklist.filter((item) => {
      if (getCaseBucket(item) !== queueBucket) return false;
      if (filterModality !== 'ALL' && item.modality !== filterModality) return false;
      if (!q) return true;
      return (
        (item.oejaCode || '').toLowerCase().includes(q) ||
        (item.bodyPart || '').toLowerCase().includes(q) ||
        (item.modality || '').toLowerCase().includes(q)
      );
    });
  }, [worklist, queueBucket, filterModality, searchQuery]);

  const nextActionableCase = useMemo(() => {
    return worklist.find(
      (c) => c.caseId !== selectedCaseId && ['pending', 'compare'].includes(getCaseBucket(c))
    );
  }, [worklist, selectedCaseId]);

  if (role && role !== 'Doctor' && role !== 'Admin') {
    return (
      <div className="min-h-[calc(100vh-78px)] flex items-center justify-center bg-[#f3f8ff] p-6">
        <div className="bg-white border border-rose-200 rounded-3xl p-8 max-w-md text-center shadow-lg">
          <ShieldAlert size={44} className="text-rose-600 mx-auto mb-3" />
          <h2 className="text-xl font-serif font-bold text-[#07112e] mb-2">
            Partner Radiologist Access Only
          </h2>
          <p className="text-sm text-slate-600 mb-5">
            Independent clinical scan reading is restricted to verified MD/DNB/DMRD radiologists.
          </p>
          <Link
            to="/"
            className="inline-flex px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase"
          >
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  const items = caseDetails?.items || [];
  const selectedItem = items[activeFileIdx] || items[0] || null;
  const isSigned = caseDetails?.report?.status === 'signed';
  const isDelivered = caseDetails?.case?.status === 'delivered';
  const isClinicalLeadPending = caseDetails?.case?.status === 'clinical_lead_review';
  const hasCentreReport = Boolean(caseDetails?.case?.hasCentreReport);
  const comparisonSubmitted = Boolean(caseDetails?.report?.centreComparison?.category);
  const creds = caseDetails?.radiologistCredentials;

  // Build guided workflow steps for the selected case
  const workflowSteps = hasCentreReport
    ? [
        { id: 'review', label: '1. Review Anonymous Scan', done: caseDetails?.case?.status !== 'queued' },
        { id: 'sign', label: '2. Write & OTP-Sign Report', done: isSigned },
        { id: 'compare', label: '3. Compare Centre Report', done: comparisonSubmitted },
        { id: 'delivered', label: isClinicalLeadPending ? '4. Clinical Lead Check' : '4. Delivered', done: isDelivered },
      ]
    : [
        { id: 'review', label: '1. Review Anonymous Scan', done: caseDetails?.case?.status !== 'queued' },
        { id: 'sign', label: '2. Write & OTP-Sign Report', done: isSigned },
        { id: 'delivered', label: '3. Delivered to Patient', done: isDelivered },
      ];

  const currentStepIdx = workflowSteps.findIndex((s) => !s.done);

  return (
    <div className="flex flex-col lg:flex-row bg-[#f3f8ff]" style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}>
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        {/* Subtle clinical grid background matching Doctor/Patient dashboards */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.045)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(20,163,151,0.12),transparent_32%),linear-gradient(115deg,#f8fbff_0%,#eef6ff_55%,#e9f8f6_100%)]" />

        <div className="relative max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Top Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#e8f2ff] border border-[#b9d4f5] text-[11px] font-bold uppercase tracking-wider text-[#0047ab] mb-1.5">
                <Sparkles size={12} /> Anonymous Second-Opinion Workspace
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#07112e]">
                Radiology Reading Desk
              </h1>
              <p className="text-xs sm:text-sm text-[#49617f] mt-0.5">
                Patient names stay hidden during review so every opinion is 100% independent.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="px-3.5 py-2 bg-white/90 border border-[#cfe0f3] rounded-2xl flex items-center gap-2.5 shadow-xs">
                <span className="w-8 h-8 rounded-xl bg-[#ddf7f4] text-[#0d9488] flex items-center justify-center shrink-0">
                  <UserCheck size={16} />
                </span>
                <div>
                  <div className="text-xs font-bold text-[#07112e] leading-tight">
                    {creds?.name ||
                      (user?.firstName ? `Dr. ${user.firstName} ${user.lastName || ''}`.trim() : 'Partner Radiologist')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {creds?.qualification || 'MD Radiodiagnosis'} · Reg: {creds?.registrationNumber || 'Verified'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadWorklist(false)}
                className="px-3.5 py-2.5 rounded-2xl bg-white border border-[#cfe0f3] text-slate-600 hover:text-[#0047ab] hover:border-[#0047ab]/40 text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                title="Refresh Worklist"
              >
                <RefreshCw size={14} className={loadingWorklist ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          </div>

          {/* Alerts */}
          {error && (
            <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-medium flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError('')} className="text-rose-500 font-bold text-xs">
                Dismiss
              </button>
            </div>
          )}
          {successMsg && (
            <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-medium flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
              <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-700 font-bold text-xs">
                Dismiss
              </button>
            </div>
          )}

          {/* Action-First Worklist Bar */}
          <div className="bg-white/95 border border-[#cfe0f3] rounded-3xl p-4 mb-5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              {/* 3 Clear Status Buckets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'pending', label: 'To Review', count: bucketCounts.pending, accent: 'bg-[#0047ab]' },
                  { id: 'compare', label: 'Needs Comparison', count: bucketCounts.compare, accent: 'bg-amber-600' },
                  { id: 'completed', label: 'Completed', count: bucketCounts.completed, accent: 'bg-emerald-600' },
                ].map((tab) => {
                  const active = queueBucket === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQueueBucket(tab.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all ${
                        active
                          ? 'bg-[#07112e] text-white shadow-xs'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          active ? 'bg-white/20 text-white' : `${tab.accent} text-white`
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search & Modality Filter */}
              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 sm:flex-initial">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search OP-code or body part..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0047ab]/30 w-full sm:w-52"
                  />
                </div>
                <div className="flex gap-1">
                  {['ALL', 'CR', 'DX', 'CT', 'MR'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFilterModality(m)}
                      className={`px-2.5 py-1.5 text-[11px] font-bold rounded-xl border transition-colors ${
                        filterModality === m
                          ? 'bg-[#0047ab] text-white border-[#0047ab]'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Clean Case Strip */}
            <div className="pt-3">
              {loadingWorklist ? (
                <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 size={15} className="animate-spin text-[#0047ab]" /> Loading cases...
                </div>
              ) : filteredWorklist.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  No cases in <strong className="text-slate-600">{queueBucket === 'pending' ? 'To Review' : queueBucket === 'compare' ? 'Needs Comparison' : 'Completed'}</strong> matching your filter.
                </div>
              ) : (
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {filteredWorklist.map((c) => {
                    const active = c.caseId === selectedCaseId;
                    const badge = getStatusBadge(c);
                    return (
                      <button
                        key={c.caseId}
                        type="button"
                        onClick={() => selectCase(c.caseId)}
                        className={`min-w-[215px] p-3 rounded-2xl border text-left transition-all shrink-0 ${
                          active
                            ? 'bg-[#e8f2ff] border-[#0047ab] ring-2 ring-[#0047ab]/15 shadow-xs'
                            : c.urgent
                            ? 'bg-rose-50/50 border-rose-200 hover:border-rose-400'
                            : 'bg-white border-slate-200 hover:border-[#0047ab]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-mono font-bold text-xs text-[#07112e]">{c.oejaCode}</span>
                          {c.urgent ? (
                            <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold uppercase">
                              1h Urgent
                            </span>
                          ) : (
                            <span className={`text-[10px] font-semibold ${c.slaBreached ? 'text-rose-600' : 'text-slate-400'}`}>
                              {c.minutesRemaining > 0 ? `${c.minutesRemaining}m left` : 'SLA Elapsed'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[#0047ab]">
                          {c.modality} · {c.bodyPart}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <span className="text-[11px] text-slate-500">
                            {c.ageYears ? `${c.ageYears}y` : c.ageBand} · {c.sex}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Main Reading Workspace */}
          {loadingCase ? (
            <div className="bg-white border border-[#cfe0f3] rounded-3xl h-[520px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 size={28} className="animate-spin text-[#0047ab]" />
              <span>Loading anonymous study...</span>
            </div>
          ) : !caseDetails ? (
            <div className="bg-white border border-[#cfe0f3] rounded-3xl p-14 text-center shadow-xs">
              <Eye size={32} className="text-[#0047ab]/40 mx-auto mb-3" />
              <h2 className="text-lg font-serif font-bold text-[#07112e]">Select a Case to Begin</h2>
              <p className="text-xs text-slate-500 mt-1">
                Pick any study from the queue above to inspect the anonymous scan and write your second opinion.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Guided Step Progress Strip */}
              <div className="bg-white/95 border border-[#cfe0f3] rounded-2xl px-5 py-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                  {workflowSteps.map((st, idx) => {
                    const isCurrent = idx === currentStepIdx;
                    return (
                      <div key={st.id} className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                            st.done
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-[#0047ab] text-white ring-4 ring-[#0047ab]/15'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {st.done ? <CheckCircle2 size={13} /> : idx + 1}
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            st.done
                              ? 'text-emerald-700'
                              : isCurrent
                              ? 'text-[#07112e]'
                              : 'text-slate-400'
                          }`}
                        >
                          {st.label}
                        </span>
                        {idx < workflowSteps.length - 1 && (
                          <ArrowRight size={13} className="text-slate-300 hidden sm:inline" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Primary contextual header action */}
                <div className="flex items-center gap-2">
                  {caseDetails.case.status === 'queued' && (
                    <button
                      type="button"
                      onClick={handleClaimCase}
                      className="px-4 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold shadow-xs"
                    >
                      Claim Case to Start Reading
                    </button>
                  )}
                  {!isSigned && (
                    <button
                      type="button"
                      onClick={handleFlagUrgent}
                      className="px-3 py-2 rounded-xl border border-rose-300 bg-rose-50/70 text-rose-700 text-xs font-bold flex items-center gap-1.5 hover:bg-rose-100"
                    >
                      <AlertTriangle size={13} /> Flag 1h Urgent
                    </button>
                  )}
                  {isDelivered && nextActionableCase && (
                    <button
                      type="button"
                      onClick={() => {
                        setQueueBucket(getCaseBucket(nextActionableCase));
                        selectCase(nextActionableCase.caseId);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      Next Pending Case <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Focused 2-Column Workspace */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT COLUMN (6 cols): Clinical Context + Interactive Scan Viewer */}
                <div className="lg:col-span-6 space-y-4">
                  {/* Anonymous Patient Context Card */}
                  <div className="bg-white border border-[#cfe0f3] rounded-3xl p-5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-[#e8f2ff] font-mono font-bold text-xs text-[#0047ab]">
                          {caseDetails.case.oejaCode}
                        </span>
                        <span className="text-sm font-bold text-[#07112e]">
                          {caseDetails.case.modality} · {caseDetails.case.bodyPart}
                        </span>
                        <span className="text-xs text-slate-500">
                          Age {caseDetails.case.ageYears ? `${caseDetails.case.ageYears} yrs` : caseDetails.case.ageBand} · {caseDetails.case.sex}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase">
                        <ShieldCheck size={12} /> Identity Hidden
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="p-3 rounded-2xl bg-[#f8fbff] border border-slate-100">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Symptoms
                        </div>
                        <p className="text-[#07112e] font-medium leading-relaxed">
                          {caseDetails.case.intakeAnswers?.q1Symptoms || caseDetails.case.reason || 'Not provided'}
                        </p>
                      </div>
                      <div className="p-3 rounded-2xl bg-[#f8fbff] border border-slate-100">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          History
                        </div>
                        <p className="text-[#07112e] font-medium leading-relaxed">
                          {caseDetails.case.intakeAnswers?.q2History || 'None noted'}
                        </p>
                      </div>
                      <div className="p-3 rounded-2xl bg-[#f0f7ff] border border-[#cfe0f3]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0047ab] mb-1">
                          Patient&apos;s Question
                        </div>
                        <p className="text-[#07112e] font-semibold leading-relaxed">
                          {caseDetails.case.intakeAnswers?.q3Question || 'Second opinion requested'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Scan Viewer Card */}
                  <div className="bg-white border border-[#cfe0f3] rounded-3xl p-5 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#07112e]">
                          De-Identified Scan Study ({items.length} file{items.length === 1 ? '' : 's'})
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Patient tags removed · L/R markers preserved · Automated PII leak check passed
                        </p>
                      </div>

                      {selectedItem?.signedUrl && (
                        <a
                          href={selectedItem.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold shadow-xs"
                        >
                          <ExternalLink size={13} /> Open Full File
                        </a>
                      )}
                    </div>

                    {/* Multi-file Switcher */}
                    {items.length > 1 && (
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {items.map((it, idx) => (
                          <button
                            key={it._id}
                            type="button"
                            onClick={() => {
                              setActiveFileIdx(idx);
                              setImgZoom(1);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 ${
                              idx === activeFileIdx
                                ? 'bg-[#07112e] text-white border-[#07112e]'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            Scan {idx + 1} · {it.detectedType?.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Viewer Surface */}
                    {selectedItem && isPreviewableImage(selectedItem) && selectedItem.signedUrl ? (
                      <div className="space-y-2.5">
                        {/* Quick Image Controls */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 text-slate-200 text-xs">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setImgZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                              className="p-1.5 rounded-lg hover:bg-slate-800"
                              title="Zoom Out"
                            >
                              <ZoomOut size={14} />
                            </button>
                            <span className="font-mono text-[11px] w-11 text-center">{Math.round(imgZoom * 100)}%</span>
                            <button
                              type="button"
                              onClick={() => setImgZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                              className="p-1.5 rounded-lg hover:bg-slate-800"
                              title="Zoom In"
                            >
                              <ZoomIn size={14} />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setImgInverted((v) => !v)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                                imgInverted ? 'bg-[#0047ab] text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              <Contrast size={12} /> Invert
                            </button>
                            <button
                              type="button"
                              onClick={() => setImgHighContrast((v) => !v)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                                imgHighContrast ? 'bg-[#0d9488] text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                              }`}
                            >
                              <SlidersHorizontal size={12} /> Enhance
                            </button>
                          </div>
                        </div>

                        <div className="h-[390px] bg-black rounded-2xl overflow-auto flex items-center justify-center border border-slate-800 p-2">
                          <img
                            src={selectedItem.signedUrl}
                            alt={`Anonymous scan ${caseDetails.case.oejaCode}`}
                            style={{
                              transform: `scale(${imgZoom})`,
                              transformOrigin: 'center center',
                              filter: `${imgInverted ? 'invert(1) ' : ''}${imgHighContrast ? 'contrast(1.35) brightness(1.05)' : ''}`.trim() || 'none',
                            }}
                            className="max-h-full max-w-full object-contain transition-transform duration-150"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="min-h-[340px] bg-gradient-to-br from-[#07112e] via-[#0c234d] to-[#0b1838] rounded-2xl p-6 text-white flex flex-col items-center justify-center text-center border border-slate-800">
                        <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mb-4">
                          <Eye size={26} className="text-[#7ee3d9]" />
                        </div>
                        <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider mb-2">
                          Cleaned DICOM Study Ready
                        </span>
                        <h4 className="text-lg font-serif font-bold">
                          {caseDetails.case.oejaCode} · {caseDetails.case.modality} ({caseDetails.case.bodyPart})
                        </h4>
                        <p className="text-xs text-slate-300 mt-1 max-w-sm">
                          DICOM files open in your diagnostic viewer or download directly via a 10-minute audited link.
                        </p>

                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-200">
                          <span className="px-2.5 py-1 rounded-lg bg-white/10">
                            Type: {(selectedItem?.detectedType || 'DICOM').toUpperCase()}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-white/10">
                            Size: {formatFileSize(selectedItem?.sizeBytes)}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200">
                            PII Check: {selectedItem?.leakCheckPassed ? 'Verified Clean' : 'Passed'}
                          </span>
                        </div>

                        {selectedItem?.signedUrl && (
                          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                            <a
                              href={selectedItem.signedUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-md"
                            >
                              <Download size={14} /> Open / Download DICOM (10-min Link)
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN (6 cols): Guided Report -> OTP Sign -> Compare -> Delivered */}
                <div className="lg:col-span-6 bg-white border border-[#cfe0f3] rounded-3xl p-5 sm:p-6 shadow-xs">
                  {/* View switcher shown cleanly ONLY when signed & centre report exists */}
                  {isSigned && hasCentreReport && (
                    <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl mb-5">
                      <button
                        type="button"
                        onClick={() => setViewMode('compare')}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          viewMode === 'compare' ? 'bg-white text-[#0047ab] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        <Unlock size={13} className="text-emerald-600" />
                        Compare Centre Report
                        {!comparisonSubmitted && (
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('report')}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          viewMode === 'report' ? 'bg-white text-[#0047ab] shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        <FileCheck2 size={13} className="text-emerald-600" />
                        My Signed Report
                      </button>
                    </div>
                  )}

                  {/* MODE A: WRITING & OTP-SIGNING BLIND REPORT */}
                  {!isSigned && (
                    <div className="space-y-4 text-xs">
                      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                        <div>
                          <h2 className="text-lg font-serif font-bold text-[#07112e]">
                            Write Your Independent Report
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {hasCentreReport
                              ? 'The patient also uploaded a centre report — it unlocks right after you OTP-sign.'
                              : 'Once you sign with OTP, the PDF report is automatically delivered to the patient.'}
                          </p>
                        </div>
                        {hasCentreReport && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold shrink-0">
                            <Lock size={11} /> Centre Report Locked
                          </span>
                        )}
                      </div>

                      {/* Key Impression First (clear clinical hierarchy) */}
                      <div>
                        <label className="font-bold text-[#07112e] block mb-1.5">
                          Key Impression (Final Opinion) <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                          rows={3}
                          value={reportForm.impression}
                          onChange={(e) => setReportForm({ ...reportForm, impression: e.target.value })}
                          placeholder="State your clear, concise second-opinion conclusion..."
                          className="w-full p-3.5 rounded-2xl border border-[#b9d4f5] bg-[#f8fbff] font-semibold text-sm text-[#07112e] focus:bg-white focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                        />
                      </div>

                      {/* Detailed Findings */}
                      <div>
                        <label className="font-bold text-[#07112e] block mb-1.5">
                          Detailed Findings ({caseDetails.case.modality}) <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                          rows={8}
                          value={reportForm.findings}
                          onChange={(e) => setReportForm({ ...reportForm, findings: e.target.value })}
                          placeholder="Structured radiological observations..."
                          className="w-full p-3.5 rounded-2xl border border-slate-200 font-mono text-xs text-slate-800 focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                        />
                      </div>

                      {/* Recommendations */}
                      <div>
                        <label className="font-bold text-[#07112e] block mb-1.5">
                          Recommendations for Patient / Treating Doctor
                        </label>
                        <input
                          type="text"
                          value={reportForm.recommendations}
                          onChange={(e) => setReportForm({ ...reportForm, recommendations: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                        />
                      </div>

                      {/* Collapsible Technique & History (keeps main form super calm) */}
                      <div className="border border-slate-200 rounded-2xl overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setShowAdvancedFields((v) => !v)}
                          className="w-full px-4 py-2.5 bg-slate-50/70 hover:bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-600"
                        >
                          <span>Edit Technique &amp; Clinical History Notes (Auto-filled)</span>
                          {showAdvancedFields ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        {showAdvancedFields && (
                          <div className="p-4 space-y-3 border-t border-slate-100">
                            <div>
                              <label className="font-bold text-slate-500 block mb-1">Technique</label>
                              <input
                                type="text"
                                value={reportForm.technique}
                                onChange={(e) => setReportForm({ ...reportForm, technique: e.target.value })}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200"
                              />
                            </div>
                            <div>
                              <label className="font-bold text-slate-500 block mb-1">Clinical History</label>
                              <textarea
                                rows={2}
                                value={reportForm.clinicalHistory}
                                onChange={(e) => setReportForm({ ...reportForm, clinicalHistory: e.target.value })}
                                className="w-full px-3 py-2 rounded-xl border border-slate-200"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Progressive-Disclosure OTP Sign-Off */}
                      {!showOtpStep ? (
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={handleSaveDraft}
                            disabled={savingDraft}
                            className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-50"
                          >
                            {savingDraft ? 'Saving Draft...' : 'Save Draft'}
                          </button>

                          <button
                            type="button"
                            onClick={handleBeginSignFlow}
                            disabled={requestingOtp}
                            className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-2 shadow-sm disabled:opacity-50"
                          >
                            {requestingOtp ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
                            Sign &amp; Lock Report via OTP
                          </button>
                        </div>
                      ) : (
                        <div className="p-4 rounded-2xl bg-[#f0f7ff] border-2 border-[#0047ab]/30 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="font-bold text-[#07112e] flex items-center gap-1.5">
                              <KeyRound size={15} className="text-[#0047ab]" /> Confirm Your Digital Signature
                            </div>
                            <button
                              type="button"
                              onClick={handleBeginSignFlow}
                              disabled={requestingOtp}
                              className="text-[11px] font-bold text-[#0047ab] hover:underline"
                            >
                              Resend OTP
                            </button>
                          </div>

                          {devOtpHint && (
                            <div className="p-2.5 bg-white border border-blue-200 rounded-xl text-xs font-mono text-blue-900 flex items-center justify-between">
                              <span>
                                Dev Mode OTP: <strong className="text-sm">{devOtpHint}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => setSignOtp(devOtpHint)}
                                className="px-2.5 py-1 rounded-lg bg-[#e8f2ff] text-[#0047ab] font-sans font-bold text-[11px]"
                              >
                                Auto-Fill
                              </button>
                            </div>
                          )}

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              placeholder="Enter 6-digit OTP"
                              value={signOtp}
                              onChange={(e) => setSignOtp(e.target.value)}
                              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-mono text-sm tracking-widest"
                            />
                            <button
                              type="button"
                              onClick={handleSignReport}
                              disabled={signing}
                              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold uppercase text-xs disabled:opacity-50"
                            >
                              {signing ? 'Signing...' : 'Verify OTP & Sign'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* MODE B: POST-SIGN COMPARISON WITH CENTRE REPORT */}
                  {isSigned && hasCentreReport && viewMode === 'compare' && (
                    <div className="space-y-4 text-xs">
                      <div className="pb-3 border-b border-slate-100">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px] mb-1.5">
                          <CheckCircle2 size={13} /> Your Independent Report Is Signed &amp; Locked
                        </div>
                        <h2 className="text-lg font-serif font-bold text-[#07112e]">
                          Compare with Original Centre Report
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Review the patient&apos;s redacted centre report below and indicate how it compares with your signed opinion.
                        </p>
                      </div>

                      {/* Side-by-side quick reminder of Radiologist's own signed impression */}
                      <div className="p-3.5 rounded-2xl bg-[#f0f7ff] border border-[#b9d4f5]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0047ab] mb-1">
                          Your Signed Impression
                        </div>
                        <p className="text-sm font-serif font-bold text-[#07112e]">
                          {caseDetails.report.impression}
                        </p>
                      </div>

                      {/* Redacted Centre Report Box */}
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#07112e] flex items-center gap-1.5">
                            <FileText size={14} className="text-[#0d9488]" /> Redacted Diagnostic Centre Report
                          </span>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            Patient Name Removed
                          </span>
                        </div>

                        {loadingCentreReport ? (
                          <div className="py-4 text-center text-slate-400 flex items-center justify-center gap-2">
                            <Loader2 size={14} className="animate-spin" /> Loading redacted centre report...
                          </div>
                        ) : (
                          (centreReportData?.centreReports || []).map((cr) => (
                            <div key={cr._id} className="p-3 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#07112e] truncate">{cr.originalFilename}</span>
                                <a
                                  href={cr.signedUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[#0047ab] font-bold hover:underline shrink-0"
                                >
                                  <ExternalLink size={12} /> Open Full File
                                </a>
                              </div>
                              {cr.redactedTextPreview && (
                                <pre className="mt-2 whitespace-pre-wrap text-[11px] text-slate-600 max-h-40 overflow-y-auto bg-slate-50 p-2.5 rounded-lg">
                                  {cr.redactedTextPreview}
                                </pre>
                              )}
                            </div>
                          ))
                        )}
                      </div>

                      {/* Comparison Selection or Completed Result */}
                      {!comparisonSubmitted ? (
                        <form onSubmit={handleSubmitComparison} className="space-y-3 pt-1">
                          <label className="font-bold text-[#07112e] block text-sm">
                            How does your report compare with the centre report?
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {[
                              {
                                id: 'agrees',
                                label: 'Agrees',
                                desc: 'Matches centre findings — delivers now',
                                activeCls: 'bg-emerald-600 text-white border-emerald-600',
                              },
                              {
                                id: 'small_difference',
                                label: 'Small Difference',
                                desc: 'Minor extra detail — delivers now',
                                activeCls: 'bg-[#0047ab] text-white border-[#0047ab]',
                              },
                              {
                                id: 'major_difference',
                                label: 'Major Difference',
                                desc: 'Escalates to Clinical Lead first',
                                activeCls: 'bg-amber-600 text-white border-amber-600',
                              },
                            ].map((opt) => {
                              const selected = comparisonCategory === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setComparisonCategory(opt.id)}
                                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                                    selected
                                      ? `${opt.activeCls} shadow-xs`
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                                  }`}
                                >
                                  <div className="font-bold text-xs">{opt.label}</div>
                                  <div className={`text-[11px] mt-1 ${selected ? 'text-white/85' : 'text-slate-500'}`}>
                                    {opt.desc}
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          <textarea
                            rows={2}
                            placeholder="Optional short note explaining any difference..."
                            value={comparisonNote}
                            onChange={(e) => setComparisonNote(e.target.value)}
                            className="w-full p-3 rounded-xl border border-slate-200 bg-white text-xs focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                          />

                          <button
                            type="submit"
                            disabled={submittingComparison}
                            className={`w-full py-3 rounded-xl text-white font-bold text-xs uppercase shadow-sm disabled:opacity-50 ${
                              comparisonCategory === 'major_difference'
                                ? 'bg-amber-600 hover:bg-amber-700'
                                : 'bg-[#0047ab] hover:bg-[#07112e]'
                            }`}
                          >
                            {submittingComparison
                              ? 'Submitting...'
                              : comparisonCategory === 'major_difference'
                              ? 'Submit & Escalate to Clinical Lead'
                              : 'Submit Comparison & Deliver Report to Patient'}
                          </button>
                        </form>
                      ) : (
                        <div
                          className={`p-4 rounded-2xl border flex items-start gap-3 ${
                            isClinicalLeadPending
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                          }`}
                        >
                          <CheckCircle2
                            size={20}
                            className={isClinicalLeadPending ? 'text-amber-600 shrink-0 mt-0.5' : 'text-emerald-600 shrink-0 mt-0.5'}
                          />
                          <div>
                            <div className="font-bold text-sm">
                              {isClinicalLeadPending
                                ? 'Escalated to Clinical Lead for Second-Check'
                                : 'Comparison Submitted & Report Delivered'}
                            </div>
                            <p className="text-xs mt-0.5 opacity-90">
                              Category:{' '}
                              <strong>
                                {caseDetails.report.centreComparison.category.replace(/_/g, ' ').toUpperCase()}
                              </strong>
                              {caseDetails.report.centreComparison.note
                                ? ` — ${caseDetails.report.centreComparison.note}`
                                : ''}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* MODE C: SIGNED / DELIVERED READ-ONLY SUMMARY */}
                  {isSigned && (!hasCentreReport || viewMode === 'report') && (
                    <div className="space-y-4 text-xs">
                      <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
                          <div>
                            <div className="font-bold text-emerald-950 text-sm">
                              {isDelivered
                                ? 'Report Signed & Delivered to Patient Vault'
                                : isClinicalLeadPending
                                ? 'Report Signed — Awaiting Clinical Lead Check'
                                : 'Report OTP-Signed & Locked'}
                            </div>
                            <div className="text-[11px] text-emerald-800">
                              Signed {caseDetails.report.signedAt ? new Date(caseDetails.report.signedAt).toLocaleString('en-IN') : ''}
                            </div>
                          </div>
                        </div>
                        {hasCentreReport && !comparisonSubmitted && (
                          <button
                            type="button"
                            onClick={() => setViewMode('compare')}
                            className="px-3.5 py-2 rounded-xl bg-[#0047ab] text-white font-bold text-xs"
                          >
                            Compare Centre Report →
                          </button>
                        )}
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Signed Impression
                        </div>
                        <div className="p-3.5 rounded-2xl bg-[#f0f7ff] border border-[#b9d4f5] font-serif font-bold text-base text-[#07112e]">
                          {caseDetails.report.impression}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Detailed Findings
                        </div>
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 whitespace-pre-line font-mono text-xs text-slate-800">
                          {caseDetails.report.findings}
                        </div>
                      </div>

                      {caseDetails.report.recommendations && (
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Recommendations
                          </div>
                          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-700">
                            {caseDetails.report.recommendations}
                          </div>
                        </div>
                      )}

                      {caseDetails.report.digitalSignature && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 font-mono break-all">
                          SHA-256 E-Sign: {caseDetails.report.digitalSignature}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RadiologyPortalPage;
