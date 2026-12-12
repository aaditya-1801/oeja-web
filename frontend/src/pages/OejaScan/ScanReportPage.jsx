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
  ChevronDown,
  ChevronUp,
  PhoneCall,
} from 'lucide-react';
import Footer from '../../components/common/Footer';
import Sidebar from '../../components/common/Sidebar';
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
  const [showVerification, setShowVerification] = useState(false);

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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

  if (error || !report) {
    return (
      <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc]">
        <Sidebar />
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
            <div className="bg-white border border-amber-200 rounded-3xl p-8 max-w-lg text-center shadow-lg">
              <ShieldCheck size={44} className="text-amber-500 mx-auto mb-3" />
              <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">Report Not Released Yet</h2>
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
      </div>
    );
  }

  const isUrgent = Boolean(report.isUrgent || scanCase.urgent);
  const comparisonCat = report.centreComparison?.category;
  const isMajorDiff = comparisonCat === 'major_difference';
  const isSmallDiff = comparisonCat === 'small_difference';
  const isAgrees = comparisonCat === 'agrees';
  const signDate = report.signedAt ? new Date(report.signedAt) : new Date();

  const getResultBanner = () => {
    if (isMajorDiff) {
      return {
        tone: 'red',
        wrapCls: 'bg-rose-50 border-2 border-rose-500',
        titleCls: 'text-rose-950',
        textCls: 'text-rose-900',
        icon: <AlertTriangle size={24} className="text-rose-600 shrink-0 mt-0.5" />,
        title: 'Important Difference Found — Please Consult a Doctor',
        body:
          comparisonMeta?.patientGuidanceEn ||
          'Our specialist and Clinical Lead noticed an important difference compared to your original centre report. Please review this with a doctor promptly.',
        cta: true,
      };
    }
    if (isSmallDiff) {
      return {
        tone: 'amber',
        wrapCls: 'bg-amber-50 border-2 border-amber-400',
        titleCls: 'text-amber-950',
        textCls: 'text-amber-900',
        icon: <AlertTriangle size={24} className="text-amber-600 shrink-0 mt-0.5" />,
        title: 'Minor Additional Note Compared to Centre Report',
        body:
          comparisonMeta?.patientGuidanceEn ||
          'Our radiologist broadly agrees with your original report and added a minor detail worth mentioning at your next doctor visit.',
        cta: false,
      };
    }
    if (isAgrees) {
      return {
        tone: 'green',
        wrapCls: 'bg-emerald-50 border-2 border-emerald-400',
        titleCls: 'text-emerald-950',
        textCls: 'text-emerald-900',
        icon: <CheckCircle2 size={24} className="text-emerald-600 shrink-0 mt-0.5" />,
        title: 'Matches Your Original Centre Report',
        body:
          comparisonMeta?.patientGuidanceEn ||
          'Our independent blind review matches the findings from your diagnostic centre report.',
        cta: false,
      };
    }
    return null;
  };

  const resultBanner = getResultBanner();

  return (
    <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc] text-slate-900 font-sans">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
      <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <Link
            to={`/scan/${scanCase._id}`}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#0047ab] hover:underline"
          >
            <ArrowLeft size={15} /> Back to Scan Status
          </Link>

          <button
            type="button"
            onClick={handleDownloadReport}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold shadow-sm disabled:opacity-50"
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            Download Signed PDF
          </button>
        </div>

        {/* Urgent Clinical Finding Banner */}
        {isUrgent && (
          <div className="mb-5 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3">
              <PhoneCall size={22} className="text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-950">
                <div className="font-bold uppercase text-sm">Urgent Medical Attention Recommended</div>
                <p className="mt-0.5">
                  {report.urgentReason || 'Please consult a doctor promptly or call 108 if you have severe symptoms.'}
                </p>
              </div>
            </div>
            <a
              href="tel:108"
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase shrink-0 text-center"
            >
              Call 108
            </a>
          </div>
        )}

        {/* Color-Coded Comparison Result Banner (Green / Amber / Red) */}
        {resultBanner && (
          <div className={`mb-6 p-5 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm ${resultBanner.wrapCls}`}>
            <div className="flex items-start gap-3">
              {resultBanner.icon}
              <div>
                <h3 className={`font-bold text-sm sm:text-base ${resultBanner.titleCls}`}>{resultBanner.title}</h3>
                <p className={`text-xs mt-1 leading-relaxed ${resultBanner.textCls}`}>{resultBanner.body}</p>
                {report.centreComparison?.note && (
                  <p className={`text-xs mt-1.5 italic ${resultBanner.textCls}`}>
                    Specialist note: {report.centreComparison.note}
                  </p>
                )}
              </div>
            </div>
            {resultBanner.cta && (
              <Link
                to="/askdoc"
                className="px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase shrink-0 flex items-center justify-center gap-2 shadow-sm"
              >
                <Stethoscope size={16} /> Talk to a Doctor (₹50)
              </Link>
            )}
          </div>
        )}

        {/* Main Signed Report Card — Plain-Language Summary First */}
        <div className="bg-white border border-[#c2d6ec] rounded-3xl p-6 sm:p-9 shadow-xl mb-6 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-[#0047ab]" />

          {/* Clean Report Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100 mb-6 pt-1">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0047ab]">
                OejaScan Second-Opinion Report
              </span>
              <h1 className="text-2xl font-serif font-bold text-[#07112e] mt-0.5">
                {patientIdentity?.fullName || scanCase.actingFor?.patientName || 'Verified Oeja Patient'}
              </h1>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-3">
                <span>Age: <strong className="text-slate-700">{patientIdentity?.ageYears ? `${patientIdentity.ageYears}y` : 'N/A'}</strong></span>
                <span>Sex: <strong className="text-slate-700">{patientIdentity?.sex || 'N/A'}</strong></span>
                <span>Scan: <strong className="text-slate-700">{scanCase.safetyCheck?.detectedModality || 'RAD'} ({scanCase.safetyCheck?.detectedBodyPart || 'SCAN'})</strong></span>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs">
              <div className="font-mono font-bold text-[#07112e]">{scanCase.caseNo}</div>
              <div className="text-slate-500">Signed {signDate.toLocaleDateString('en-IN')}</div>
              <div className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px] mt-0.5">
                <CheckCircle2 size={13} /> Verified MD/DNB Specialist
              </div>
            </div>
          </div>

          {/* 1. PLAIN-LANGUAGE BILINGUAL SUMMARY AT THE TOP */}
          <div className="bg-[#f0f7ff] border border-[#b8d7f8] rounded-2xl p-5 mb-7">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-bold text-[#07112e] text-xs sm:text-sm flex items-center gap-1.5">
                <Languages size={16} className="text-[#0047ab]" /> Plain-Language Summary / सरल सारांश
              </h2>
              <div className="flex gap-1 bg-white p-1 rounded-xl border border-[#c2d6ec]">
                {[
                  { id: 'both', label: 'Both' },
                  { id: 'en', label: 'English' },
                  { id: 'hi', label: 'हिंदी' },
                ].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setActiveLang(l.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      activeLang === l.id ? 'bg-[#0047ab] text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2.5 text-sm leading-relaxed text-[#07112e]">
              {(activeLang === 'both' || activeLang === 'en') && (
                <div className="bg-white p-4 rounded-xl border border-[#d8e8fa]">
                  {report.summaryEnglish || report.impression}
                </div>
              )}
              {(activeLang === 'both' || activeLang === 'hi') && report.summaryHindi && (
                <div className="bg-white p-4 rounded-xl border border-[#d8e8fa]">{report.summaryHindi}</div>
              )}
            </div>
          </div>

          {/* 2. IMPRESSION, FINDINGS & RECOMMENDATIONS */}
          <div className="space-y-5 text-sm">
            <div>
              <h3 className="font-bold text-slate-500 uppercase text-[11px] tracking-wider mb-1.5">
                Specialist&apos;s Key Impression
              </h3>
              <div className="p-4 rounded-2xl bg-[#0047ab]/5 border border-[#0047ab]/20 font-bold text-[#07112e] font-serif text-base">
                {report.impression}
              </div>
            </div>

            {report.recommendations && (
              <div>
                <h3 className="font-bold text-slate-500 uppercase text-[11px] tracking-wider mb-1.5">
                  Doctor&apos;s Recommendations
                </h3>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {report.recommendations}
                </div>
              </div>
            )}

            <div>
              <h3 className="font-bold text-slate-500 uppercase text-[11px] tracking-wider mb-1.5">
                Detailed Radiological Findings
              </h3>
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 whitespace-pre-line font-mono text-xs text-slate-800 leading-relaxed">
                {report.findings}
              </div>
            </div>
          </div>

          {/* 3. COLLAPSIBLE DOCTOR SIGNATURE & VERIFICATION DETAILS FOOTER */}
          <div className="mt-7 pt-5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowVerification((v) => !v)}
              className="w-full p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3">
                <Award size={20} className="text-[#0d9488] shrink-0" />
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[#07112e]">
                    Signed by {report.reviewerName} ({report.reviewerQualification || 'MD Radiodiagnosis'})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Doctor Signature &amp; Verification Details (NMC / HPR / E-Sign)
                  </div>
                </div>
              </div>
              {showVerification ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
            </button>

            {showVerification && (
              <div className="mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="font-bold text-[#07112e]">{report.reviewerName}</div>
                    <div className="text-slate-600">
                      {report.reviewerQualification || 'MD Radiodiagnosis'}
                      {report.reviewerDesignation ? ` · ${report.reviewerDesignation}` : ''}
                    </div>
                    <div className="font-mono text-[#0047ab] font-bold mt-1">
                      NMC/State Reg: {report.reviewerRegistrationNumber}
                      {report.reviewerHprId ? ` · HPR: ${report.reviewerHprId}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="font-bold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 size={14} /> Verified via {String(report.signOffMethod || 'OTP').toUpperCase()} E-Sign
                    </div>
                    <div className="text-slate-500 mt-0.5">Timestamp: {signDate.toLocaleString('en-IN')} IST</div>
                    <div className="font-mono text-[10px] text-slate-500 break-all mt-1">
                      Signature Hash: {report.digitalSignature}
                    </div>
                    {report.clinicalLeadSignOff?.approvedForPatientRelease && (
                      <div className="mt-1.5 font-bold text-amber-800">
                        Clinical Lead Second-Check: {report.clinicalLeadSignOff.reviewerName}
                      </div>
                    )}
                  </div>
                </div>
                {report.disclaimer && (
                  <p className="pt-2.5 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed">
                    {report.disclaimer}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Clean Next-Step Action Cards */}
        <div className="bg-white border border-[#c2d6ec] rounded-3xl p-6 mb-6 shadow-sm">
          <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">What Would You Like to Do Next?</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <Link
              to="/askdoc"
              className="p-4 rounded-2xl bg-[#e8f2ff] border border-[#0047ab]/20 hover:bg-[#0047ab] hover:text-white transition-all font-bold flex flex-col items-center text-center gap-2"
            >
              <Stethoscope size={20} />
              <span>₹50 AskDoc Consult</span>
            </Link>
            <Link
              to="/patient/rekha/book"
              className="p-4 rounded-2xl bg-[#ddf7f4] border border-[#0d9488]/20 hover:bg-[#0d9488] hover:text-white transition-all font-bold flex flex-col items-center text-center gap-2"
            >
              <Users size={20} />
              <span>Book Rekha Helper</span>
            </Link>
            <Link
              to="/patient/vault"
              className="p-4 rounded-2xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] font-bold flex flex-col items-center text-center gap-2"
            >
              <FolderLock size={20} />
              <span>View in Oeja Vault</span>
            </Link>
            <Link
              to="/patient/appointments/book"
              className="p-4 rounded-2xl bg-slate-50 border border-slate-200 hover:border-[#0047ab] font-bold flex flex-col items-center text-center gap-2"
            >
              <Calendar size={20} />
              <span>Follow-Up Visit</span>
            </Link>
          </div>
        </div>

        {/* Compact ABHA Sharing Controls (Only prominent if linked) */}
        {abhaActionMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
            {abhaActionMsg}
          </div>
        )}
        <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl shadow-sm text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Building2 size={16} className="text-[#0047ab] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#07112e]">ABHA Health ID Sharing</div>
              {careContext && careContext.status === 'linked' ? (
                <p className="text-slate-600 mt-0.5">
                  Linked to your ABHA record (<span className="font-mono">{careContext.careContextReference}</span>). Doctors can only view this report with your approval.
                </p>
              ) : (
                <p className="text-slate-500 mt-0.5">
                  Saved privately in your Oeja Vault. Not linked to ABHA.
                </p>
              )}
            </div>
          </div>

          {careContext && careContext.status === 'linked' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleApproveDoctorAbhaView}
                className="px-3.5 py-2 rounded-xl bg-[#0047ab] text-white font-bold text-[11px]"
              >
                Approve Doctor View
              </button>
              <button
                type="button"
                onClick={handleRevokeAbha}
                className="px-3.5 py-2 rounded-xl bg-rose-100 text-rose-700 font-bold text-[11px]"
              >
                Revoke Link
              </button>
            </div>
          )}
        </div>
      </main>

      <Footer />
      </div>
    </div>
  );
};

export default ScanReportPage;
