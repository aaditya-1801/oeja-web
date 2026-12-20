import { useLiveRevision } from '../../services/useLiveRevision';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import {
  activateVaultPlan,
  approveAbdmM3Fetch,
  createVaultPlanOrder,
  createVaultShareLink,
  deleteVaultRecord,
  downloadVaultRecord,
  exportVaultArchiveBlob,
  getAbdmStatus,
  getPatientFamilyAccess,
  getVaultAccess,
  getVaultAuditLogs,
  getVaultEmergencyCard,
  getVaultLabTrends,
  getVaultOverview,
  getVaultRecords,
  getVaultShareLinks,
  grantPatientFamilyAccess,
  registerRecordWithAbdmM2,
  requestAbdmM3Fetch,
  respondVaultAccess,
  revokePatientFamilyAccess,
  revokeVaultAccess,
  revokeVaultShareLink,
  simulateAbdmM2Share,
  simulateVaultGracePeriod,
  startAbhaLinkM1,
  triggerVaultRecordOcr,
  updateAbhaAutoSharePrefs,
  updateVaultConsent,
  uploadVaultRecord,
  verifyAbhaLinkM1,
} from '../../services/vault.service';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  FolderLock,
  HeartPulse,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';

const RECORD_TYPES = ['Report', 'Prescription', 'Lab', 'Discharge', 'Bill', 'Photo'];
const RECORD_SOURCES = ['upload', 'scan', 'care', 'rekha', 'partner', 'abdm'];
const SOURCE_LABELS = {
  upload: 'Patient Upload',
  scan: 'OejaScan',
  care: 'OejaCare',
  rekha: 'OejaRekha',
  partner: 'Partner Lab',
  abdm: 'ABDM Hospital',
};

