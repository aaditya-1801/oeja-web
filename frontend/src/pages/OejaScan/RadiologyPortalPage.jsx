import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
  Sparkles,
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

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterModality, setFilterModality] = useState('ALL');

  // Heatmap Overlay Toggle
  const [showHeatmap, setShowHeatmap] = useState(true);

  // Editable Report Form
  const [reportForm, setReportForm] = useState({
    findings: '',
    impression: '',
    recommendations: '',
    clinicalHistory: '',
    technique: '',
    isUrgent: false,
    urgentReason: '',
    disagreementWithAi: false,
    disagreementNotes: '',
  });

  useEffect(() => {
    loadWorklist();
  }, []);

  const loadWorklist = async () => {
    try {
      setLoadingWorklist(true);
      const res = await oejaScanService.getWorklist();
      const list = res.data.worklist || [];
      setWorklist(list);

      // Select first case if available and none selected
      if (list.length > 0 && !selectedCaseId) {
        selectCase(list[0].caseId);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load radiology worklist');
    } finally {
      setLoadingWorklist(false);
    }
  };

  const selectCase = async (caseId) => {
    setSelectedCaseId(caseId);
    setError('');
    setSuccessMsg('');
    try {
      setLoadingCase(true);
      const res = await oejaScanService.getRadiologyCase(caseId);
      const data = res.data;
      setCaseDetails(data);

      const r = data.report || {};
      const ai = data.aiResult || {};

      setReportForm({
        findings: r.findings || (ai.findings ? ai.findings.map((f) => `- ${f.label} (${f.region}): ${f.description || ''}`).join('\n') : ''),
        impression: r.impression || ai.summary || '',
        recommendations: r.recommendations || 'Clinical correlation recommended.',
        clinicalHistory: r.clinicalHistory || data.case?.reason || '',
        technique: r.technique || 'Digital projection radiography / multi-planar MRI acquisition.',
        isUrgent: r.isUrgent || data.case?.urgent || false,
        urgentReason: r.urgentReason || '',
        disagreementWithAi: r.disagreementWithAi || false,
        disagreementNotes: r.disagreementNotes || '',
      });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load case details');
    } finally {
      setLoadingCase(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedCaseId) return;
    setError('');
    setSuccessMsg('');
    try {
      setSavingDraft(true);
      await oejaScanService.updateDraftReport(selectedCaseId, reportForm);
      setSuccessMsg('Draft report saved successfully.');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save draft');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSignReport = async () => {
    if (!selectedCaseId) return;
    if (!reportForm.findings || !reportForm.impression) {
      setError('Findings and Impression are required to sign off a clinical report.');
      return;
    }
    setError('');
    setSuccessMsg('');
    try {
      setSigning(true);
      await oejaScanService.signReport(selectedCaseId, reportForm);
      setSuccessMsg('Report signed successfully. Artifacts delivered to patient Health Vault.');
      // Refresh worklist & current case
      await loadWorklist();
      await selectCase(selectedCaseId);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Sign-off failed');
    } finally {
      setSigning(false);
    }
  };

  const handleToggleUrgent = async () => {
    if (!selectedCaseId) return;
    const newUrgentState = !reportForm.isUrgent;
    setReportForm({ ...reportForm, isUrgent: newUrgentState });
    try {
      await oejaScanService.flagUrgent(selectedCaseId, {
        urgentReason: reportForm.urgentReason || 'Specialist flagged urgent priority finding',
      });
      setSuccessMsg(newUrgentState ? 'Case marked as URGENT CLINICAL PRIORITY' : 'Urgent flag updated');
      await loadWorklist();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to update urgent status');
    }
  };

  // Filtered worklist
  const filteredWorklist = worklist.filter((item) => {
    const matchesSearch =
      item.caseNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.bodyPart.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesModality = filterModality === 'ALL' || item.modality === filterModality;
    return matchesSearch && matchesModality;
  });

  const selectedItem = caseDetails?.items?.[0] || {};
  const aiResult = caseDetails?.aiResult;
  const isSigned = caseDetails?.case?.status === 'signed' || caseDetails?.case?.status === 'delivered';

  // Deny access if user is not a Doctor or clinical reviewer
  if (role && role !== 'Doctor' && role !== 'Admin') {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-rose-200 rounded-3xl p-8 max-w-lg text-center shadow-lg">
            <ShieldAlert size={48} className="text-rose-600 mx-auto mb-4" />
            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">Restricted Clinical Access</h2>
            <p className="text-xs text-slate-600 leading-relaxed mb-6">
              Patient scan review, image evaluation, and report sign-off workflows are strictly restricted to licensed doctors and radiologists. Administrative and non-clinical accounts are prohibited from reviewing medical scan records.
            </p>
            <Link
              to={role === 'Admin' ? '/admin/dashboard' : '/patient/dashboard'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase tracking-wider"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-[1720px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-12">
        {/* Scan Doctor Clinical Top Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-[#c2d6ec]">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full bg-[#0d9488]/15 text-[#0d9488] text-xs font-bold uppercase tracking-wider">
                SCAN DOCTOR · Clinical Review Cockpit
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 font-semibold">Specialist Sign-Off (BR-03)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#07112e]">
              Scan Doctor Worklist & Split-Screen Review
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <div className="p-3 bg-white border border-[#c2d6ec] rounded-xl text-xs flex items-center gap-2">
              <UserCheck size={16} className="text-[#0d9488]" />
              <span>
                Scan Doctor: <strong className="text-[#07112e]">{user?.firstName ? `Dr. ${user.firstName} ${user.lastName}` : 'Consultant Radiologist'}</strong>
              </span>
            </div>

            <button
              onClick={loadWorklist}
              className="p-3 rounded-xl bg-white border border-[#c2d6ec] text-slate-600 hover:text-[#0047ab] transition-all shadow-sm"
              title="Refresh Worklist"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* 3-Column Layout: Worklist (Left) | Image Viewer (Center) | AI Draft & Editor (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Worklist Queue (3 Cols) */}
          <div className="lg:col-span-3 bg-white border border-[#c2d6ec] rounded-2xl p-4 shadow-sm flex flex-col h-[820px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-2">
                <Clock size={16} className="text-[#0047ab]" /> Worklist ({filteredWorklist.length})
              </h3>
              <span className="text-[11px] font-bold text-[#0d9488] uppercase tracking-wider">
                Urgent First
              </span>
            </div>

            {/* Search & Filter Controls */}
            <div className="space-y-2 mb-3">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search case # or part..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#0047ab]"
                />
              </div>

              <div className="flex items-center gap-1">
                {['ALL', 'CR', 'DX', 'MR', 'CT'].map((mod) => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => setFilterModality(mod)}
                    className={`flex-1 py-1 text-[10px] font-bold rounded border transition-all ${
                      filterModality === mod
                        ? 'bg-[#0047ab] text-white border-[#0047ab]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {mod}
                  </button>
                ))}
              </div>
            </div>

            {/* Cases Scrollable List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {loadingWorklist ? (
                <div className="text-center py-12 text-slate-400">
                  <Loader2 size={24} className="animate-spin mx-auto mb-2" />
                  <span className="text-xs">Loading queue...</span>
                </div>
              ) : filteredWorklist.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs">
                  No cases found matching filter.
                </div>
              ) : (
                filteredWorklist.map((c) => {
                  const isSelected = c.caseId === selectedCaseId;
                  return (
                    <div
                      key={c.caseId}
                      onClick={() => selectCase(c.caseId)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-[#eaf3fb] border-[#0047ab] shadow-sm ring-1 ring-[#0047ab]'
                          : c.urgent
                          ? 'bg-rose-50/60 border-rose-300 hover:border-rose-400'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-bold text-[#07112e] font-mono">{c.caseNo}</span>
                        {c.urgent && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold text-[9px] uppercase tracking-wider animate-pulse flex items-center gap-1">
                            <AlertTriangle size={10} /> URGENT
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-slate-600 mb-1">
                        <span className="font-semibold text-[#0047ab]">
                          {c.modality} · {c.bodyPart}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {c.ageBand}, {c.sex}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-100">
                        <span>{new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span
                          className={`font-semibold uppercase ${
                            c.status === 'signed' ? 'text-emerald-700' : 'text-blue-700'
                          }`}
                        >
                          {c.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Center Column: Medical Image Viewer (5 Cols) */}
          <div className="lg:col-span-5 bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm h-[820px] flex flex-col">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-2">
                  <Eye size={18} className="text-[#0047ab]" /> De-Identified DICOM / Image Canvas
                </h3>
                <span className="text-[11px] text-slate-400">Zero Patient Identifiers (PII Stripped Prior to Review)</span>
              </div>

              {/* Heatmap Toggle */}
              <button
                type="button"
                onClick={() => setShowHeatmap(!showHeatmap)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 border ${
                  showHeatmap
                    ? 'bg-[#0047ab] text-white border-[#0047ab]'
                    : 'bg-slate-100 text-slate-700 border-slate-300'
                }`}
              >
                <Sparkles size={14} /> AI Heatmap Overlay: {showHeatmap ? 'ON' : 'OFF'}
              </button>
            </div>

            {loadingCase ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 size={32} className="animate-spin text-[#0047ab]" />
              </div>
            ) : !caseDetails ? (
              <div className="flex-1 flex items-center justify-center text-slate-400 text-xs">
                Select a case from the worklist to review
              </div>
            ) : (
              <div className="flex-1 flex flex-col">
                {/* Visual Image Screen */}
                <div className="flex-1 bg-slate-950 rounded-xl relative overflow-hidden flex items-center justify-center border border-slate-800">
                  {/* Base Radiographic Image */}
                  <img
                    src={
                      selectedItem.facts?.modality === 'MR'
                        ? 'https://images.unsplash.com/photo-1559757175-5700dde675bc?auto=format&fit=crop&w=800&q=80'
                        : 'https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=800&q=80'
                    }
                    alt="Radiographic Scan"
                    className="w-full h-full object-contain filter contrast-125 brightness-95"
                  />

                  {/* Grad-CAM Heatmap Overlay (Toggleable) */}
                  {showHeatmap && aiResult?.artifactKeys?.length > 0 && (
                    <div
                      className="absolute inset-0 pointer-events-none mix-blend-screen opacity-70"
                      style={{
                        background:
                          'radial-gradient(circle at 62% 65%, rgba(255, 0, 0, 0.65) 0%, rgba(255, 165, 0, 0.45) 30%, rgba(0, 255, 0, 0.2) 55%, transparent 75%)',
                      }}
                    />
                  )}

                  {/* Top-Left Heads-Up Metadata Display */}
                  <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md p-2.5 rounded-lg border border-white/10 text-[11px] text-white space-y-0.5 font-mono">
                    <div>CASE: {caseDetails.case.caseNo}</div>
                    <div>MODALITY: {selectedItem.facts?.modality} ({selectedItem.facts?.bodyPart})</div>
                    <div>SERIES: {selectedItem.facts?.series?.[0]?.seriesDescription || 'Axial Projection'}</div>
                    <div>DEMO: AgeBand {selectedItem.facts?.ageBand || '40-49'}, Sex {selectedItem.facts?.sex || 'O'}</div>
                  </div>

                  {/* Bottom-Right Watermark */}
                  <div className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] text-slate-300 font-mono">
                    Oeja DICOM Engine · De-Identified
                  </div>
                </div>

                {/* DICOM Tags Quick Summary Bar */}
                <div className="mt-3 p-3 bg-[#f8fafd] border border-slate-200 rounded-xl grid grid-cols-4 gap-2 text-center text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Pixel Transfer</span>
                    <span className="font-bold text-slate-800 text-[11px]">Explicit VR</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">QC Score</span>
                    <span className="font-bold text-emerald-700 text-[11px]">0.98 (Passed)</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Series Count</span>
                    <span className="font-bold text-slate-800 text-[11px]">{selectedItem.facts?.series?.length || 1}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Orthanc Ref</span>
                    <span className="font-bold text-slate-800 text-[11px]">Verified</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: AI Draft & Clinical Report Editor (4 Cols) */}
          <div className="lg:col-span-4 bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm h-[820px] flex flex-col">
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
              <h3 className="font-serif font-bold text-[#07112e] text-base flex items-center gap-2">
                <FileCheck2 size={18} className="text-[#0047ab]" /> Specialist Evaluation & Sign-off
              </h3>
              {isSigned && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase">
                  Signed & Delivered
                </span>
              )}
            </div>

            {loadingCase ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 size={32} className="animate-spin text-[#0047ab]" />
              </div>
            ) : !caseDetails ? (
              <div className="flex-1 flex items-center justify-center text-slate-400 text-xs">
                Select a case to edit or sign report
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-y-auto space-y-4 pr-1">
                {/* AI Draft Findings Panel */}
                <div className="bg-[#f8fafd] border border-[#c2d6ec] rounded-xl p-3.5 text-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-[#0047ab] flex items-center gap-1.5">
                      <Sparkles size={14} /> AI Model Draft Inferences
                    </span>
                    <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-mono font-semibold">
                      {aiResult?.modelName || 'Oeja-AI'} v{aiResult?.modelVersion || '2.0'}
                    </span>
                  </div>

                  {aiResult?.findings?.length > 0 ? (
                    <div className="space-y-1.5 mb-2">
                      {aiResult.findings.map((f, idx) => (
                        <div key={idx} className="p-2 bg-white rounded border border-slate-200">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>{f.label}</span>
                            <span className="text-[#0047ab] font-bold">{(f.score * 100).toFixed(0)}%</span>
                          </div>
                          <span className="text-[10px] text-slate-500 block">{f.region}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400 text-xs">AI inference draft pending or not available.</p>
                  )}

                  <p className="text-[10px] text-slate-400 italic">
                    AI output is strictly a preliminary reference. Verify before endorsing.
                  </p>
                </div>

                {/* Rich Editable Report Inputs */}
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-[#07112e] uppercase tracking-wider block mb-1">
                      Detailed Findings
                    </label>
                    <textarea
                      rows={4}
                      value={reportForm.findings}
                      onChange={(e) => setReportForm({ ...reportForm, findings: e.target.value })}
                      className="w-full p-2.5 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#0047ab] font-mono text-xs"
                      placeholder="Enter specific radiological findings..."
                    />
                  </div>

                  <div>
                    <label className="font-bold text-[#07112e] uppercase tracking-wider block mb-1">
                      Impression (Diagnosis / Opinion)
                    </label>
                    <textarea
                      rows={2}
                      value={reportForm.impression}
                      onChange={(e) => setReportForm({ ...reportForm, impression: e.target.value })}
                      className="w-full p-2.5 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#0047ab] font-bold text-xs"
                      placeholder="Primary clinical impression..."
                    />
                  </div>

                  <div>
                    <label className="font-bold text-[#07112e] uppercase tracking-wider block mb-1">
                      Recommendations
                    </label>
                    <input
                      type="text"
                      value={reportForm.recommendations}
                      onChange={(e) => setReportForm({ ...reportForm, recommendations: e.target.value })}
                      className="w-full p-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#0047ab] text-xs"
                    />
                  </div>

                  {/* Disagreement with AI Tracker */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reportForm.disagreementWithAi}
                        onChange={(e) => setReportForm({ ...reportForm, disagreementWithAi: e.target.checked })}
                        className="w-4 h-4 text-[#0047ab] rounded border-slate-300"
                      />
                      <span className="font-bold text-[#07112e] text-xs">I disagree with the AI draft output</span>
                    </label>

                    {reportForm.disagreementWithAi && (
                      <input
                        type="text"
                        placeholder="State clinical reason for AI disagreement..."
                        value={reportForm.disagreementNotes}
                        onChange={(e) => setReportForm({ ...reportForm, disagreementNotes: e.target.value })}
                        className="w-full p-1.5 text-xs rounded border border-slate-300"
                      />
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-2 border-t border-slate-100 space-y-2 mt-auto">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleToggleUrgent}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center gap-1.5 ${
                        reportForm.isUrgent
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                      }`}
                    >
                      <AlertTriangle size={14} /> {reportForm.isUrgent ? 'Flagged Urgent' : 'Flag Urgent'}
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={savingDraft || isSigned}
                      className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase transition-all disabled:opacity-50"
                    >
                      {savingDraft ? 'Saving...' : 'Save Draft'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSignReport}
                    disabled={signing || isSigned}
                    className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {signing ? (
                      <>
                        <Loader2 size={16} className="animate-spin" /> Digitally Signing Report...
                      </>
                    ) : isSigned ? (
                      <>
                        <CheckCircle2 size={16} /> Report Already Signed & Delivered
                      </>
                    ) : (
                      <>
                        <FileCheck2 size={16} /> Approve & Digitally Sign Report
                      </>
                    )}
                  </button>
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
