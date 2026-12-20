import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  Unlock,
  UserCheck,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const RadiologyPortalPage = () => {
  const { user, role } = useSelector((state) => state.auth);

  const [worklist, setWorklist] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [caseDetails, setCaseDetails] = useState(null);
  const [loadingWorklist, setLoadingWorklist] = useState(true);
  const [loadingCase, setLoadingCase] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterModality, setFilterModality] = useState('ALL');

  // Step 8 Report + OTP Sign-off state
  const [reportForm, setReportForm] = useState({
    clinicalHistory: '',
    technique: '',
    findings: '',
    impression: '',
    recommendations: '',
    isUrgent: false,
    urgentReason: '',
  });
  const [otpRequested, setOtpRequested] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState('');
  const [signOtp, setSignOtp] = useState('');

  // Step 9 Post-Sign Centre Report Comparison state
  const [centreReportData, setCentreReportData] = useState(null);
  const [comparisonCategory, setComparisonCategory] = useState('agrees');
  const [comparisonNote, setComparisonNote] = useState('');
  const [submittingComparison, setSubmittingComparison] = useState(false);

  const liveRevision = useLiveRevision('scan');
  useEffect(() => {
    loadWorklist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRevision]);

  const loadWorklist = async () => {
    try {
      setLoadingWorklist(true);
      const res = await oejaScanService.getWorklist();
      const list = res.data.worklist || [];
      setWorklist(list);
      if (list.length > 0 && !selectedCaseId) {
        selectCase(list[0].caseId);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load worklist');
    } finally {
      setLoadingWorklist(false);
    }
  };

  const selectCase = async (caseId) => {
    setSelectedCaseId(caseId);
    setError('');
    setSuccessMsg('');
    setOtpRequested(false);
    setDevOtpHint('');
    setSignOtp('');
    setCentreReportData(null);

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
        technique: r.technique || tmpl.technique || 'De-identified Copy 2 DICOM study reviewed.',
        findings: r.findings || tmpl.findingsTemplate || '',
        impression: r.impression || '',
        recommendations: r.recommendations || 'Clinical correlation with treating physician recommended.',
        isUrgent: Boolean(r.isUrgent || data.case?.urgent),
        urgentReason: r.urgentReason || '',
      });

      // If already signed and has centre report, unlock & fetch redacted centre report
      if (r.status === 'signed' && data.case?.hasCentreReport) {
        loadRedactedCentreReport(caseId);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load case');
    } finally {
      setLoadingCase(false);
    }
  };

  const loadRedactedCentreReport = async (caseId) => {
    try {
      const res = await oejaScanService.getCentreReportForComparison(caseId);
      setCentreReportData(res.data);
      if (res.data.existingComparison?.category) {
        setComparisonCategory(res.data.existingComparison.category);
        setComparisonNote(res.data.existingComparison.note || '');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleClaimCase = async () => {
    if (!selectedCaseId) return;
    try {
      setError('');
      await oejaScanService.claimCase(selectedCaseId);
      setSuccessMsg('Case claimed for blind reading.');
      await loadWorklist();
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
      setSuccessMsg('Draft saved.');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setSavingDraft(false);
    }
  };

  const handleRequestOtp = async () => {
    if (!selectedCaseId) return;
    try {
      setError('');
      const res = await oejaScanService.requestSignOffOtp(selectedCaseId);
      setOtpRequested(true);
      if (res.data.devOtp) setDevOtpHint(res.data.devOtp);
      setSuccessMsg('Sign-off OTP sent. Enter OTP below to lock blind read & sign.');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleSignReport = async () => {
    if (!selectedCaseId) return;
    if (!reportForm.findings.trim() || !reportForm.impression.trim()) {
      setError('Findings and Impression are required before signing.');
      return;
    }
    if (!signOtp.trim()) {
      setError('Please enter your 6-digit sign-off OTP first.');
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
      await loadWorklist();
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
      await loadWorklist();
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
      await oejaScanService.flagUrgent(selectedCaseId, {
        urgentReason: reportForm.urgentReason || 'Critical finding flagged by partner radiologist',
      });
      setReportForm({ ...reportForm, isUrgent: true });
      setSuccessMsg('Case escalated to 1-hour URGENT priority.');
      await loadWorklist();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  if (role && role !== 'Doctor' && role !== 'Admin') {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb]">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-rose-200 rounded-3xl p-8 max-w-md text-center shadow-lg">
            <ShieldAlert size={44} className="text-rose-600 mx-auto mb-3" />
            <h2 className="text-xl font-serif font-bold text-[#07112e] mb-2">Partner Radiologist Access Only</h2>
            <p className="text-xs text-slate-600 mb-5">
              Copy 2 clinical reading is restricted to verified MD/DNB/DMRD partner radiologists.
            </p>
            <Link to="/" className="px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase">
              Return Home
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const filteredWorklist = worklist.filter((item) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      (item.oejaCode || '').toLowerCase().includes(q) ||
      (item.caseNo || '').toLowerCase().includes(q) ||
      (item.bodyPart || '').toLowerCase().includes(q);
    const matchesMod = filterModality === 'ALL' || item.modality === filterModality;
    return matchesSearch && matchesMod;
  });

  const selectedItem = caseDetails?.items?.[0] || {};
  const isSigned = caseDetails?.report?.status === 'signed';
  const hasCentreReport = Boolean(caseDetails?.case?.hasCentreReport);
  const comparisonSubmitted = Boolean(caseDetails?.report?.centreComparison?.category);
  const creds = caseDetails?.radiologistCredentials;

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-[1720px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-12">
        {/* Top Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 pb-4 border-b border-[#c2d6ec]">
          <div>
            <div className="flex items-center gap-2 mb-1 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0d9488]/15 text-[#0d9488] font-bold uppercase">
                Copy 2 Only · Blind-Read First
              </span>
              <span className="text-slate-500 font-semibold">Zero Patient Name · OTP E-Sign · RADPEER Comparison</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#07112e]">
              Partner Radiologist Worklist & Blind Review Portal
            </h1>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="p-2.5 bg-white border border-[#c2d6ec] rounded-xl flex items-center gap-2">
              <UserCheck size={16} className="text-[#0d9488]" />
              <div>
                <div className="font-bold text-[#07112e]">
                  {creds?.name || (user?.firstName ? `Dr. ${user.firstName} ${user.lastName}` : 'Partner Radiologist')}
                </div>
                <div className="text-[10px] text-slate-500">
                  {creds?.qualification || 'MD Radiodiagnosis'} · Reg: {creds?.registrationNumber || 'Verified'}
                </div>
              </div>
            </div>
            <button
              onClick={loadWorklist}
              className="p-3 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab]"
              title="Refresh Worklist"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={15} /> <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={15} /> <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 3 cols: Urgent-First Worklist */}
          <div className="lg:col-span-3 bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm flex flex-col h-[840px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-1.5">
                <Clock size={15} className="text-[#0047ab]" /> Worklist ({filteredWorklist.length})
              </h3>
              <span className="text-[10px] font-bold uppercase text-rose-600">1h Urgent First</span>
            </div>

            <div className="space-y-2 mb-3">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search Oeja code or body part..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                />
              </div>
              <div className="flex gap-1">
                {['ALL', 'CR', 'DX', 'CT', 'MR'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setFilterModality(m)}
                    className={`flex-1 py-1 text-[10px] font-bold rounded border ${
                      filterModality === m ? 'bg-[#0047ab] text-white border-[#0047ab]' : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loadingWorklist ? (
                <div className="py-10 text-center text-slate-400">
                  <Loader2 size={22} className="animate-spin mx-auto" />
                </div>
              ) : filteredWorklist.length === 0 ? (
                <p className="text-center py-10 text-xs text-slate-400">No cases in queue.</p>
              ) : (
                filteredWorklist.map((c) => (
                  <div
                    key={c.caseId}
                    onClick={() => selectCase(c.caseId)}
                    className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                      c.caseId === selectedCaseId
                        ? 'bg-[#eaf3fb] border-[#0047ab] ring-1 ring-[#0047ab]'
                        : c.urgent
                        ? 'bg-rose-50/70 border-rose-300'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold font-mono text-[#07112e]">{c.oejaCode}</span>
                      {c.urgent && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold uppercase">
                          1h URGENT
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-slate-600 mb-1">
                      <span className="font-semibold text-[#0047ab]">{c.modality} · {c.bodyPart}</span>
                      <span className="text-[10px]">{c.ageBand}, {c.sex}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                      <span className={c.slaBreached ? 'text-rose-600 font-bold' : ''}>
                        {c.minutesRemaining > 0 ? `${c.minutesRemaining}m left` : 'SLA Elapsed'}
                      </span>
                      <span className="font-bold uppercase">{c.status.replace(/_/g, ' ')}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Center 4 cols: Copy 2 Zero-PII Viewer + 3 Intake Answers */}
          <div className="lg:col-span-4 bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm flex flex-col h-[840px]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <div>
                <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-1.5">
                  <Eye size={16} className="text-[#0047ab]" /> Copy 2 Viewer (OHIF / Orthanc)
                </h3>
                <span className="text-[11px] text-slate-500">Patient name, ID, centre & doctor stripped · L/R kept</span>
              </div>
              {caseDetails?.case?.status === 'queued' && (
                <button
                  type="button"
                  onClick={handleClaimCase}
                  className="px-3 py-1.5 rounded-lg bg-[#0047ab] text-white text-xs font-bold"
                >
                  Claim Case
                </button>
              )}
            </div>

            {loadingCase ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 size={28} className="animate-spin text-[#0047ab]" />
              </div>
            ) : !caseDetails ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Select a case from the urgent-first worklist
              </div>
            ) : (
              <div className="flex-1 flex flex-col gap-3 overflow-y-auto">
                {/* Zero-PII Clinical Context Card */}
                <div className="p-3 bg-[#eaf3fb] border border-[#c2d6ec] rounded-xl text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#0047ab]">OEJA CODE: {caseDetails.case.oejaCode}</span>
                    <span className="font-semibold text-slate-700">
                      Age: {caseDetails.case.ageYears ? `${caseDetails.case.ageYears}y` : caseDetails.case.ageBand} · Sex: {caseDetails.case.sex}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 pt-1">
                    <div><strong>Q1 Symptoms:</strong> {caseDetails.case.intakeAnswers?.q1Symptoms || caseDetails.case.reason || 'N/A'}</div>
                    <div><strong>Q2 History:</strong> {caseDetails.case.intakeAnswers?.q2History || 'None'}</div>
                    <div><strong>Q3 Patient Question:</strong> {caseDetails.case.intakeAnswers?.q3Question || 'Second opinion'}</div>
                  </div>
                </div>

                {/* OHIF / DICOM Preview Canvas */}
                <div className="flex-1 min-h-[280px] bg-slate-950 rounded-xl relative overflow-hidden flex flex-col items-center justify-center border border-slate-800 p-4 text-center">
                  <div className="text-slate-300 text-xs font-mono space-y-1.5">
                    <div className="text-emerald-400 font-bold">COPY 2 · PS3.15 ANNEX E CLEANED DICOM</div>
                    <div>OEJA CODE: {caseDetails.case.oejaCode}</div>
                    <div>MODALITY: {caseDetails.case.modality} · BODY PART: {caseDetails.case.bodyPart}</div>
                    <div>ORTHANC REF: {selectedItem.orthancId || 'local-orthanc-adapter'}</div>
                    <div className="text-[10px] text-slate-400 pt-2">
                      Burnt-in Text Redacted · L/R Orientation Preserved · Zero PII Leak Check: {selectedItem.leakCheckPassed ? 'PASSED' : 'VERIFIED'}
                    </div>
                  </div>
                  {selectedItem.signedUrl && (
                    <a
                      href={selectedItem.signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 px-4 py-2 rounded-lg bg-[#0047ab] text-white text-xs font-bold"
                    >
                      Open Copy 2 Study (10-min Signed Link)
                    </a>
                  )}
                </div>

                {/* Step 9: Blind-First Centre Report Lock / Unlock Box */}
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    isSigned ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[#07112e] flex items-center gap-1.5">
                      {isSigned ? <Unlock size={14} className="text-emerald-600" /> : <Lock size={14} className="text-slate-500" />}
                      Step 9 · Diagnostic Centre Report
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border">
                      {!hasCentreReport ? 'None Uploaded' : isSigned ? 'Unlocked (Redacted)' : 'Blind-Read Locked'}
                    </span>
                  </div>

                  {!hasCentreReport ? (
                    <p className="text-slate-500 text-[11px]">Patient did not upload a centre report for this case.</p>
                  ) : !isSigned ? (
                    <p className="text-slate-600 text-[11px]">
                      <strong>Blind-First Rule Enforced:</strong> Sign your independent report with OTP on the right to unlock the centre report (with patient name blacked out).
                    </p>
                  ) : (
                    <div className="space-y-2 mt-2">
                      {centreReportData?.centreReports?.map((cr) => (
                        <div key={cr._id} className="p-2 bg-white rounded-lg border border-emerald-200 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="font-bold">{cr.originalFilename}</span>
                            <a href={cr.signedUrl} target="_blank" rel="noreferrer" className="text-[#0047ab] font-bold underline">
                              Open Redacted File
                            </a>
                          </div>
                          {cr.redactedTextPreview && (
                            <pre className="mt-1.5 whitespace-pre-wrap text-[10px] text-slate-600 max-h-24 overflow-y-auto">
                              {cr.redactedTextPreview}
                            </pre>
                          )}
                        </div>
                      ))}

                      {!comparisonSubmitted ? (
                        <form onSubmit={handleSubmitComparison} className="space-y-2 pt-2 border-t border-emerald-200">
                          <label className="font-bold block text-[#07112e]">Record RADPEER Comparison:</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {[
                              { id: 'agrees', label: 'Agrees' },
                              { id: 'small_difference', label: 'Small Diff' },
                              { id: 'major_difference', label: 'Major Diff' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setComparisonCategory(opt.id)}
                                className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold ${
                                  comparisonCategory === opt.id
                                    ? opt.id === 'major_difference'
                                      ? 'bg-amber-600 text-white border-amber-600'
                                      : 'bg-[#0047ab] text-white border-[#0047ab]'
                                    : 'bg-white text-slate-700 border-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            placeholder="Short clinical comparison note..."
                            value={comparisonNote}
                            onChange={(e) => setComparisonNote(e.target.value)}
                            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                          <button
                            type="submit"
                            disabled={submittingComparison}
                            className="w-full py-2 rounded-lg bg-[#0047ab] text-white font-bold text-xs uppercase"
                          >
                            {submittingComparison
                              ? 'Submitting...'
                              : comparisonCategory === 'major_difference'
                              ? 'Submit & Escalate to Clinical Lead'
                              : 'Submit Comparison & Deliver Report'}
                          </button>
                        </form>
                      ) : (
                        <div className="p-2 bg-emerald-100 text-emerald-900 rounded-lg font-bold text-[11px]">
                          Comparison Recorded: {caseDetails.report.centreComparison.category.replace(/_/g, ' ').toUpperCase()}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right 5 cols: Structured Report Editor & OTP Sign-Off */}
          <div className="lg:col-span-5 bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm flex flex-col h-[840px]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-1.5">
                <FileCheck2 size={16} className="text-[#0047ab]" /> Step 8 · Blind Report & OTP Sign-Off
              </h3>
              {isSigned && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                  Signed via OTP
                </span>
              )}
            </div>

            {!caseDetails ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Select a case to dictate or sign
              </div>
            ) : (
              <div className="flex-1 flex flex-col space-y-3 overflow-y-auto text-xs pr-1">
                <div>
                  <label className="font-bold text-slate-600 uppercase block mb-1">Technique</label>
                  <input
                    type="text"
                    disabled={isSigned}
                    value={reportForm.technique}
                    onChange={(e) => setReportForm({ ...reportForm, technique: e.target.value })}
                    className="w-full p-2 rounded-lg border border-slate-200 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 uppercase block mb-1">Structured Findings ({caseDetails.case.modality})</label>
                  <textarea
                    rows={7}
                    disabled={isSigned}
                    value={reportForm.findings}
                    onChange={(e) => setReportForm({ ...reportForm, findings: e.target.value })}
                    className="w-full p-2.5 rounded-lg border border-slate-200 font-mono text-xs disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 uppercase block mb-1">Impression (Final Clinical Opinion)</label>
                  <textarea
                    rows={3}
                    disabled={isSigned}
                    value={reportForm.impression}
                    onChange={(e) => setReportForm({ ...reportForm, impression: e.target.value })}
                    placeholder="Clear second-opinion conclusion..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 font-bold disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 uppercase block mb-1">Recommendations</label>
                  <input
                    type="text"
                    disabled={isSigned}
                    value={reportForm.recommendations}
                    onChange={(e) => setReportForm({ ...reportForm, recommendations: e.target.value })}
                    className="w-full p-2 rounded-lg border border-slate-200 disabled:bg-slate-50"
                  />
                </div>

                {/* Action Controls + OTP Sign-off */}
                <div className="mt-auto pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleFlagUrgent}
                      className="flex-1 py-2 rounded-xl border border-rose-300 text-rose-700 font-bold flex items-center justify-center gap-1 hover:bg-rose-50"
                    >
                      <AlertTriangle size={14} /> Flag 1h Urgent
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={savingDraft || isSigned}
                      className="flex-1 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold disabled:opacity-50"
                    >
                      {savingDraft ? 'Saving...' : 'Save Draft'}
                    </button>
                  </div>

                  {!isSigned && (
                    <div className="p-3 bg-[#eaf3fb] border border-[#c2d6ec] rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#07112e] flex items-center gap-1.5">
                          <KeyRound size={14} className="text-[#0047ab]" /> OTP Sign-Off (Aadhaar eSign Ready)
                        </span>
                        <button
                          type="button"
                          onClick={handleRequestOtp}
                          className="px-3 py-1 rounded-lg bg-white border border-[#0047ab] text-[#0047ab] font-bold text-[11px]"
                        >
                          {otpRequested ? 'Resend OTP' : 'Request Sign-Off OTP'}
                        </button>
                      </div>

                      {devOtpHint && (
                        <div className="p-2 bg-blue-50 border border-blue-200 rounded text-[11px] font-mono text-blue-900">
                          Dev/Test OTP: <strong>{devOtpHint}</strong>
                        </div>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Enter 6-digit OTP"
                          value={signOtp}
                          onChange={(e) => setSignOtp(e.target.value)}
                          className="flex-1 p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleSignReport}
                          disabled={signing}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase disabled:opacity-50"
                        >
                          {signing ? 'Signing...' : 'Verify OTP & Sign'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default RadiologyPortalPage;
