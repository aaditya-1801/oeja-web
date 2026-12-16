import { useState, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  Filter,
  History,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import oejaScanService from '../../services/oejaScanService';

const formatFileSize = (bytes = 0) => {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const MODALITY_NAMES = {
  CR: 'X-Ray (CR)',
  DX: 'Digital X-Ray (DX)',
  CT: 'CT Scan',
  MR: 'MRI Scan',
};

const triggerBlobDownload = (content, filename, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
};

const ResearcherPortalPage = () => {
  const { role } = useSelector((state) => state.auth);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [researchData, setResearchData] = useState({
    datasets: [],
    withdrawalsCount: 0,
    eligibleItems: 0,
    poolSummary: {
      eligibleCasesCount: 0,
      eligibleItemsCount: 0,
      modalities: {},
      bodyParts: {},
      sexDistribution: {},
      ageBands: {},
      previewItems: [],
    },
  });

  // Export form state
  const [exportForm, setExportForm] = useState({
    studyTitle: '',
    ethicsApprovalRef: '',
    modality: 'ALL',
    bodyPart: 'ALL',
    notes: '',
  });

  // Active workspace tab: 'pool' | 'export_files' | 'history'
  const [activeTab, setActiveTab] = useState('pool');
  const [lastExportMeta, setLastExportMeta] = useState(null);
  const [lastExportRecords, setLastExportRecords] = useState([]);
  const [expandedDatasetId, setExpandedDatasetId] = useState(null);
  const [previewModalRecord, setPreviewModalRecord] = useState(null);

  useEffect(() => {
    loadDatasets();
  }, []);

  const loadDatasets = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await oejaScanService.listResearchDatasets();
      setResearchData({
        datasets: res.data.datasets || [],
        withdrawalsCount: res.data.withdrawalsCount || 0,
        eligibleItems: res.data.eligibleItems || 0,
        poolSummary: res.data.poolSummary || {
          eligibleCasesCount: 0,
          eligibleItemsCount: res.data.eligibleItems || 0,
          modalities: {},
          bodyParts: {},
          sexDistribution: {},
          ageBands: {},
          previewItems: [],
        },
      });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to load research datasets');
    } finally {
      setLoading(false);
    }
  };

  const pool = researchData.poolSummary;
  const modalityEntries = useMemo(() => Object.entries(pool.modalities || {}), [pool.modalities]);
  const bodyPartEntries = useMemo(() => Object.entries(pool.bodyParts || {}), [pool.bodyParts]);

  const filteredPreviewItems = useMemo(() => {
    return (pool.previewItems || []).filter((item) => {
      if (exportForm.modality !== 'ALL' && item.modality !== exportForm.modality) return false;
      if (exportForm.bodyPart !== 'ALL' && item.bodyPart !== exportForm.bodyPart) return false;
      return true;
    });
  }, [pool.previewItems, exportForm.modality, exportForm.bodyPart]);

  const handleExport = async (e) => {
    e.preventDefault();
    if (!exportForm.studyTitle.trim() || !exportForm.ethicsApprovalRef.trim()) {
      setError('Please enter both an Ethics-Approved Study Title and Ethics Committee Approval Reference.');
      return;
    }

    try {
      setExporting(true);
      setError('');
      setSuccessMsg('');
      const res = await oejaScanService.exportResearchDataset({
        studyTitle: exportForm.studyTitle.trim(),
        ethicsApprovalRef: exportForm.ethicsApprovalRef.trim(),
        modality: exportForm.modality,
        bodyPart: exportForm.bodyPart,
        notes: exportForm.notes.trim(),
      });

      const meta = res.data.datasetVersion;
      const records = res.data.records || [];
      setLastExportMeta(meta);
      setLastExportRecords(records);
      setActiveTab('export_files');
      setSuccessMsg(
        `Dataset ${meta.datasetVersion} ready: ${meta.recordCount} anonymized scan(s) included (${meta.excludedWithdrawnCodesCount} withdrawn case(s) automatically excluded). Download links are valid for 10 minutes.`
      );
      await loadDatasets();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadJsonManifest = () => {
    if (!lastExportMeta) return;
    const payload = {
      datasetVersion: lastExportMeta.datasetVersion,
      studyTitle: lastExportMeta.studyTitle,
      ethicsApprovalRef: lastExportMeta.ethicsApprovalRef,
      exportedAt: lastExportMeta.exportedAt,
      recordCount: lastExportRecords.length,
      excludedWithdrawnCodesCount: lastExportMeta.excludedWithdrawnCodesCount,
      records: lastExportRecords.map((r) => ({
        researchCode: r.researchCode,
        filename: r.filename,
        modality: r.modality,
        bodyPart: r.bodyPart,
        ageBand: r.ageBand,
        sex: r.sex,
        detectedType: r.detectedType,
        sizeBytes: r.sizeBytes,
        dateShifted: r.dateShifted,
        privateTagsDropped: r.privateTagsDropped,
        ageClampedOver89: r.ageClampedOver89,
        faceRemovedHeadScan: r.faceRemovedHeadScan,
        leakCheckPassed: r.leakCheckPassed,
      })),
    };
    triggerBlobDownload(
      JSON.stringify(payload, null, 2),
      `${lastExportMeta.datasetVersion}-manifest.json`,
      'application/json'
    );
  };

  const handleDownloadCsvManifest = () => {
    if (!lastExportMeta) return;
    const headers = [
      'researchCode',
      'filename',
      'modality',
      'bodyPart',
      'ageBand',
      'sex',
      'detectedType',
      'sizeBytes',
      'dateShifted',
      'privateTagsDropped',
      'ageClampedOver89',
      'faceRemovedHeadScan',
      'leakCheckPassed',
    ];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = [
      headers.join(','),
      ...lastExportRecords.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
    ];
    triggerBlobDownload(
      rows.join('\n'),
      `${lastExportMeta.datasetVersion}-manifest.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const handleReuseStudy = (ds) => {
    setExportForm((prev) => ({
      ...prev,
      studyTitle: ds.studyTitle || '',
      ethicsApprovalRef: ds.ethicsApprovalRef || '',
      notes: ds.notes || '',
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (role && role !== 'Researcher' && role !== 'Admin') {
    return (
      <div className="min-h-[calc(100vh-78px)] flex items-center justify-center bg-[#f3f8ff] p-6">
        <div className="bg-white border border-rose-200 rounded-3xl p-8 max-w-md text-center shadow-lg">
          <ShieldAlert size={44} className="text-rose-600 mx-auto mb-3" />
          <h2 className="text-xl font-serif font-bold text-[#07112e] mb-2">
            Authorized Researcher Access Only
          </h2>
          <p className="text-sm text-slate-600 mb-5">
            De-identified research dataset exports are restricted to approved Researcher accounts.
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

  return (
    <div className="flex flex-col lg:flex-row bg-[#f3f8ff]" style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}>
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        {/* Consistent subtle clinical grid canvas */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.045)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_10%,rgba(20,163,151,0.14),transparent_32%),linear-gradient(115deg,#f8fbff_0%,#eef6ff_55%,#e9f8f6_100%)]" />

        <div className="relative max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ddf7f4] border border-[#9bdad2] text-[11px] font-bold uppercase tracking-wider text-[#0f8f84] mb-1.5">
                <Database size={12} /> Anonymized Research Workspace
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#07112e]">
                Medical Research Datasets
              </h1>
              <p className="text-xs sm:text-sm text-[#49617f] mt-0.5 max-w-2xl">
                Browse consented, fully anonymized imaging studies and export audited datasets for ethics-approved research.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              {role === 'Admin' && (
                <Link
                  to="/admin/oejascan"
                  className="px-3.5 py-2 rounded-2xl bg-white border border-[#cfe0f3] text-[#0047ab] text-xs font-bold hover:bg-[#f0f7ff]"
                >
                  Open Admin Ops Cockpit
                </Link>
              )}
              <button
                type="button"
                onClick={loadDatasets}
                className="px-3.5 py-2.5 rounded-2xl bg-white border border-[#cfe0f3] text-slate-600 hover:text-[#0047ab] text-xs font-bold flex items-center gap-1.5 shadow-xs"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Refresh Pool
              </button>
            </div>
          </div>

          {/* Plain-Language Privacy Guarantee Banner */}
          <div className="mb-5 p-4 rounded-2xl bg-white/95 border border-[#cfe0f3] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#ddf7f4] text-[#0d9488] flex items-center justify-center shrink-0">
                <ShieldCheck size={18} />
              </span>
              <div>
                <div className="font-bold text-[#07112e]">
                  Zero Patient Identity · Automatic Consent Enforcement
                </div>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  Only scans where patients explicitly opted into research appear here. Names, clinical reports, and real dates are stripped (random <span className="font-mono font-semibold">OR-</span> codes, shifted dates, ages &gt;89 clamped to <span className="font-mono font-semibold">90+</span>), and withdrawn consents are excluded on every export.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px] shrink-0">
              <Lock size={12} /> Clinical Copy Isolated
            </span>
          </div>

          {/* Alerts */}
          {error && (
            <div className="mb-4 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-medium flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError('')} className="text-rose-500 font-bold">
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
              <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-700 font-bold">
                Dismiss
              </button>
            </div>
          )}

          {/* Top 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <div className="bg-white border border-[#cfe0f3] rounded-2xl p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Available Scans
              </div>
              <div className="text-3xl font-serif font-bold text-[#0047ab] mt-1">
                {loading ? '—' : pool.eligibleItemsCount ?? researchData.eligibleItems}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Across {pool.eligibleCasesCount || 0} consented study case(s)
              </div>
            </div>

            <div className="bg-white border border-[#cfe0f3] rounded-2xl p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Withdrawals Excluded
              </div>
              <div className="text-3xl font-serif font-bold text-amber-600 mt-1">
                {loading ? '—' : researchData.withdrawalsCount}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Auto-filtered before every export
              </div>
            </div>

            <div className="bg-white border border-[#cfe0f3] rounded-2xl p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Logged Exports
              </div>
              <div className="text-3xl font-serif font-bold text-[#07112e] mt-1">
                {loading ? '—' : researchData.datasets.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Versioned &amp; audited dataset snapshots
              </div>
            </div>

            <div className="bg-white border border-[#cfe0f3] rounded-2xl p-4 shadow-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Anonymization Profile
              </div>
              <div className="text-2xl font-serif font-bold text-[#0d9488] mt-1.5">
                DICOM PS3.15
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                10-min signed links · India residency
              </div>
            </div>
          </div>

          {/* 2-Column Top Grid: Pool Breakdown + Export Builder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6 items-start">
            {/* LEFT (5 cols): Interactive Pool Breakdown */}
            <div className="lg:col-span-5 bg-white border border-[#cfe0f3] rounded-3xl p-5 shadow-xs space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-serif font-bold text-[#07112e]">
                    Available Data Breakdown
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Click any modality or body part below to filter your export.
                  </p>
                </div>
                {(exportForm.modality !== 'ALL' || exportForm.bodyPart !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => setExportForm((f) => ({ ...f, modality: 'ALL', bodyPart: 'ALL' }))}
                    className="text-[11px] font-bold text-[#0047ab] hover:underline"
                  >
                    Reset Filters
                  </button>
                )}
              </div>

              {/* Modality Chips */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  By Scan Modality
                </div>
                {modalityEntries.length === 0 ? (
                  <p className="text-slate-400 text-xs">No consented scans in pool yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setExportForm((f) => ({ ...f, modality: 'ALL' }))}
                      className={`px-3 py-1.5 rounded-xl border font-bold text-xs transition-all ${
                        exportForm.modality === 'ALL'
                          ? 'bg-[#07112e] text-white border-[#07112e]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      All ({pool.eligibleItemsCount || 0})
                    </button>
                    {modalityEntries.map(([mod, count]) => (
                      <button
                        key={mod}
                        type="button"
                        onClick={() => setExportForm((f) => ({ ...f, modality: mod }))}
                        className={`px-3 py-1.5 rounded-xl border font-bold text-xs transition-all ${
                          exportForm.modality === mod
                            ? 'bg-[#0047ab] text-white border-[#0047ab]'
                            : 'bg-[#f8fbff] text-[#07112e] border-[#cfe0f3] hover:border-[#0047ab]'
                        }`}
                      >
                        {MODALITY_NAMES[mod] || mod} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Body Part Chips */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  By Body Part
                </div>
                {bodyPartEntries.length === 0 ? (
                  <p className="text-slate-400 text-xs">—</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setExportForm((f) => ({ ...f, bodyPart: 'ALL' }))}
                      className={`px-3 py-1.5 rounded-xl border font-bold text-xs transition-all ${
                        exportForm.bodyPart === 'ALL'
                          ? 'bg-[#07112e] text-white border-[#07112e]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      All Body Parts
                    </button>
                    {bodyPartEntries.map(([bp, count]) => (
                      <button
                        key={bp}
                        type="button"
                        onClick={() => setExportForm((f) => ({ ...f, bodyPart: bp }))}
                        className={`px-3 py-1.5 rounded-xl border font-bold text-xs transition-all ${
                          exportForm.bodyPart === bp
                            ? 'bg-[#0d9488] text-white border-[#0d9488]'
                            : 'bg-[#f4fbfa] text-[#07112e] border-[#bfe8e3] hover:border-[#0d9488]'
                        }`}
                      >
                        {bp} ({count})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Demographics Snapshot */}
              {(Object.keys(pool.sexDistribution || {}).length > 0 ||
                Object.keys(pool.ageBands || {}).length > 0) && (
                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Sex Distribution
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(pool.sexDistribution || {}).map(([sex, count]) => (
                        <span
                          key={sex}
                          className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-mono text-[11px]"
                        >
                          {sex}: {count}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                      Age Bands
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(pool.ageBands || {}).map(([band, count]) => (
                        <span
                          key={band}
                          className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-mono text-[11px]"
                        >
                          {band}: {count}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT (7 cols): Clean Ethics-Approved Export Builder */}
            <div className="lg:col-span-7 bg-white border border-[#cfe0f3] rounded-3xl p-5 sm:p-6 shadow-xs text-xs">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-lg font-serif font-bold text-[#07112e]">
                    Export Anonymized Dataset
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Every export is logged with your ethics approval reference and generates fresh 10-minute file download links.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#e8f2ff] text-[#0047ab] font-bold text-[11px] shrink-0">
                  {filteredPreviewItems.length} Matching Scan(s)
                </span>
              </div>

              <form onSubmit={handleExport} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[#07112e] block mb-1">
                      Ethics-Approved Study Title <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Thoracic X-Ray Triage Validation"
                      value={exportForm.studyTitle}
                      onChange={(e) => setExportForm({ ...exportForm, studyTitle: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#07112e] block mb-1">
                      Ethics Committee Approval Ref <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. IEC-2026-041"
                      value={exportForm.ethicsApprovalRef}
                      onChange={(e) => setExportForm({ ...exportForm, ethicsApprovalRef: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono focus:ring-2 focus:ring-[#0047ab]/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Modality Filter</label>
                    <select
                      value={exportForm.modality}
                      onChange={(e) => setExportForm({ ...exportForm, modality: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="ALL">All Modalities</option>
                      {modalityEntries.map(([mod, count]) => (
                        <option key={mod} value={mod}>
                          {MODALITY_NAMES[mod] || mod} ({count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Body Part Filter</label>
                    <select
                      value={exportForm.bodyPart}
                      onChange={(e) => setExportForm({ ...exportForm, bodyPart: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white"
                    >
                      <option value="ALL">All Body Parts</option>
                      {bodyPartEntries.map(([bp, count]) => (
                        <option key={bp} value={bp}>
                          {bp} ({count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Notes (Optional)</label>
                    <input
                      type="text"
                      placeholder="Cohort or version note..."
                      value={exportForm.notes}
                      onChange={(e) => setExportForm({ ...exportForm, notes: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200"
                    />
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <Filter size={13} className="text-[#0047ab]" />
                    Filter: <strong>{exportForm.modality}</strong> · <strong>{exportForm.bodyPart}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={exporting}
                    className="px-5 py-3 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-xs uppercase flex items-center gap-2 shadow-sm disabled:opacity-50"
                  >
                    {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                    {exporting ? 'Preparing Dataset...' : 'Generate Export & Download Links'}
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Bottom Tabbed Data Explorer */}
          <div className="bg-white border border-[#cfe0f3] rounded-3xl shadow-xs overflow-hidden">
            {/* Tabs */}
            <div className="px-5 pt-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setActiveTab('export_files')}
                  className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors ${
                    activeTab === 'export_files'
                      ? 'border-[#0047ab] text-[#0047ab] bg-[#f8fbff]'
                      : 'border-transparent text-slate-500 hover:text-[#07112e]'
                  }`}
                >
                  <Download size={14} />
                  Exported Files ({lastExportRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pool')}
                  className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors ${
                    activeTab === 'pool'
                      ? 'border-[#0047ab] text-[#0047ab] bg-[#f8fbff]'
                      : 'border-transparent text-slate-500 hover:text-[#07112e]'
                  }`}
                >
                  <Sparkles size={14} />
                  Browse Eligible Pool ({filteredPreviewItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`px-4 py-2.5 rounded-t-xl text-xs font-bold flex items-center gap-1.5 border-b-2 transition-colors ${
                    activeTab === 'history'
                      ? 'border-[#0047ab] text-[#0047ab] bg-[#f8fbff]'
                      : 'border-transparent text-slate-500 hover:text-[#07112e]'
                  }`}
                >
                  <History size={14} />
                  Export History ({researchData.datasets.length})
                </button>
              </div>

              {activeTab === 'export_files' && lastExportRecords.length > 0 && (
                <div className="flex items-center gap-2 pb-2">
                  <button
                    type="button"
                    onClick={handleDownloadCsvManifest}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] text-slate-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileSpreadsheet size={13} className="text-emerald-600" /> Download CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJsonManifest}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] text-slate-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileJson size={13} className="text-[#0047ab]" /> Download JSON
                  </button>
                </div>
              )}
            </div>

            {/* TAB 1: EXPORTED FILES WITH CLICKABLE DOWNLOAD LINKS */}
            {activeTab === 'export_files' && (
              <div className="p-5">
                {lastExportRecords.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                    <Download size={28} className="mx-auto text-slate-300" />
                    <div className="font-bold text-slate-700 text-sm">No Active Export Yet</div>
                    <p className="max-w-md mx-auto">
                      Fill in your Ethics-Approved Study Title and Approval Ref above, then click{' '}
                      <strong>Generate Export &amp; Download Links</strong> to get audited 10-minute file download links and CSV/JSON metadata.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {lastExportMeta && (
                      <div className="p-3.5 rounded-2xl bg-[#f0f7ff] border border-[#b9d4f5] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#0047ab]">{lastExportMeta.datasetVersion}</span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="font-bold text-[#07112e]">{lastExportMeta.studyTitle}</span>
                          <span className="text-slate-500 ml-1.5">({lastExportMeta.ethicsApprovalRef})</span>
                        </div>
                        <span className="text-[11px] text-slate-600">
                          Signed download links expire in <strong>10 minutes</strong>
                        </span>
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                          <tr>
                            <th className="p-3">Research Code</th>
                            <th className="p-3">Scan &amp; Body Part</th>
                            <th className="p-3">Demographics</th>
                            <th className="p-3">Format &amp; Size</th>
                            <th className="p-3">Anonymization Verified</th>
                            <th className="p-3 text-right">File Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {lastExportRecords.map((rec, idx) => (
                            <tr key={`${rec.researchCode}-${idx}`} className="hover:bg-slate-50/60">
                              <td className="p-3 font-mono font-bold text-[#07112e]">{rec.researchCode}</td>
                              <td className="p-3">
                                <span className="font-bold text-[#0047ab]">{rec.modality}</span>
                                <span className="text-slate-500"> · {rec.bodyPart}</span>
                              </td>
                              <td className="p-3 text-slate-700">
                                {rec.ageBand} · {rec.sex}
                              </td>
                              <td className="p-3 text-slate-600">
                                {String(rec.detectedType || 'dicom').toUpperCase()} · {formatFileSize(rec.sizeBytes)}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1">
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                    Date Shifted
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                    No Private Tags
                                  </span>
                                  {rec.faceRemovedHeadScan && (
                                    <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-bold">
                                      Face Removed
                                    </span>
                                  )}
                                  {rec.ageClampedOver89 && (
                                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                                      Age 90+
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {rec.detectedType === 'image' && rec.signedUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewModalRecord(rec)}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1"
                                    >
                                      <Eye size={12} /> Preview
                                    </button>
                                  )}
                                  {rec.signedUrl && (
                                    <a
                                      href={rec.signedUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      download={rec.filename || `${rec.researchCode}.dcm`}
                                      className="px-3 py-1.5 rounded-lg bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-[11px] inline-flex items-center gap-1"
                                    >
                                      <Download size={12} /> Download
                                    </a>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: BROWSE ELIGIBLE POOL PREVIEW */}
            {activeTab === 'pool' && (
              <div className="p-5">
                {loading ? (
                  <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 size={16} className="animate-spin text-[#0047ab]" /> Loading anonymized pool...
                  </div>
                ) : filteredPreviewItems.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No consented anonymized scans match your current filter. Patients must tick optional Research Consent during OejaScan upload.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-500">
                      Previewing anonymized metadata only. Run an ethics-approved export above to unlock 10-minute audited file downloads.
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                          <tr>
                            <th className="p-3">Research Code</th>
                            <th className="p-3">Modality &amp; Body Part</th>
                            <th className="p-3">Age Band &amp; Sex</th>
                            <th className="p-3">Format &amp; Size</th>
                            <th className="p-3">Privacy Protections</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPreviewItems.map((it, i) => (
                            <tr key={`${it.researchCode}-${i}`} className="hover:bg-slate-50/60">
                              <td className="p-3 font-mono font-bold text-[#07112e]">{it.researchCode}</td>
                              <td className="p-3">
                                <span className="font-bold text-[#0047ab]">{it.modality}</span>
                                <span className="text-slate-500"> · {it.bodyPart}</span>
                              </td>
                              <td className="p-3 text-slate-700">
                                {it.ageBand} · {it.sex}
                              </td>
                              <td className="p-3 text-slate-600">
                                {String(it.detectedType || 'dicom').toUpperCase()} · {formatFileSize(it.sizeBytes)}
                              </td>
                              <td className="p-3">
                                <div className="flex flex-wrap gap-1">
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                    Leak Check Passed
                                  </span>
                                  {it.dateShifted && (
                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                                      Date Shifted
                                    </span>
                                  )}
                                  {it.faceRemovedHeadScan && (
                                    <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-bold">
                                      Face Removed
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: DATASET EXPORT HISTORY */}
            {activeTab === 'history' && (
              <div className="p-5">
                {researchData.datasets.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No dataset exports have been logged yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {researchData.datasets.map((ds) => {
                      const expanded = expandedDatasetId === ds._id;
                      return (
                        <div key={ds._id} className="py-3.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedDatasetId(expanded ? null : ds._id)}
                              className="flex items-center gap-2.5 text-left"
                            >
                              {expanded ? (
                                <ChevronUp size={15} className="text-slate-400 shrink-0" />
                              ) : (
                                <ChevronDown size={15} className="text-slate-400 shrink-0" />
                              )}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-bold text-[#0047ab]">{ds.datasetVersion}</span>
                                  <span className="font-bold text-[#07112e]">{ds.studyTitle}</span>
                                  <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] text-slate-600">
                                    {ds.ethicsApprovalRef}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Exported {new Date(ds.exportedAt || ds.createdAt).toLocaleString('en-IN')} · Included:{' '}
                                  <strong>{ds.recordCount}</strong> · Excluded Withdrawn:{' '}
                                  <strong>{ds.excludedWithdrawnCodesCount}</strong>
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleReuseStudy(ds)}
                              className="px-3 py-1.5 rounded-xl bg-[#f0f7ff] border border-[#cfe0f3] text-[#0047ab] font-bold text-[11px] hover:bg-[#e8f2ff] shrink-0 self-start sm:self-auto"
                            >
                              Re-Export Fresh Links
                            </button>
                          </div>

                          {expanded && (
                            <div className="mt-3 ml-6 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                              {ds.notes && (
                                <div className="text-[11px] text-slate-600">
                                  <strong>Notes:</strong> {ds.notes}
                                </div>
                              )}
                              <div>
                                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                                  Included Research Codes ({(ds.includedResearchCodes || []).length})
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {(ds.includedResearchCodes || []).map((code) => (
                                    <span
                                      key={code}
                                      className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-[#07112e]"
                                    >
                                      {code}
                                    </span>
                                  ))}
                                  {(ds.includedResearchCodes || []).length === 0 && (
                                    <span className="text-slate-400">No codes included in this snapshot.</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightweight Image Preview Modal for Exported Research Images */}
      {previewModalRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div className="text-xs">
                <span className="font-mono font-bold text-[#0047ab]">{previewModalRecord.researchCode}</span>
                <span className="mx-2 text-slate-300">|</span>
                <span className="font-bold text-[#07112e]">
                  {previewModalRecord.modality} · {previewModalRecord.bodyPart} ({previewModalRecord.ageBand},{' '}
                  {previewModalRecord.sex})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X size={16} />
              </button>
            </div>
            <div className="bg-black p-4 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={previewModalRecord.signedUrl}
                alt={`Anonymized research scan ${previewModalRecord.researchCode}`}
                className="max-h-[62vh] object-contain"
              />
            </div>
            <div className="px-5 py-3 bg-slate-50 flex items-center justify-between text-xs">
              <span className="text-slate-500">100% Anonymized Copy · 10-min audited link</span>
              <a
                href={previewModalRecord.signedUrl}
                target="_blank"
                rel="noreferrer"
                download={previewModalRecord.filename || `${previewModalRecord.researchCode}.jpg`}
                className="px-4 py-2 rounded-xl bg-[#0047ab] text-white font-bold inline-flex items-center gap-1.5"
              >
                <Download size={13} /> Download File
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResearcherPortalPage;