const ABHA_BADGE = {
  registered: { label: 'ABHA M2 Registered', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  shared: { label: 'Shared via ABHA M2', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  fetched: { label: 'Fetched via ABHA M3', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  paused: { label: 'ABHA Paused', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  not_applicable: { label: 'Vault Only', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  private: { label: 'Private (Vault)', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
};

const formatBytes = (bytes = 0) => {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export default function PatientVault() {
  const [activeTab, setActiveTab] = useState('cabinet');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Overview, records, family switcher
  const [overview, setOverview] = useState(null);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [records, setRecords] = useState([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedOcrId, setExpandedOcrId] = useState('');
  const [labTrends, setLabTrends] = useState([]);

  // Upload form
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadType, setUploadType] = useState('Lab');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadTags, setUploadTags] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');

  // Sharing & Audit state
  const [selectedRecordIds, setSelectedRecordIds] = useState([]);
  const [shareExpiryHours, setShareExpiryHours] = useState(24);
  const [shareMaxOpens, setShareMaxOpens] = useState(5);
  const [shareLabel, setShareLabel] = useState('');
  const [shareAllowedPhone, setShareAllowedPhone] = useState('');
  const [latestShareUrl, setLatestShareUrl] = useState('');
  const [shareLinks, setShareLinks] = useState([]);
  const [doctorAccess, setDoctorAccess] = useState({ requests: [], grants: [] });
  const [familyAccess, setFamilyAccess] = useState([]);
  const [familyEmail, setFamilyEmail] = useState('');
  const [familyPerms, setFamilyPerms] = useState({ canView: true, canBook: false, canTrack: false });
  const [auditLogs, setAuditLogs] = useState([]);

  // ABHA / ABDM M1, M2, M3 state
  const [abdmData, setAbdmData] = useState(null);
  const [abhaNumberInput, setAbhaNumberInput] = useState('');
  const [abhaAddressInput, setAbhaAddressInput] = useState('');
  const [m1Pending, setM1Pending] = useState(null);
  const [m1Otp, setM1Otp] = useState('');
  const [m3HospitalName, setM3HospitalName] = useState('AIIMS New Delhi (ABDM Sandbox)');
  const [m3HiTypes, setM3HiTypes] = useState(['DiagnosticReport', 'Prescription', 'DischargeSummary']);

  // Emergency Card Modal
  const [emergencyCard, setEmergencyCard] = useState(null);

  const isViewingOwnVault = useMemo(() => {
    if (!overview?.patient?._id || !selectedPatientId) return true;
    return String(selectedPatientId) === String(overview.patient._id);
  }, [overview, selectedPatientId]);

  const loadRecordsAndTrends = useCallback(async (targetPatientId, filters = {}) => {
    const [recRes, trendRes] = await Promise.all([
      getVaultRecords({
        ...(targetPatientId ? { patientId: targetPatientId } : {}),
        ...(filters.type ? { type: filters.type } : {}),
        ...(filters.source ? { source: filters.source } : {}),
        ...(filters.q ? { q: filters.q } : {}),
      }),
      getVaultLabTrends(targetPatientId).catch(() => ({ trends: [] })),
    ]);
    setRecords(recRes.records || []);
    setLabTrends(trendRes.trends || []);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ov = await getVaultOverview();
      setOverview(ov);
      const targetId = selectedPatientId || ov.patient?._id || '';
      if (!selectedPatientId && ov.patient?._id) {
        setSelectedPatientId(ov.patient._id);
      }

      await Promise.all([
        loadRecordsAndTrends(targetId, {
          type: typeFilter,
          source: sourceFilter,
          q: searchQuery,
        }),
        getVaultShareLinks().then((r) => setShareLinks(r.links || [])).catch(() => {}),
        getVaultAccess().then((r) => setDoctorAccess(r)).catch(() => {}),
        getPatientFamilyAccess().then((r) => setFamilyAccess(r.access || [])).catch(() => {}),
        getVaultAuditLogs(40).then((r) => setAuditLogs(r.logs || [])).catch(() => {}),
        getAbdmStatus().then((r) => setAbdmData(r)).catch(() => {}),
      ]);
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load Oeja Vault.');
    } finally {
      setLoading(false);
    }
  }, [loadRecordsAndTrends, searchQuery, selectedPatientId, sourceFilter, typeFilter]);

  const liveRevision = useLiveRevision('records family');
  useEffect(() => {
    loadAll();
  }, [loadAll, liveRevision]);

  const flash = (msg) => {
    setError('');
    setSuccess(msg);
  };

  const handleToggleConsent = async (purpose, granted) => {
    try {
      setBusy(`consent-${purpose}`);
      setError('');
      await updateVaultConsent({ purpose, granted, language: 'en' });
      flash(`Consent "${purpose}" ${granted ? 'granted' : 'withdrawn'}.`);
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to update consent.');
    } finally {
      setBusy('');
    }
  };

  const handleActivatePlan = async (planCode) => {
    try {
      setBusy(`plan-${planCode}`);
      setError('');
      const order = await createVaultPlanOrder(planCode);
      await activateVaultPlan({
        planCode,
        razorpayOrderId: order.orderId,
        razorpayPaymentId: `vault_pay_${Date.now()}`,
      });
      flash(`Activated ${order.planName} (₹${order.amountInr}/month) with 60-day grace protection.`);
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to activate family plan.');
    } finally {
      setBusy('');
    }
  };

  const handleSimulateGrace = async () => {
    try {
      setBusy('sim-grace');
      await simulateVaultGracePeriod(42);
      flash('Simulated 60-day grace mode (42 days remaining). Vault is now read-only until renewal.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to simulate grace mode.');
    } finally {
      setBusy('');
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      setError('Select a PDF, JPEG, or PNG file first.');
      return;
    }
    try {
      setBusy('upload');
      setError('');
      const res = await uploadVaultRecord(uploadFile, uploadType, {
        title: uploadTitle || uploadFile.name,
        notes: uploadNotes,
        tags: uploadTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setUploadFile(null);
      setUploadTitle('');
      setUploadTags('');
      setUploadNotes('');
      const dupNote = res.duplicateWarning
        ? ` Note: matches previously uploaded "${res.duplicateWarning.existingTitle}".`
        : '';
      flash(`Record saved privately in Oeja Vault.${uploadType === 'Lab' ? ' Local OCR queued!' : ''}${dupNote}`);
      await loadAll();
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === 'VAULT_CONSENT_REQUIRED' || code === 'VAULT_PLAN_REQUIRED' || code === 'VAULT_GRACE_READ_ONLY') {
        setActiveTab('plans');
      }
      setError(err.response?.data?.message || err.message || 'Upload failed.');
    } finally {
      setBusy('');
    }
  };

  const handleOpenFile = async (recordId, inline = false) => {
    try {
      setBusy(`open-${recordId}`);
      setError('');
      const url = await downloadVaultRecord(recordId, {
        patientId: isViewingOwnVault ? undefined : selectedPatientId,
        inline,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setError(e.response?.data?.message || 'Could not generate 5-minute file link.');
    } finally {
      setBusy('');
    }
  };

  const handleRunOcr = async (recordId) => {
    try {
      setBusy(`ocr-${recordId}`);
      await triggerVaultRecordOcr(recordId);
      setExpandedOcrId(recordId);
      flash('Local Lab OCR extraction completed.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'OCR extraction failed.');
    } finally {
      setBusy('');
    }
  };

  const handleDeleteRecord = async (recordId) => {
    if (!window.confirm('Permanently delete this Vault record?')) return;
    try {
      setBusy(`del-${recordId}`);
      await deleteVaultRecord(recordId);
      flash('Vault record deleted.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to delete record.');
    } finally {
      setBusy('');
    }
  };

  const handleExportZip = async () => {
    try {
      setBusy('export-zip');
      const blob = await exportVaultArchiveBlob(isViewingOwnVault ? undefined : selectedPatientId);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `OejaVault-Export-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      flash('Vault ZIP archive downloaded.');
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to export ZIP archive.');
    } finally {
      setBusy('');
    }
  };

  const handleOpenEmergencyCard = async () => {
    try {
      setBusy('emergency-card');
      const res = await getVaultEmergencyCard(isViewingOwnVault ? undefined : selectedPatientId);
      setEmergencyCard(res.card);
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load emergency summary card.');
    } finally {
      setBusy('');
    }
  };

  const handleCreateShareLink = async (e) => {
    e.preventDefault();
    if (!selectedRecordIds.length) {
      setError('Select at least one record from the Record Cabinet tab to create a share link.');
      return;
    }
    try {
      setBusy('create-share');
      const res = await createVaultShareLink({
        recordIds: selectedRecordIds,
        expiresInHours: Number(shareExpiryHours),
        maxOpens: Number(shareMaxOpens),
        label: shareLabel,
        allowedPhone: shareAllowedPhone,
      });
      setLatestShareUrl(res.shareUrl);
      setShareLabel('');
      setShareAllowedPhone('');
      flash('OTP-protected share link created!');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create share link.');
    } finally {
      setBusy('');
    }
  };

  const handleRevokeShareLink = async (id) => {
    try {
      setBusy(`rev-link-${id}`);
      await revokeVaultShareLink(id);
      flash('Share link revoked immediately.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to revoke share link.');
    } finally {
      setBusy('');
    }
  };

  const handleRespondDoctorRequest = async (reqItem, decision) => {
    try {
      setBusy(`doc-${reqItem._id}`);
      await respondVaultAccess(reqItem._id, { decision });
      flash(`Doctor access request ${decision === 'approve' ? 'approved' : 'denied'}.`);
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to respond to doctor request.');
    } finally {
      setBusy('');
    }
  };

  const handleRevokeDoctorGrant = async (grantId) => {
    try {
      setBusy(`rev-doc-${grantId}`);
      await revokeVaultAccess(grantId);
      flash('Doctor access revoked.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to revoke doctor access.');
    } finally {
      setBusy('');
    }
  };

  const handleGrantFamily = async (e) => {
    e.preventDefault();
    if (!familyEmail.trim()) return;
    try {
      setBusy('grant-family');
      await grantPatientFamilyAccess({
        email: familyEmail.trim(),
        ...familyPerms,
      });
      setFamilyEmail('');
      flash('Family access updated (can_view / booking / tracking).');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to grant family access.');
    } finally {
      setBusy('');
    }
  };

  const handleRevokeFamily = async (accessId) => {
    try {
      setBusy(`rev-fam-${accessId}`);
      await revokePatientFamilyAccess(accessId);
      flash('Family access revoked.');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to revoke family access.');
    } finally {
      setBusy('');
    }
  };

  // ABHA M1 / M2 / M3 Handlers
  const handleStartM1 = async (e) => {
    e.preventDefault();
    try {
      setBusy('m1-init');
      const res = await startAbhaLinkM1({
        abhaNumber: abhaNumberInput,
        abhaAddress: abhaAddressInput,
      });
      setM1Pending(res);
      flash(
        res.devOtp
          ? `ABHA M1 OTP sent (${res.mode} mode). Local test OTP: ${res.devOtp}`
          : 'ABHA M1 OTP sent to your ABHA-registered mobile.'
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to start ABHA M1 link.');
    } finally {
      setBusy('');
    }
  };

  const handleVerifyM1 = async (e) => {
    e.preventDefault();
    if (!m1Pending?.requestId) return;
    try {
      setBusy('m1-verify');
      const res = await verifyAbhaLinkM1({
        requestId: m1Pending.requestId,
        otp: m1Otp,
      });
      setM1Pending(null);
      setM1Otp('');
      flash(`ABHA linked and verified (${res.abhaAddress})!`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'ABHA OTP verification failed.');
    } finally {
      setBusy('');
    }
  };

  const handleRegisterRecordM2 = async (recordId) => {
    try {
      setBusy(`m2-reg-${recordId}`);
      await registerRecordWithAbdmM2(recordId);
      flash('Record registered with ABDM (M2 CareContext).');
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to register record with ABDM.');
    } finally {
      setBusy('');
    }
  };

  const handleSimulateM2Share = async () => {
    try {
      setBusy('m2-share');
      const res = await simulateAbdmM2Share({
        requestingHospital: 'Max Super Speciality Hospital (ABDM Sandbox HIU)',
      });
      flash(
        `Shared ${res.sharedCount} encrypted FHIR record(s) using ${res.encryption} to ${res.requestingHospital}.`
      );
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to share records via ABDM M2.');
    } finally {
      setBusy('');
    }
  };

  const handleRequestM3Fetch = async (e) => {
    e.preventDefault();
    try {
      setBusy('m3-init');
      const res = await requestAbdmM3Fetch({
        hiTypes: m3HiTypes,
        remoteHipName: m3HospitalName,
      });
      flash(res.message || 'ABDM M3 fetch request initiated.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to request ABDM M3 fetch.');
    } finally {
      setBusy('');
    }
  };

  const handleApproveM3Fetch = async (requestId) => {
    try {
      setBusy(`m3-approve-${requestId}`);
      const res = await approveAbdmM3Fetch(requestId);
      flash(
        `Decrypted and saved ${res.fetchedCount} hospital record(s) into your Oeja Vault (source: abdm)!`
      );
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to complete ABDM M3 fetch.');
    } finally {
      setBusy('');
    }
  };

  const handleToggleAutoShareType = async (type) => {
    const current = abdmData?.abha?.autoShareTypes || [];
    const next = current.includes(type)
      ? current.filter((t) => t !== type)
      : [...current, type];
    try {
      setBusy(`pref-${type}`);
      await updateAbhaAutoSharePrefs(next);
      await loadAll();
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to update ABHA share types.');
    } finally {
      setBusy('');
    }
  };

  const plan = overview?.plan;
  const consents = overview?.consents;
  const vaultKeepGranted = Boolean(consents?.vault_keep?.granted);
  const abhaShareGranted = Boolean(consents?.abha_share?.granted);

  return (
    <div className="flex min-h-[calc(100vh-64px)] bg-[#f3f8ff]">
      <Sidebar />

      <main className="mx-auto w-full max-w-6xl p-5 md:p-8">
        {/* Top Command Header */}
        <section
          className="relative overflow-hidden rounded-3xl p-6 text-white shadow-lg md:p-8"
          style={{ background: 'linear-gradient(135deg, #10265f 0%, #0d3272 55%, #07112e 100%)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-300/30 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-sky-200">
                <FolderLock className="h-3.5 w-3.5 text-[#14a397]" />
                Oeja Vault v2 · Private Family Record Cabinet &amp; ABHA
              </span>
              <h1
                className="mt-3 text-3xl font-bold md:text-4xl"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Your Family&apos;s Private Health Vault
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-sky-100/80">
                Reports, prescriptions, lab results, discharge papers, bills and visit photos in one
                encrypted cabinet — protected by 5-minute private links, local Lab OCR, and ABDM M1–M3.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {overview?.accessiblePatients?.length > 1 && (
                <select
                  aria-label="Switch Family Vault"
                  value={selectedPatientId}
                  onChange={(e) => setSelectedPatientId(e.target.value)}
                  className="rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white outline-none"
                >
                  {overview.accessiblePatients.map((p) => (
                    <option key={p._id} value={p._id} className="text-slate-900">
                      {p.isSelf ? `My Vault (${p.name})` : `Family Vault: ${p.name}`}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleOpenEmergencyCard}
                disabled={busy === 'emergency-card'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/40 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/30"
              >
                <HeartPulse className="h-3.5 w-3.5" />
                Emergency Card
              </button>

              <button
                type="button"
                onClick={handleExportZip}
                disabled={busy === 'export-zip' || !plan?.canRead}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export ZIP
              </button>
            </div>
          </div>

          {/* Status Pills */}
          <div className="mt-5 flex flex-wrap gap-2.5 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                plan?.status === 'active'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : plan?.isGrace
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'bg-rose-500/25 text-rose-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {plan?.status === 'active'
                ? `${plan.plan?.name} (₹${plan.plan?.priceInr}/mo · ${plan.daysRemaining}d left)`
                : plan?.isGrace
                  ? `60-Day Grace Period (${plan.graceDaysRemaining}d left · Read-Only)`
                  : 'No Active Family Plan'}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold text-sky-100">
              <Lock className="h-3.5 w-3.5 text-[#14a397]" />
              Storage: {formatBytes(plan?.usedBytes)} ({plan?.recordCount || 0} files) ·{' '}
              {overview?.storageBackend === 'local' ? 'Local Signed Vault' : 'Private S3/MinIO'}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold text-sky-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              ABHA:{' '}
              {overview?.patient?.abhaVerified
                ? `${overview.patient.abhaAddress} (${abdmData?.config?.mode || 'mock'})`
                : 'Not Linked (M1)'}
            </span>
          </div>
        </section>

        {/* Grace Period Banner */}
        {plan?.isGrace && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600" />
              <span>
                <b>60-Day Grace Period Active ({plan.graceDaysRemaining} days remaining):</b> Your
                files are safe to view, download, and export as ZIP. Renew your ₹199 or ₹499 family
                plan to upload new records.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
            >
              Renew Plan
            </button>
          </div>
        )}

        {/* Alerts */}
        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="mt-6 flex flex-wrap gap-2 border-b border-[#cfe0f3] pb-3">
          {[
            { id: 'cabinet', label: `Record Cabinet (${records.length})`, icon: FileText },
            { id: 'sharing', label: 'Sharing, Family & Audit', icon: Share2 },
            { id: 'abha', label: 'ABHA / ABDM (M1–M3)', icon: Sparkles },
            { id: 'plans', label: 'Family Plans & Consents', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#0047ab] text-white shadow-sm'
                    : 'bg-white text-[#49617f] hover:bg-[#e8f2ff] hover:text-[#10265f]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-[#0047ab]" />
          </div>
        ) : (
          <>
            {/* ════════════════ TAB 1: RECORD CABINET ════════════════ */}
            {activeTab === 'cabinet' && (
              <div className="mt-6 space-y-6">
                {/* Quick Onboarding Gate if consent or plan missing */}
                {isViewingOwnVault && (!vaultKeepGranted || !plan?.canWrite) && (
                  <div className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
                    <h2 className="text-base font-bold text-[#10265f]">
                      Complete 2 Quick Steps to Start Uploading to Oeja Vault
                    </h2>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {!vaultKeepGranted && (
                        <button
                          type="button"
                          disabled={busy === 'consent-vault_keep'}
                          onClick={() => handleToggleConsent('vault_keep', true)}
                          className="rounded-xl bg-[#14a397] px-4 py-2 text-xs font-bold text-white hover:bg-[#0f8f84]"
                        >
                          1. Grant vault_keep Consent
                        </button>
                      )}
                      {!plan?.canWrite && (
                        <>
                          <button
                            type="button"
                            disabled={busy === 'plan-family_199'}
                            onClick={() => handleActivatePlan('family_199')}
                            className="rounded-xl bg-[#0047ab] px-4 py-2 text-xs font-bold text-white hover:bg-[#003a8c]"
                          >
                            2. Activate Family Basic (₹199/mo)
                          </button>
                          <button
                            type="button"
                            disabled={busy === 'plan-family_499'}
                            onClick={() => handleActivatePlan('family_499')}
                            className="rounded-xl border border-[#0047ab] bg-blue-50 px-4 py-2 text-xs font-bold text-[#0047ab] hover:bg-blue-100"
                          >
                            Or Family Plus (₹499/mo)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Upload Form (own vault only) */}
                {isViewingOwnVault && (
                  <form
                    onSubmit={handleUpload}
                    className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 text-lg font-bold text-[#10265f]">
                        <Upload className="h-5 w-5 text-[#0047ab]" />
                        Upload Private Record
                      </h2>
                      <span className="text-xs text-slate-500">
                        PDF, JPEG, PNG · Max 15 MB · Auto-OCR on Lab reports
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                          Record Type
                        </label>
                        <select
                          value={uploadType}
                          onChange={(e) => setUploadType(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                        >
                          {RECORD_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                          Title
                        </label>
                        <input
                          type="text"
                          value={uploadTitle}
                          onChange={(e) => setUploadTitle(e.target.value)}
                          placeholder="e.g., Annual Blood Panel"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                          Tags (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={uploadTags}
                          onChange={(e) => setUploadTags(e.target.value)}
                          placeholder="Diabetes, Annual"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                          File
                        </label>
                        <input
                          type="file"
                          accept=".pdf,image/jpeg,image/png"
                          onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <input
                        type="text"
                        value={uploadNotes}
                        onChange={(e) => setUploadNotes(e.target.value)}
                        placeholder="Optional notes (doctor name, hospital, visit summary)…"
                        className="min-w-[240px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy === 'upload' || !uploadFile}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0047ab] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#003a8c] disabled:opacity-50"
                      >
                        {busy === 'upload' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                        Save to Private Vault
                      </button>
                    </div>
                  </form>
                )}

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#cfe0f3] bg-white p-4">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by title, notes, or tag…"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <option value="">All Types</option>
                    {RECORD_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <option value="">All Sources</option>
                    {RECORD_SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {SOURCE_LABELS[s]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={loadAll}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </button>
                  {selectedRecordIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('sharing')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#14a397] px-3.5 py-2 text-xs font-bold text-white"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share {selectedRecordIds.length} Selected
                    </button>
                  )}
                </div>

                {/* Records List */}
                <div className="space-y-3">
                  {records.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#b6cee8] bg-white p-10 text-center text-sm text-slate-500">
                      No Vault records match your current filter. Upload a document above or fetch
                      records from ABHA (M3).
                    </div>
                  ) : (
                    records.map((rec) => {
                      const abhaInfo =
                        ABHA_BADGE[rec.abhaSync?.status || 'private'] || ABHA_BADGE.private;
                      const labValues = rec.extractedValues?.values || [];
                      const isSelected = selectedRecordIds.includes(rec._id);
                      const showOcrDrawer = expandedOcrId === rec._id;

                      return (
                        <article
                          key={rec._id}
                          className="rounded-2xl border border-[#cfe0f3] bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              {isViewingOwnVault && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() =>
                                    setSelectedRecordIds((prev) =>
                                      prev.includes(rec._id)
                                        ? prev.filter((id) => id !== rec._id)
                                        : [...prev, rec._id]
                                    )
                                  }
                                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0047ab]"
                                />
                              )}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-base font-bold text-[#10265f]">
                                    {rec.title || rec.type}
                                  </h3>
                                  <span className="rounded-full bg-[#e8f2ff] px-2.5 py-0.5 text-[11px] font-bold text-[#0047ab]">
                                    {rec.type}
                                  </span>
                                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                    {SOURCE_LABELS[rec.source] || rec.source}
                                  </span>
                                  <span
                                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${abhaInfo.cls}`}
                                  >
                                    {abhaInfo.label}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs text-slate-500">
                                  {new Date(rec.createdAt).toLocaleString()} ·{' '}
                                  {formatBytes(rec.fileSize)}
                                  {rec.notes ? ` · ${rec.notes}` : ''}
                                </p>
                                {rec.tags?.length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {rec.tags.map((tag) => (
                                      <span
                                        key={tag}
                                        className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                                      >
                                        #{tag}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busy === `open-${rec._id}`}
                                onClick={() => handleOpenFile(rec._id, true)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#0047ab] px-3 py-1.5 text-xs font-semibold text-[#0047ab] hover:bg-blue-50"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View (5m)
                              </button>
                              <button
                                type="button"
                                disabled={busy === `open-${rec._id}`}
                                onClick={() => handleOpenFile(rec._id, false)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0047ab] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#003a8c]"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download
                              </button>
                              {rec.type === 'Lab' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedOcrId(showOcrDrawer ? '' : rec._id)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                                >
                                  <Activity className="h-3.5 w-3.5" />
                                  Lab Values ({labValues.length})
                                </button>
                              )}
                              {isViewingOwnVault &&
                                rec.source !== 'rekha' &&
                                rec.source !== 'abdm' &&
                                overview?.patient?.abhaVerified &&
                                rec.abhaSync?.status !== 'registered' &&
                                rec.abhaSync?.status !== 'shared' && (
                                  <button
                                    type="button"
                                    disabled={busy === `m2-reg-${rec._id}`}
                                    onClick={() => handleRegisterRecordM2(rec._id)}
                                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                                  >
                                    Register ABHA M2
                                  </button>
                                )}
                              {isViewingOwnVault && (
                                <button
                                  type="button"
                                  disabled={busy === `del-${rec._id}`}
                                  onClick={() => handleDeleteRecord(rec._id)}
                                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                                  title="Delete record"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Lab OCR Values Drawer */}
                          {showOcrDrawer && (
                            <div className="mt-4 rounded-xl border border-teal-100 bg-[#f7fcfb] p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold uppercase tracking-wider text-teal-800">
                                    Local Lab OCR ({rec.ocrStatus})
                                  </p>
                                  <p className="text-xs text-slate-600">
                                    {rec.extractedValues?.summary ||
                                      'Click Re-run Local OCR to extract biomarker values from this file.'}
                                  </p>
                                </div>
                                {isViewingOwnVault && (
                                  <button
                                    type="button"
                                    disabled={busy === `ocr-${rec._id}`}
                                    onClick={() => handleRunOcr(rec._id)}
                                    className="rounded-lg bg-[#14a397] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0f8f84]"
                                  >
                                    {busy === `ocr-${rec._id}` ? 'Extracting…' : 'Re-run Local OCR'}
                                  </button>
                                )}
                              </div>

                              {labValues.length > 0 && (
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                                  {labValues.map((v) => (
                                    <div
                                      key={v.key}
                                      className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="font-bold text-[#10265f]">{v.name}</span>
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                            v.flag === 'high' || v.flag === 'low'
                                              ? 'bg-rose-100 text-rose-700'
                                              : 'bg-emerald-100 text-emerald-700'
                                          }`}
                                        >
                                          {v.flag}
                                        </span>
                                      </div>
                                      <p className="mt-1 text-base font-bold text-slate-900">
                                        {v.value}{' '}
                                        <span className="text-xs font-normal text-slate-500">
                                          {v.unit}
                                        </span>
                                      </p>
                                      <p className="text-[11px] text-slate-400">
                                        Ref: {v.referenceRange}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>

                {/* Lab Trends Summary */}
                {labTrends.length > 0 && (
                  <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-[#10265f]">
                      <Activity className="h-5 w-5 text-[#14a397]" />
                      Lab Value Trends Across Reports
                    </h2>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {labTrends.map((series) => {
                        const latest = series.points[series.points.length - 1];
                        return (
                          <div
                            key={series.key}
                            className="rounded-xl border border-slate-200 bg-[#f8fbff] p-4"
                          >
                            <p className="text-xs font-bold text-[#10265f]">{series.name}</p>
                            <p className="mt-1 text-2xl font-bold text-[#0047ab]">
                              {latest.value}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                {series.unit}
                              </span>
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              Ref: {series.referenceRange} · {series.points.length} reading(s)
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* ════════════════ TAB 2: SHARING, FAMILY & AUDIT ════════════════ */}
            {activeTab === 'sharing' && (
              <div className="mt-6 space-y-6">
                {/* Create OTP Share Link */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-[#10265f]">
                    <Link2 className="h-5 w-5 text-[#0047ab]" />
                    Create OTP-Protected Share Link ({selectedRecordIds.length} record(s) selected)
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Select records in the Record Cabinet tab, pick 24 hours / 7 days / 30 days, and
                    optionally lock the link to a specific receiver phone number.
                  </p>

                  <form
                    onSubmit={handleCreateShareLink}
                    className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-5"
                  >
                    <select
                      value={shareExpiryHours}
                      onChange={(e) => setShareExpiryHours(Number(e.target.value))}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    >
                      <option value={24}>24 Hours</option>
                      <option value={168}>7 Days</option>
                      <option value={720}>30 Days</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={shareMaxOpens}
                      onChange={(e) => setShareMaxOpens(Number(e.target.value))}
                      placeholder="Max opens"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={shareLabel}
                      onChange={(e) => setShareLabel(e.target.value)}
                      placeholder="Label (e.g., Dr. Mehta)"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    />
                    <input
                      type="tel"
                      value={shareAllowedPhone}
                      onChange={(e) => setShareAllowedPhone(e.target.value)}
                      placeholder="Optional receiver phone lock"
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy === 'create-share' || !selectedRecordIds.length}
                      className="rounded-xl bg-[#0047ab] px-4 py-2 text-sm font-bold text-white hover:bg-[#003a8c] disabled:opacity-50"
                    >
                      Generate Link
                    </button>
                  </form>

                  {latestShareUrl && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
                      <code className="break-all font-mono text-emerald-900">{latestShareUrl}</code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(latestShareUrl);
                          flash('Share link copied to clipboard.');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-bold text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </button>
                    </div>
                  )}

                  {/* Active Share Links list */}
                  <div className="mt-5 space-y-2">
                    {shareLinks.map((lnk) => (
                      <div
                        key={lnk._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#f8fbff] p-3 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#10265f]">
                            {lnk.label || `${lnk.recordCount} record(s)`}
                          </span>
                          <span className="ml-2 rounded-full bg-white px-2 py-0.5 font-semibold uppercase text-slate-600">
                            {lnk.status}
                          </span>
                          <p className="mt-0.5 text-slate-500">
                            Opens: {lnk.opens}/{lnk.maxOpens} · Expires:{' '}
                            {new Date(lnk.expiresAt).toLocaleString()}
                            {lnk.recipientLocked ? ' · Phone-locked' : ''}
                          </p>
                        </div>
                        {lnk.status === 'active' && (
                          <button
                            type="button"
                            disabled={busy === `rev-link-${lnk._id}`}
                            onClick={() => handleRevokeShareLink(lnk._id)}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Doctor Access Requests & Grants */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-[#10265f]">
                    Doctor Access Requests &amp; Active Grants
                  </h2>
                  <div className="mt-4 space-y-3">
                    {(doctorAccess.requests || []).map((reqItem) => (
                      <div
                        key={reqItem._id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-sm"
                      >
                        <div>
                          <p className="font-bold text-[#10265f]">
                            Dr. {reqItem.doctor?.user?.firstName} {reqItem.doctor?.user?.lastName}
                          </p>
                          <p className="text-xs text-slate-600">
                            Requested: <b>{(reqItem.scope || []).join(', ')}</b> for{' '}
                            <b>{reqItem.requestedDays} day(s)</b>
                          </p>
                          {reqItem.reason && (
                            <p className="mt-1 text-xs italic text-slate-700">
                              Reason: &ldquo;{reqItem.reason}&rdquo;
                            </p>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleRespondDoctorRequest(reqItem, 'approve')}
                            className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondDoctorRequest(reqItem, 'deny')}
                            className="rounded-lg border border-rose-300 px-3.5 py-1.5 text-xs font-bold text-rose-700"
                          >
                            Deny
                          </button>
                        </div>
                      </div>
                    ))}

                    {(doctorAccess.grants || []).map((grant) => (
                      <div
                        key={grant._id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
                      >
                        <div>
                          <p className="font-bold text-[#10265f]">
                            Dr. {grant.doctor?.user?.firstName} {grant.doctor?.user?.lastName}
                            <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] uppercase text-slate-600">
                              {grant.status}
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Scope: {(grant.scope || []).join(', ')}
                            {grant.expiresAt
                              ? ` · Expires ${new Date(grant.expiresAt).toLocaleDateString()}`
                              : ''}
                          </p>
                        </div>
                        {grant.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleRevokeDoctorGrant(grant._id)}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Revoke Access
                          </button>
                        )}
                      </div>
                    ))}

                    {!doctorAccess.requests?.length && !doctorAccess.grants?.length && (
                      <p className="text-xs text-slate-500">No doctor access requests yet.</p>
                    )}
                  </div>
                </section>

                {/* Family can_view Access */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-[#10265f]">
                    <Users className="h-5 w-5 text-[#14a397]" />
                    Family Access (can_view Vault &amp; ABHA Records)
                  </h2>
                  <form onSubmit={handleGrantFamily} className="mt-4 flex flex-wrap items-center gap-3">
                    <input
                      type="email"
                      required
                      value={familyEmail}
                      onChange={(e) => setFamilyEmail(e.target.value)}
                      placeholder="Family member's Oeja Patient email"
                      className="min-w-[240px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    />
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={familyPerms.canView}
                        onChange={(e) =>
                          setFamilyPerms((p) => ({ ...p, canView: e.target.checked }))
                        }
                      />
                      can_view (Vault)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={familyPerms.canBook}
                        onChange={(e) =>
                          setFamilyPerms((p) => ({ ...p, canBook: e.target.checked }))
                        }
                      />
                      canBook
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={familyPerms.canTrack}
                        onChange={(e) =>
                          setFamilyPerms((p) => ({ ...p, canTrack: e.target.checked }))
                        }
                      />
                      canTrack
                    </label>
                    <button
                      type="submit"
                      disabled={busy === 'grant-family'}
                      className="rounded-xl bg-[#14a397] px-4 py-2 text-xs font-bold text-white"
                    >
                      Save Family Access
                    </button>
                  </form>

                  <div className="mt-4 space-y-2">
                    {familyAccess.map((fa) => (
                      <div
                        key={fa._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#f8fbff] p-3 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#10265f]">
                            {fa.familyUser?.firstName} {fa.familyUser?.lastName} ({fa.familyUser?.email})
                          </span>
                          <p className="text-slate-500">
                            Permissions: {fa.canView ? 'can_view ' : ''}
                            {fa.canBook ? 'canBook ' : ''}
                            {fa.canTrack ? 'canTrack' : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeFamily(fa._id)}
                          className="rounded-lg border border-rose-300 px-3 py-1 font-bold text-rose-700"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Audit Trail */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-[#10265f]">
                    <Clock className="h-5 w-5 text-[#0047ab]" />
                    Who Viewed My Vault (Audit Trail)
                  </h2>
                  <div className="mt-4 max-h-80 space-y-2 overflow-y-auto">
                    {auditLogs.length === 0 ? (
                      <p className="text-xs text-slate-500">No Vault activity recorded yet.</p>
                    ) : (
                      auditLogs.map((log) => (
                        <div
                          key={log._id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-[#10265f]">{log.action}</span>
                            <span className="ml-2 text-slate-600">{log.details}</span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {log.actorName} ({log.actorRole}) ·{' '}
                            {new Date(log.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* ════════════════ TAB 3: ABHA / ABDM (M1, M2, M3) ════════════════ */}
            {activeTab === 'abha' && (
              <div className="mt-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-900">
                  <div>
                    <b>ABDM Network Mode:</b>{' '}
                    {abdmData?.config?.mode === 'sandbox'
                      ? 'Live ABDM Sandbox Gateway'
                      : 'Local ABDM Sandbox Simulator (ABDM_MODE=mock)'}{' '}
                    · HIP ID: <code>{abdmData?.config?.hipId}</code> · HIU ID:{' '}
                    <code>{abdmData?.config?.hiuId}</code>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 font-bold text-indigo-700">
                    Encryption: X25519 + HKDF + AES-256-GCM
                  </span>
                </div>

                {/* M1: Link ABHA */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-[#10265f]">
                    Step M1 — Link &amp; Verify Your ABHA Health ID
                  </h2>
                  {abdmData?.abha?.linked ? (
                    <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                      <b>ABHA Linked &amp; Verified:</b> {abdmData.abha.abhaNumber} (
                      <code>{abdmData.abha.abhaAddress}</code>) · Mode: {abdmData.abha.linkMode}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <form onSubmit={handleStartM1} className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <input
                          type="text"
                          value={abhaNumberInput}
                          onChange={(e) => setAbhaNumberInput(e.target.value)}
                          placeholder="14-digit ABHA Number (91-1234-5678-9012)"
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                        />
                        <input
                          type="text"
                          value={abhaAddressInput}
                          onChange={(e) => setAbhaAddressInput(e.target.value)}
                          placeholder="Optional ABHA Address (name@sbx)"
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={busy === 'm1-init'}
                          className="rounded-xl bg-[#0047ab] px-4 py-2.5 text-sm font-bold text-white"
                        >
                          {busy === 'm1-init' ? 'Sending OTP…' : 'Send ABHA OTP'}
                        </button>
                      </form>

                      {m1Pending && (
                        <form onSubmit={handleVerifyM1} className="flex flex-wrap items-center gap-3">
                          <input
                            type="text"
                            maxLength={6}
                            value={m1Otp}
                            onChange={(e) => setM1Otp(e.target.value)}
                            placeholder="Enter 6-digit ABHA OTP"
                            className="rounded-xl border border-blue-300 bg-white px-3 py-2 text-sm"
                          />
                          <button
                            type="submit"
                            disabled={busy === 'm1-verify'}
                            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white"
                          >
                            Confirm &amp; Save ABHA Link
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </section>

                {/* M2: HIP Share Out */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[#10265f]">
                        Step M2 (HIP) — Share Oeja Records With Other Hospitals
                      </h2>
                      <p className="text-xs text-slate-500">
                        OejaScan (DiagnosticReport), OejaCare (Prescription / OPConsultation), and
                        uploads/labs (HealthDocumentRecord) are encrypted before leaving Oeja.
                        OejaRekha photos are never shared on ABHA.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy === 'consent-abha_share'}
                      onClick={() => handleToggleConsent('abha_share', !abhaShareGranted)}
                      className={`rounded-xl px-4 py-2 text-xs font-bold text-white ${
                        abhaShareGranted ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#14a397] hover:bg-[#0f8f84]'
                      }`}
                    >
                      {abhaShareGranted
                        ? 'Withdraw abha_share Consent (Stop Sharing)'
                        : 'Grant abha_share Consent'}
                    </button>
                  </div>

                  {/* Per-type auto-share preference */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-600">Auto-register types:</span>
                    {RECORD_TYPES.filter((t) => t !== 'Photo').map((t) => {
                      const on = (abdmData?.abha?.autoShareTypes || []).includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleToggleAutoShareType(t)}
                          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                            on
                              ? 'border-teal-300 bg-teal-50 text-teal-800'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}
                        >
                          {on ? '✓ ' : ''}
                          {t}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Registered CareContexts: {(abdmData?.careContexts || []).length}
                    </p>
                    <button
                      type="button"
                      disabled={busy === 'm2-share' || !abhaShareGranted || !abdmData?.careContexts?.length}
                      onClick={handleSimulateM2Share}
                      className="rounded-xl bg-[#0047ab] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {busy === 'm2-share' ? 'Encrypting & Sharing…' : 'Test Encrypted M2 Hospital Push'}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {(abdmData?.careContexts || []).slice(0, 6).map((cc) => (
                      <div
                        key={cc._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span>
                          <b>{cc.careContextReference}</b> · {cc.display} ({cc.hiType || cc.fhirResourceType})
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 font-bold uppercase text-slate-600">
                          {cc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* M3: HIU Fetch In */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-[#10265f]">
                    Step M3 (HIU) — Fetch Records From Other Hospitals Into Oeja Vault
                  </h2>
                  <p className="text-xs text-slate-500">
                    Initiate a fetch request, approve it in your ABHA app (or approve in local
                    simulator), and encrypted hospital records are decrypted and stored in your Vault.
                  </p>

                  <form onSubmit={handleRequestM3Fetch} className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-600">HI Types:</span>
                      {[
                        'DiagnosticReport',
                        'Prescription',
                        'DischargeSummary',
                        'OPConsultation',
                        'HealthDocumentRecord',
                      ].map((ht) => {
                        const selected = m3HiTypes.includes(ht);
                        return (
                          <button
                            key={ht}
                            type="button"
                            onClick={() =>
                              setM3HiTypes((prev) =>
                                prev.includes(ht)
                                  ? prev.length > 1
                                    ? prev.filter((x) => x !== ht)
                                    : prev
                                  : [...prev, ht]
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                              selected
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                : 'border-slate-200 bg-slate-50 text-slate-500'
                            }`}
                          >
                            {selected ? '✓ ' : ''}
                            {ht}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        value={m3HospitalName}
                        onChange={(e) => setM3HospitalName(e.target.value)}
                        className="min-w-[240px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busy === 'm3-init' || !abdmData?.abha?.linked}
                        className="rounded-xl bg-[#14a397] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {busy === 'm3-init' ? 'Requesting…' : 'Request Hospital Records (M3)'}
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 space-y-2">
                    {(abdmData?.transactions || [])
                      .filter((tx) => tx.milestone === 'M3')
                      .slice(0, 6)
                      .map((tx) => (
                        <div
                          key={tx._id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#f8fbff] p-3 text-xs"
                        >
                          <div>
                            <b>{tx.remoteHipName || 'External Hospital'}</b> ·{' '}
                            <span className="uppercase text-indigo-700">{tx.status}</span>
                            <p className="text-slate-500">
                              Request: {tx.requestId} · Types: {(tx.hiTypes || []).join(', ')}
                            </p>
                          </div>
                          {tx.status === 'requested' && (
                            <button
                              type="button"
                              disabled={busy === `m3-approve-${tx.requestId}`}
                              onClick={() => handleApproveM3Fetch(tx.requestId)}
                              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-700"
                            >
                              {busy === `m3-approve-${tx.requestId}`
                                ? 'Decrypting…'
                                : 'Approve in ABHA & Decrypt to Vault'}
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                </section>
              </div>
            )}

            {/* ════════════════ TAB 4: FAMILY PLANS & CONSENTS ════════════════ */}
            {activeTab === 'plans' && (
              <div className="mt-6 space-y-6">
                <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {(plan?.availablePlans || []).map((p) => {
                    const isCurrent = plan?.plan?.code === p.code && plan?.status === 'active';
                    return (
                      <div
                        key={p.code}
                        className={`rounded-2xl border bg-white p-6 shadow-sm ${
                          isCurrent ? 'border-[#0047ab] ring-2 ring-[#0047ab]/20' : 'border-[#cfe0f3]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-xl font-bold text-[#10265f]">{p.name}</h3>
                          <span className="text-2xl font-bold text-[#0047ab]">
                            ₹{p.priceInr}
                            <span className="text-xs font-normal text-slate-500">/mo</span>
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Up to {p.maxMembers} family members · 60-day read-only grace period included
                        </p>
                        <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
                          {p.features.map((f) => (
                            <li key={f} className="flex items-start gap-2">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#14a397]" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          disabled={busy === `plan-${p.code}`}
                          onClick={() => handleActivatePlan(p.code)}
                          className="mt-5 w-full rounded-xl bg-[#0047ab] py-2.5 text-sm font-bold text-white hover:bg-[#003a8c] disabled:opacity-50"
                        >
                          {isCurrent
                            ? 'Renew Active Plan'
                            : busy === `plan-${p.code}`
                              ? 'Activating…'
                              : `Activate ₹${p.priceInr}/month`}
                        </button>
                      </div>
                    );
                  })}
                </section>

                {/* Local Grace Testing Helper */}
                {plan?.status === 'active' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                    <span className="text-slate-600">
                      Local Testing Tool: Simulate a lapsed plan entering its 60-day read-only grace
                      period.
                    </span>
                    <button
                      type="button"
                      disabled={busy === 'sim-grace'}
                      onClick={handleSimulateGrace}
                      className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 font-bold text-amber-800"
                    >
                      Test 60-Day Grace Period
                    </button>
                  </div>
                )}

                {/* DPDP Consents (vault_keep & abha_share) */}
                <section className="rounded-2xl border border-[#cfe0f3] bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-[#10265f]">
                    DPDP Privacy Consents (vault_keep &amp; abha_share)
                  </h2>
                  <div className="mt-4 space-y-4">
                    {['vault_keep', 'abha_share'].map((purpose) => {
                      const item = consents?.[purpose];
                      if (!item) return null;
                      return (
                        <div
                          key={purpose}
                          className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-[#f8fbff] p-4"
                        >
                          <div className="max-w-2xl">
                            <p className="font-bold text-[#10265f]">{item.policy.titleEn}</p>
                            <p className="mt-1 text-xs text-slate-600">{item.policy.summaryEn}</p>
                            <p className="mt-1 text-xs text-slate-500">{item.policy.summaryHi}</p>
                          </div>
                          <button
                            type="button"
                            disabled={busy === `consent-${purpose}`}
                            onClick={() => handleToggleConsent(purpose, !item.granted)}
                            className={`rounded-xl px-4 py-2 text-xs font-bold text-white ${
                              item.granted
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-emerald-600 hover:bg-emerald-700'
                            }`}
                          >
                            {item.granted ? 'Withdraw Consent' : 'Grant Consent'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </>
        )}

        {/* Emergency Summary Card Modal */}
        {emergencyCard && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b pb-3">
                <h3 className="flex items-center gap-2 text-lg font-bold text-rose-700">
                  <HeartPulse className="h-5 w-5" />
                  Emergency Health Summary Card
                </h3>
                <button
                  type="button"
                  onClick={() => setEmergencyCard(null)}
                  className="rounded-lg p-1 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-sm">
                <p>
                  <b>Patient:</b> {emergencyCard.patientName || 'Oeja Patient'}
                </p>
                <p>
                  <b>Blood Group:</b>{' '}
                  <span className="font-bold text-rose-600">{emergencyCard.bloodGroup}</span>
                </p>
                <p>
                  <b>Allergies:</b>{' '}
                  {emergencyCard.allergies?.length
                    ? emergencyCard.allergies.join(', ')
                    : 'None recorded'}
                </p>
                <p>
                  <b>ABHA:</b>{' '}
                  {emergencyCard.abhaVerified
                    ? `${emergencyCard.abhaNumber} (${emergencyCard.abhaAddress})`
                    : 'Not linked'}
                </p>
                {emergencyCard.emergencyContact?.phone && (
                  <p>
                    <b>Emergency Contact:</b> {emergencyCard.emergencyContact.name} (
                    {emergencyCard.emergencyContact.relationship}) —{' '}
                    {emergencyCard.emergencyContact.phone}
                  </p>
                )}
                {emergencyCard.flaggedLabValues?.length > 0 && (
                  <div>
                    <b>Recent Flagged Lab Values:</b>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {emergencyCard.flaggedLabValues.map((v) => (
                        <span
                          key={v.key}
                          className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800"
                        >
                          {v.name}: {v.value} {v.unit} ({v.flag})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
