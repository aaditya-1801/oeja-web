import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Upload,
  FileText,
  AlertCircle,
  CheckCircle2,
  Clock,
  Shield,
  Layers,
  ArrowRight,
  Sparkles,
  HelpCircle,
  FileCheck2,
  User,
  Users,
  Activity,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const ScanIntakePage = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useSelector((state) => state.auth);

  // Form states
  const [actingFor, setActingFor] = useState({
    isActingForOther: false,
    relationship: 'self',
    patientName: '',
    patientAge: '',
    patientGender: 'Male',
  });
  const [reason, setReason] = useState('');
  const [consents, setConsents] = useState({
    scan_review: true, // mandatory
    abha_share: false,
  });

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');

  // Past/Active scan cases
  const [cases, setCases] = useState([]);
  const [loadingCases, setLoadingCases] = useState(true);

  // Prototype Helper state
  const [helperNotice, setHelperNotice] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      loadMyCases();
    } else {
      setLoadingCases(false);
    }
  }, [isAuthenticated]);

  const loadMyCases = async () => {
    try {
      setLoadingCases(true);
      const res = await oejaScanService.getMyCases();
      setCases(res.data.cases || []);
    } catch (err) {
      console.warn('Could not load scan cases:', err.message);
    } finally {
      setLoadingCases(false);
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesSelected(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileInput = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesSelected(Array.from(e.target.files));
    }
  };

  const handleFilesSelected = (files) => {
    setError('');
    setSelectedFiles(files);
  };

  // Demo Helper Quick-Loader
  const handleLoadDemoSample = async (sampleType) => {
    setError('');
    setHelperNotice('');
    try {
      let filename = 'sample_chest_xray.dcm';
      let label = 'Sample Chest X-Ray DICOM';

      if (sampleType === 'cxr') {
        filename = 'sample_chest_xray.dcm';
        label = 'Chest X-Ray DICOM';
      } else if (sampleType === 'mri-complete') {
        filename = 'sample_brain_mri_complete.dcm';
        label = 'Complete Brain MRI (T2 + FLAIR)';
      } else if (sampleType === 'mri-incomplete') {
        filename = 'sample_brain_mri_incomplete.dcm';
        label = 'Incomplete Brain MRI (Missing FLAIR)';
      } else if (sampleType === 'pdf-unsupported') {
        filename = 'sample_unsupported_document.pdf';
        label = 'Sample Unsupported Document (PDF)';
      }

      const response = await fetch(`/demo-samples/${filename}`);
      if (!response.ok) {
        throw new Error(`Demo file ${filename} not found in public assets`);
      }
      const blob = await response.blob();
      const demoFile = new File([blob], filename, { type: blob.type || 'application/octet-stream' });

      setSelectedFiles([demoFile]);
      setHelperNotice(`Loaded demo file: ${label}. Click "Upload & Begin Clinical Routing" below to test the automatic pipeline.`);
    } catch (err) {
      setError(`Demo file load error: ${err.message}`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isAuthenticated) {
      setError('Please sign in to submit a diagnostic scan case.');
      return;
    }

    if (selectedFiles.length === 0) {
      setError('Please select at least one medical scan or CD folder/archive to upload.');
      return;
    }

    if (!consents.scan_review) {
      setError('You must consent to clinical review & specialist verification to proceed.');
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(15);

      // 1. Create Case
      const casePayload = {
        reason,
        actingFor,
        consents,
      };

      const createRes = await oejaScanService.createCase(casePayload);
      const createdCase = createRes.data.case;
      setUploadProgress(40);

      // 2. Upload Files to Quarantine
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });

      setUploadProgress(70);
      await oejaScanService.uploadFiles(createdCase._id, formData);

      // 3. Signal upload complete to trigger ingestion & routing
      setUploadProgress(90);
      await oejaScanService.markUploadComplete(createdCase._id);

      setUploadProgress(100);

      // 4. Redirect immediately to Case Hub (/scan/:id)
      navigate(`/scan/${createdCase._id}`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Upload failed');
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Header Section */}
        <div className="mb-10 text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0047ab]/10 border border-[#0047ab]/20 text-[#0047ab] text-xs font-semibold uppercase tracking-wider mb-3">
            <Sparkles size={14} /> Unified Healthcare Gateway · OejaScan Platform
          </div>
          <h1 className="text-4xl sm:text-5xl font-serif font-bold text-[#07112e] tracking-tight mb-4">
            Upload Once. We Detect, Route, & Verify.
          </h1>
          <p className="text-slate-600 text-lg leading-relaxed">
            No confusing scan-type dropdowns or model selection. Our intelligent backend inspects your diagnostic file content, applies verified clinical AI, and delivers a specialist-signed report directly to your Health Vault.
          </p>
        </div>

        {/* Prototype Evaluation Helper Toolbar */}
        <div className="bg-white/80 backdrop-blur-md border border-[#c2d6ec] rounded-2xl p-5 mb-8 shadow-sm">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0047ab]/10 flex items-center justify-center text-[#0047ab]">
                <Activity size={20} />
              </div>
              <div>
                <h4 className="font-bold text-[#07112e] text-sm">Interactive Demo Helper (1-Click Test Scenarios)</h4>
                <p className="text-xs text-slate-500">Quick-load sample test files to evaluate every automated branch of the OejaScan state machine.</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <button
                type="button"
                onClick={() => handleLoadDemoSample('cxr')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#e8f2ff] text-[#0047ab] hover:bg-[#0047ab] hover:text-white transition-all border border-[#0047ab]/20"
              >
                Chest X-Ray (₹299)
              </button>
              <button
                type="button"
                onClick={() => handleLoadDemoSample('mri-complete')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#ddf7f4] text-[#0d9488] hover:bg-[#0d9488] hover:text-white transition-all border border-[#0d9488]/20"
              >
                Brain MRI Complete (₹1,199)
              </button>
              <button
                type="button"
                onClick={() => handleLoadDemoSample('mri-incomplete')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 hover:bg-amber-600 hover:text-white transition-all border border-amber-300"
              >
                Incomplete MRI (Missing FLAIR)
              </button>
              <button
                type="button"
                onClick={() => handleLoadDemoSample('pdf-unsupported')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-700 hover:text-white transition-all border border-slate-300"
              >
                Unsupported PDF (₹0 Vault)
              </button>
            </div>
          </div>

          {helperNotice && (
            <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 flex items-center gap-2">
              <CheckCircle2 size={15} className="text-blue-600 shrink-0" />
              <span>{helperNotice}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Upload Form */}
          <div className="lg:col-span-8 bg-white border border-[#c2d6ec] rounded-2xl p-6 sm:p-8 shadow-md">
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Step 1: Who is this scan for? (Acting-For) */}
              <div>
                <label className="block text-sm font-bold text-[#07112e] uppercase tracking-wider mb-2">
                  1. Who is this scan for?
                </label>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <button
                    type="button"
                    onClick={() =>
                      setActingFor({ isActingForOther: false, relationship: 'self', patientName: '', patientAge: '', patientGender: 'Male' })
                    }
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-sm font-semibold transition-all ${
                      !actingFor.isActingForOther
                        ? 'bg-[#0047ab] text-white border-[#0047ab] shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <User size={16} /> For Myself
                  </button>
                  <button
                    type="button"
                    onClick={() => setActingFor({ ...actingFor, isActingForOther: true, relationship: 'family' })}
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-sm font-semibold transition-all ${
                      actingFor.isActingForOther
                        ? 'bg-[#0047ab] text-white border-[#0047ab] shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Users size={16} /> Family Member / Dependent
                  </button>
                </div>

                {actingFor.isActingForOther && (
                  <div className="bg-[#eaf3fb] border border-[#c2d6ec] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Patient Full Name</label>
                      <input
                        type="text"
                        required
                        value={actingFor.patientName}
                        onChange={(e) => setActingFor({ ...actingFor, patientName: e.target.value })}
                        placeholder="e.g. Ramesh Kumar"
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0047ab]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Age</label>
                      <input
                        type="number"
                        required
                        value={actingFor.patientAge}
                        onChange={(e) => setActingFor({ ...actingFor, patientAge: e.target.value })}
                        placeholder="e.g. 52"
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0047ab]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
                      <select
                        value={actingFor.patientGender}
                        onChange={(e) => setActingFor({ ...actingFor, patientGender: e.target.value })}
                        className="w-full text-sm px-3 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0047ab]"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Clinical Reason / Symptoms (Optional) */}
              <div>
                <label className="block text-sm font-bold text-[#07112e] uppercase tracking-wider mb-2">
                  2. Clinical Symptoms / Primary Complaint <span className="text-xs text-slate-400 font-normal lowercase">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Persistent dry cough and right chest discomfort for 5 days. History of mild asthma."
                  className="w-full text-sm px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0047ab]"
                />
              </div>

              {/* Step 3: Single Door Dropzone */}
              <div>
                <label className="block text-sm font-bold text-[#07112e] uppercase tracking-wider mb-2">
                  3. Select Scan Files or CD Folder (.dcm, .zip, .png, .pdf)
                </label>
                <div
                  onDragEnter={handleDrag}
                  onDragLeave={handleDrag}
                  onDragOver={handleDrag}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer ${
                    dragActive
                      ? 'border-[#0047ab] bg-[#0047ab]/5 scale-[0.99]'
                      : 'border-[#c2d6ec] hover:border-[#0047ab] bg-[#f8fafd]'
                  }`}
                  onClick={() => document.getElementById('scan-file-input').click()}
                >
                  <input
                    id="scan-file-input"
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileInput}
                  />

                  <div className="w-16 h-16 rounded-2xl bg-[#0047ab]/10 text-[#0047ab] flex items-center justify-center mx-auto mb-4">
                    <Upload size={32} />
                  </div>

                  <h3 className="text-lg font-serif font-bold text-[#07112e] mb-1">
                    Drag and drop your scan files or folder here
                  </h3>
                  <p className="text-sm text-slate-500 mb-4">
                    Supports individual DICOM (.dcm), scan CD archives (.zip), images, and documents. Up to 50MB per file.
                  </p>

                  <button
                    type="button"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-[#c2d6ec] text-sm font-semibold text-[#0047ab] hover:bg-slate-50 shadow-sm transition-all"
                  >
                    <Layers size={16} /> Browse Files from Computer
                  </button>
                </div>

                {/* Selected Files Preview List */}
                {selectedFiles.length > 0 && (
                  <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {selectedFiles.length} file(s) ready to upload:
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedFiles([])}
                        className="text-xs text-rose-600 hover:underline font-medium"
                      >
                        Clear files
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-2">
                      {selectedFiles.map((file, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs py-1 px-2 rounded bg-white border border-slate-100">
                          <span className="font-medium text-slate-700 truncate max-w-xs">{file.name}</span>
                          <span className="text-slate-400">{(file.size / 1024).toFixed(1)} KB</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Step 4: Mandatory Consents */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consents.scan_review}
                    onChange={(e) => setConsents({ ...consents, scan_review: e.target.checked })}
                    className="mt-1 w-4 h-4 text-[#0047ab] rounded border-slate-300 focus:ring-[#0047ab]"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong className="text-[#07112e]">Clinical Review Consent (Mandatory):</strong> I consent to OejaSwasthSetu de-identifying my data, running diagnostic AI assistance, and submitting findings to a certified specialist radiologist for formal review and digital signature.
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consents.abha_share}
                    onChange={(e) => setConsents({ ...consents, abha_share: e.target.checked })}
                    className="mt-1 w-4 h-4 text-[#0047ab] rounded border-slate-300 focus:ring-[#0047ab]"
                  />
                  <span className="text-xs text-slate-700 leading-relaxed">
                    <strong className="text-[#07112e]">ABHA Health Locker Link (Optional):</strong> Automatically link my final signed report and CareContext to my national Ayushman Bharat Digital Mission (ABHA) account.
                  </span>
                </label>
              </div>

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-sm flex items-center gap-2">
                  <AlertCircle size={18} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {uploading && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Uploading to private quarantine & initiating content detector...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-[#0047ab] h-2.5 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <div>
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full py-4 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-sm tracking-wide uppercase transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" /> Ingesting & Detecting Content...
                    </>
                  ) : (
                    <>
                      Upload & Begin Clinical Routing <ArrowRight size={18} />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Platform Principles & Past Cases */}
          <div className="lg:col-span-4 space-y-6">
            {/* Platform Guarantees Card */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-6 shadow-sm">
              <h3 className="text-lg font-serif font-bold text-[#07112e] mb-4 flex items-center gap-2">
                <Shield size={20} className="text-[#0d9488]" /> Platform Guarantees
              </h3>
              <ul className="space-y-3.5 text-xs text-slate-600">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-[#0d9488] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#07112e]">Pay-After-Quote (BR-02):</strong> We check and identify your file first. You only pay after seeing exactly what was detected and the promised SLA.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-[#0d9488] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#07112e]">De-identified Before AI:</strong> All names, phone numbers, and dates are stripped before any computation occurs.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-[#0d9488] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#07112e]">Human Specialist Sign-Off (BR-03):</strong> No AI raw output ever reaches you. A specialist radiologist reviews, edits, and digitally signs every report.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="text-[#0d9488] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#07112e]">Zero-Charge Unroutable (BR-05):</strong> If no AI can handle your scan type, ₹0 is charged and you can store it in your Vault for free.
                  </span>
                </li>
              </ul>
            </div>

            {/* My Active / Past Cases */}
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-serif font-bold text-[#07112e]">Recent Scan Cases</h3>
                <span className="text-xs bg-slate-100 px-2 py-0.5 rounded-full font-bold text-slate-600">
                  {cases.length}
                </span>
              </div>

              {!isAuthenticated ? (
                <div className="text-center py-6">
                  <p className="text-xs text-slate-500 mb-3">Sign in to track your diagnostic cases</p>
                  <Link
                    to="/login"
                    className="inline-block px-4 py-2 rounded-lg bg-[#0047ab] text-white text-xs font-bold"
                  >
                    Sign In
                  </Link>
                </div>
              ) : loadingCases ? (
                <div className="flex items-center justify-center py-8 text-slate-400">
                  <Loader2 size={24} className="animate-spin" />
                </div>
              ) : cases.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs">
                  No scan cases submitted yet. Upload your first scan to begin!
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {cases.map((c) => (
                    <Link
                      key={c._id}
                      to={`/scan/${c._id}`}
                      className="block p-3 rounded-xl border border-slate-100 hover:border-[#0047ab]/30 hover:bg-[#eaf3fb]/40 transition-all text-xs"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-[#07112e]">{c.caseNo}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                            c.status === 'delivered' || c.status === 'signed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'quoted'
                              ? 'bg-blue-100 text-blue-800'
                              : c.status === 'unroutable'
                              ? 'bg-slate-100 text-slate-700'
                              : c.status === 'needs_more'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          {c.status.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="text-slate-500 text-[11px] flex items-center justify-between">
                        <span>{new Date(c.createdAt).toLocaleDateString()}</span>
                        <span className="text-[#0047ab] font-medium flex items-center gap-1">
                          View details <ChevronRight size={12} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ScanIntakePage;
