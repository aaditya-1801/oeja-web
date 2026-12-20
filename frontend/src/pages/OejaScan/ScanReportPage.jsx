import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Download,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Languages,
  ArrowLeft,
  Loader2,
  Building2,
  Award,
  Stethoscope,
  Users,
  Calendar,
  FolderLock,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const ScanReportPage = () => {
  const { id } = useParams();
  const [scanCase, setScanCase] = useState(null);
  const [report, setReport] = useState(null);
  const [patientIdentity, setPatientIdentity] = useState(null);
  const [comparisonMeta, setComparisonMeta] = useState(null);
  const [careContext, setCareContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [abhaActionMsg, setAbhaActionMsg] = useState('');
  const [error, setError] = useState('');
  const [activeLang, setActiveLang] = useState('both');

  const liveRevision = useLiveRevision('scan');
  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, liveRevision]);

  const fetchReport = async () => {
    try {
      setLoading(true);
      const res = await oejaScanService.getReport(id);
      setScanCase(res.data.case);
      setReport(res.data.report);
      setPatientIdentity(res.data.patientIdentity || null);
      setComparisonMeta(res.data.comparisonMeta || null);
      setCareContext(res.data.careContext || null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Report not yet available.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      setDownloading(true);
      const res = await oejaScanService.downloadReportPdf(id);
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `OejaScan-Report-${scanCase?.caseNo || 'scan'}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError(err.message || 'Could not download report PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const handleApproveDoctorAbhaView = async () => {
    try {
      const res = await oejaScanService.respondAbhaDoctorApproval(id, {
        doctorName: 'Treating Physician',
        decision: 'approved',
      });
      setCareContext(res.data.careContext);
      setAbhaActionMsg('Approved one-time doctor view for your ABHA-linked report.');
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    }
  };

  const handleRevokeAbha = async () => {
    try {
      await oejaScanService.revokeAbhaLink(id, { reason: 'Patient revoked ABHA link from report view' });
      setAbhaActionMsg('ABHA link revoked. Your report remains safely stored in Oeja Vault.');
      await fetchReport();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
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

  if (error || !report) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb]">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-amber-200 rounded-3xl p-8 max-w-lg text-center shadow-lg">
            <ShieldCheck size={44} className="text-amber-500 mx-auto mb-3" />
            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">Report Pending Clinical Release</h2>
            <p className="text-xs text-slate-600 mb-5">{error}</p>
            <Link
              to={`/scan/${id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase"
            >
              <ArrowLeft size={15} /> Back to Case Status
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const isUrgent = Boolean(report.isUrgent || scanCase.urgent);
  const isMajorDiff = report.centreComparison?.category === 'major_difference';
  const signDate = report.signedAt ? new Date(report.signedAt) : new Date();

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        <div className="flex items-center justify-between mb-6">
          <Link
            to={`/scan/${scanCase._id}`}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#0047ab] hover:underline uppercase"
          >
            <ArrowLeft size={15} /> Back to Case Hub
          </Link>

          <button
            onClick={handleDownloadReport}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase shadow-sm disabled:opacity-50"
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            Download Signed PDF
          </button>
        </div>

        {/* Major Difference Banner -> Talk to a Doctor CTA (Step 9) */}
        {isMajorDiff && (
          <div className="mb-6 p-5 bg-amber-50 border-2 border-amber-500 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
            <div className="flex items-start gap-3">
              <AlertTriangle size={26} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-amber-950 text-sm uppercase">
                  Major Difference From Centre Report (Clinical Lead Verified)
                </h3>
                <p className="text-xs text-amber-900 mt-1">
                  {comparisonMeta?.patientGuidanceEn}
                </p>
              </div>
            </div>
            <Link
              to="/askdoc"
              className="px-5 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase shrink-0 flex items-center gap-2"
            >
              <Stethoscope size={16} /> Talk to a Doctor (₹50)
            </Link>
          </div>
        )}

        {/* Official Signed Report Container */}
        <div className="bg-white border border-[#c2d6ec] rounded-3xl p-8 sm:p-10 shadow-xl mb-8 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-2 bg-[#0047ab]" />

          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 mb-6 pt-2">
            <div>
              <h2 className="text-2xl font-serif font-bold text-[#0047ab]">OejaSwasthSetu · OejaScan</h2>
              <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
                Blind-First Partner Teleradiology Report · India
              </p>
            </div>
            <div className="text-left sm:text-right text-xs">
              <span className="font-bold text-slate-800 block font-mono">
                {scanCase.caseNo} {scanCase.oejaCode ? `· ${scanCase.oejaCode}` : ''}
              </span>
              <span className="text-slate-500 block">
                Signed: {signDate.toLocaleString('en-IN')} IST
              </span>
              <span className="text-emerald-700 font-bold uppercase text-[11px]">
                Verified via {String(report.signOffMethod || 'OTP').toUpperCase()} E-Sign
              </span>
            </div>
          </div>

          {/* Patient Name Re-Hydrated from Clinical Record */}
          <div className="mb-6 p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Patient (Re-hydrated from Clinical Record)</span>
              <span className="text-sm font-bold text-[#07112e]">
                {patientIdentity?.fullName || scanCase.actingFor?.patientName || 'Verified Oeja Patient'}
              </span>
            </div>
            <div className="flex gap-4 text-slate-600">
              <span>Age: <strong>{patientIdentity?.ageYears ? `${patientIdentity.ageYears}y` : 'N/A'}</strong></span>
              <span>Sex: <strong>{patientIdentity?.sex || 'N/A'}</strong></span>
              <span>Study: <strong>{scanCase.safetyCheck?.detectedModality || 'RAD'} ({scanCase.safetyCheck?.detectedBodyPart || 'SCAN'})</strong></span>
            </div>
          </div>

          {isUrgent && (
            <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex items-start gap-3">
              <AlertTriangle size={20} className="text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900">
                <strong>URGENT CLINICAL FINDING:</strong> {report.urgentReason || 'Seek prompt medical evaluation or call 108 in emergencies.'}
              </div>
            </div>
          )}

          {/* Centre Comparison Badge */}
          {comparisonMeta && (
            <div
              className={`mb-6 p-4 rounded-2xl border text-xs ${
                isMajorDiff ? 'bg-amber-50 border-amber-300' : 'bg-emerald-50/70 border-emerald-200'
              }`}
            >
              <div className="font-bold text-[#07112e] uppercase text-[11px] mb-1">
                Post-Sign Centre Report Comparison ({comparisonMeta.radpeerEquivalent}): {comparisonMeta.labelEn}
              </div>
              <p className="text-slate-700">{comparisonMeta.patientGuidanceEn}</p>
              {report.centreComparison?.note && (
                <p className="text-slate-600 mt-1 italic">Note: {report.centreComparison.note}</p>
              )}
            </div>
          )}

          {/* Bilingual Simple Summary */}
          <div className="bg-[#eaf3fb] border border-[#93c5fd] rounded-2xl p-5 mb-6">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-bold text-[#07112e] text-xs uppercase flex items-center gap-1.5">
                <Languages size={16} className="text-[#0047ab]" /> Simple-Language Summary / सरल सारांश
              </h4>
              <div className="flex gap-1 bg-white p-1 rounded-lg border border-[#c2d6ec]">
                {['both', 'en', 'hi'].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setActiveLang(l)}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      activeLang === l ? 'bg-[#0047ab] text-white' : 'text-slate-600'
                    }`}
                  >
                    {l === 'both' ? 'Both' : l === 'en' ? 'English' : 'हिंदी'}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2.5 text-xs sm:text-sm">
              {(activeLang === 'both' || activeLang === 'en') && (
                <div className="bg-white/80 p-3 rounded-xl">{report.summaryEnglish || report.impression}</div>
              )}
              {(activeLang === 'both' || activeLang === 'hi') && report.summaryHindi && (
                <div className="bg-white/80 p-3 rounded-xl">{report.summaryHindi}</div>
              )}
            </div>
          </div>

          {/* Formal Findings & Impression */}
          <div className="space-y-5 text-sm">
            <div>
              <h4 className="font-bold text-slate-500 uppercase text-xs mb-1.5">Detailed Radiological Findings</h4>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 whitespace-pre-line font-mono text-xs text-slate-800">
                {report.findings}
              </div>
            </div>
            <div>
              <h4 className="font-bold text-slate-500 uppercase text-xs mb-1.5">Radiological Impression</h4>
              <div className="p-4 rounded-xl bg-[#0047ab]/5 border-2 border-[#0047ab]/25 font-bold text-[#07112e] font-serif">
                {report.impression}
              </div>
            </div>
            {report.recommendations && (
              <div>
                <h4 className="font-bold text-slate-500 uppercase text-xs mb-1.5">Recommendations</h4>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">{report.recommendations}</div>
              </div>
            )}
          </div>

          {/* Radiologist Signature & Credentials */}
          <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-500 uppercase text-[10px] mb-1">
                <Award size={14} className="text-[#0d9488]" /> Signed By Partner Radiologist
              </div>
              <div className="text-base font-serif font-bold text-[#07112e]">{report.reviewerName}</div>
              <div className="text-slate-600">{report.reviewerQualification || 'MD Radiodiagnosis'} · {report.reviewerDesignation}</div>
              <div className="font-mono text-[#0047ab] font-bold mt-1">
                NMC/State Reg: {report.reviewerRegistrationNumber}
                {report.reviewerHprId ? ` · HPR: ${report.reviewerHprId}` : ''}
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-700 font-bold mb-1">
                <CheckCircle2 size={14} /> Cryptographic OTP Signature
              </div>
              <div className="font-mono text-[10px] text-slate-500 break-all">{report.digitalSignature}</div>
              {report.clinicalLeadSignOff?.approvedForPatientRelease && (
                <div className="mt-2 text-[11px] font-bold text-amber-800">
                  Clinical Lead Second-Check: {report.clinicalLeadSignOff.reviewerName}
                </div>
              )}
            </div>
          </div>

          <p className="mt-6 pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
            {report.disclaimer}
          </p>
        </div>

        {/* STEP 10 NEXT STEPS BAR */}
        <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 mb-6 shadow-sm">
          <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">Recommended Next Steps</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <Link to="/askdoc" className="p-3.5 rounded-xl bg-[#e8f2ff] border border-[#0047ab]/20 hover:bg-[#0047ab] hover:text-white transition-all font-bold flex flex-col items-center text-center gap-1.5">
              <Stethoscope size={18} /> ₹50 Doctor Consult (AskDoc)
            </Link>
            <Link to="/patient/appointments/book" className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] font-bold flex flex-col items-center text-center gap-1.5">
              <Calendar size={18} /> Partner Hospital Visit
            </Link>
            <Link to="/patient/rekha/book" className="p-3.5 rounded-xl bg-[#ddf7f4] border border-[#0d9488]/20 hover:bg-[#0d9488] hover:text-white transition-all font-bold flex flex-col items-center text-center gap-1.5">
              <Users size={18} /> Book Oeja Rekha Helper
            </Link>
            <Link to="/patient/vault" className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] font-bold flex flex-col items-center text-center gap-1.5">
              <FolderLock size={18} /> Open Oeja Vault
            </Link>
          </div>
        </div>

        {/* ABHA M2 & Vault Status */}
        {abhaActionMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
            {abhaActionMsg}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
            <div className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
              <ShieldCheck size={16} className="text-emerald-600" /> Oeja Vault & Two-Layer Retention
            </div>
            <p className="text-slate-600">
              Saved to your Oeja Vault. Legal record retained ~3 years in Glacier Deep Archive; Copy 2 auto-deleted 90 days post sign-off.
            </p>
          </div>
          <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm">
            <div className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
              <Building2 size={16} className="text-[#0047ab]" /> ABHA / ABDM M2 Link
            </div>
            {careContext && careContext.status === 'linked' ? (
              <div className="space-y-2">
                <p className="text-slate-600">
                  Linked as FHIR R4 DiagnosticReport (<span className="font-mono">{careContext.careContextReference}</span>). Data stays with Oeja.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleApproveDoctorAbhaView}
                    className="px-3 py-1 rounded-lg bg-[#0047ab] text-white font-bold text-[11px]"
                  >
                    Approve Doctor View
                  </button>
                  <button
                    type="button"
                    onClick={handleRevokeAbha}
                    className="px-3 py-1 rounded-lg bg-rose-100 text-rose-700 font-bold text-[11px]"
                  >
                    Revoke ABHA Link
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-slate-500">Not linked (optional ABHA consent was not granted or was revoked).</p>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ScanReportPage;
