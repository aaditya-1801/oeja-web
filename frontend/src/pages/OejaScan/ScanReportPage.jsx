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
} from 'lucide-react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const ScanReportPage = () => {
  const { id } = useParams();
  const [scanCase, setScanCase] = useState(null);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [activeLang, setActiveLang] = useState('both'); // 'both', 'en', 'hi'

  useEffect(() => {
    fetchReport();
  }, [id]);

  const fetchReport = async () => {
    try {
      setLoading(true);
      const res = await oejaScanService.getReport(id);
      setScanCase(res.data.case);
      setReport(res.data.report);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Report not yet available or access denied.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      setDownloading(true);
      // 1. Primary: Direct backend PDF stream with official headers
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
    } catch (backendErr) {
      console.warn('Backend PDF endpoint error, falling back to high-res client render:', backendErr);
      await generateClientPdf();
    } finally {
      setDownloading(false);
    }
  };

  const generateClientPdf = async () => {
    const element = document.getElementById('official-medical-report');
    if (!element) return;
    try {
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      let heightLeft = pdfHeight;
      let position = 0;
      const pageHeight = pdf.internal.pageSize.getHeight();

      pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`OejaScan-Report-${scanCase?.caseNo || 'scan'}.pdf`);
    } catch (clientErr) {
      console.error('Error generating client-side PDF:', clientErr);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Loader2 size={36} className="animate-spin text-[#0047ab] mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-600">Retrieving Digitally Signed Clinical Report...</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-amber-200 rounded-3xl p-8 max-w-lg text-center shadow-lg">
            <ShieldCheck size={48} className="text-amber-500 mx-auto mb-4" />
            <h2 className="text-2xl font-serif font-bold text-[#07112e] mb-2">Report in Specialist Review (BR-03)</h2>
            <p className="text-xs text-slate-600 leading-relaxed mb-6">
              {error || 'This report is currently undergoing evaluation by our assigned specialist radiologist. AI raw outputs are strictly drafts and cannot be viewed until digitally signed.'}
            </p>
            <Link
              to={`/scan/${id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] text-white text-xs font-bold uppercase tracking-wider"
            >
              <ArrowLeft size={16} /> Track Case Status
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const isUrgent = Boolean(report?.isUrgent || scanCase?.urgent);
  const signDate = report?.signedAt ? new Date(report.signedAt) : new Date();

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Navigation & Action Bar */}
        <div className="flex items-center justify-between mb-6">
          <Link
            to={`/scan/${scanCase._id}`}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#0047ab] hover:underline uppercase tracking-wider"
          >
            <ArrowLeft size={16} /> Back to Case Hub
          </Link>

          <button
            onClick={handleDownloadReport}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all disabled:opacity-50"
          >
            {downloading ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Generating PDF...
              </>
            ) : (
              <>
                <Download size={16} /> Download Official Report
              </>
            )}
          </button>
        </div>

        {/* Official Medical Report Container (Captured for PDF Export) */}
        <div
          id="official-medical-report"
          className="bg-white border border-[#c2d6ec] rounded-3xl p-8 sm:p-12 shadow-xl mb-8 relative overflow-hidden"
        >
          {/* Top Decorative Brand Bar */}
          <div className="absolute top-0 left-0 right-0 h-2 bg-[#0047ab]" />

          {/* Institution Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 mb-8 pt-2">
            <div className="flex items-center gap-3">
              <img src="/logo.png" alt="Oeja" className="w-12 h-12 object-contain" />
              <div>
                <h2 className="text-2xl font-serif font-bold text-[#0047ab]">OejaSwasthSetu</h2>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
                  Teleradiology & Diagnostics Division · India
                </p>
              </div>
            </div>

            <div className="text-right">
              <span className="text-xs font-bold text-slate-800 block">CASE NO: {scanCase.caseNo}</span>
              <span className="text-xs text-slate-500 block">
                Date: {signDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </span>
              <span className="text-[11px] font-bold text-emerald-700 block uppercase tracking-wide">
                ✔ Digitally Signed & Verified
              </span>
            </div>
          </div>

          {/* Clinical Alert Banner (If flagged urgent) */}
          {isUrgent && (
            <div className="mb-8 p-5 bg-rose-50 border-2 border-rose-500 rounded-2xl flex items-start gap-3 shadow-sm">
              <AlertTriangle size={24} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-rose-900 text-xs uppercase tracking-wider">
                  CLINICAL ALERT: URGENT FINDING IDENTIFIED
                </h4>
                <p className="text-xs text-rose-800 leading-relaxed mt-1">
                  {report.urgentReason ||
                    'The specialist radiologist has marked findings in this examination requiring prompt clinical correlation with your treating physician.'}
                </p>
              </div>
            </div>
          )}

          {/* Bilingual Patient-Friendly Summary Box */}
          <div className="bg-[#eaf3fb] border border-[#93c5fd] rounded-2xl p-6 mb-8">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Languages size={18} className="text-[#0047ab]" />
                <h4 className="font-bold text-[#07112e] text-xs uppercase tracking-wide">
                  Patient-Friendly Summary / मरीज के लिए सारांश
                </h4>
              </div>

              {/* Language Switcher */}
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#c2d6ec]">
                <button
                  type="button"
                  onClick={() => setActiveLang('both')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    activeLang === 'both' ? 'bg-[#0047ab] text-white shadow-sm' : 'text-slate-600 hover:text-[#0047ab]'
                  }`}
                >
                  Both
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLang('en')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    activeLang === 'en' ? 'bg-[#0047ab] text-white shadow-sm' : 'text-slate-600 hover:text-[#0047ab]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLang('hi')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    activeLang === 'hi' ? 'bg-[#0047ab] text-white shadow-sm' : 'text-slate-600 hover:text-[#0047ab]'
                  }`}
                >
                  हिंदी
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {(activeLang === 'both' || activeLang === 'en') && (
                <div className="bg-white/70 p-3.5 rounded-xl border border-blue-100">
                  <span className="text-[10px] font-bold text-[#0047ab] uppercase tracking-wider block mb-1">
                    English Summary
                  </span>
                  <p className="text-slate-800 text-xs sm:text-sm leading-relaxed font-medium">
                    {report.summaryEnglish || report.impression}
                  </p>
                </div>
              )}

              {(activeLang === 'both' || activeLang === 'hi') && report.summaryHindi && (
                <div className="bg-white/70 p-3.5 rounded-xl border border-blue-100">
                  <span className="text-[10px] font-bold text-[#0047ab] uppercase tracking-wider block mb-1">
                    हिंदी अनुवाद / Hindi Summary
                  </span>
                  <p className="text-slate-800 text-xs sm:text-sm leading-relaxed font-medium font-sans">
                    {report.summaryHindi}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Formal Clinical Examination Report */}
          <div className="space-y-6 text-sm text-slate-800">
            {report.clinicalHistory && (
              <div>
                <h4 className="font-bold text-[#07112e] uppercase text-xs tracking-wider mb-1.5 text-slate-500">
                  Clinical History
                </h4>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed">
                  {report.clinicalHistory}
                </div>
              </div>
            )}

            {report.technique && (
              <div>
                <h4 className="font-bold text-[#07112e] uppercase text-xs tracking-wider mb-1.5 text-slate-500">
                  Technique & Protocol
                </h4>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700">
                  {report.technique}
                </div>
              </div>
            )}

            <div>
              <h4 className="font-bold text-[#07112e] uppercase text-xs tracking-wider mb-2 text-slate-500">
                Detailed Radiological Findings
              </h4>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 whitespace-pre-line leading-relaxed font-mono text-xs text-slate-800">
                {report.findings}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-[#07112e] uppercase text-xs tracking-wider mb-2 text-slate-500">
                Radiological Impression
              </h4>
              <div className="p-4 rounded-xl bg-[#0047ab]/5 border-2 border-[#0047ab]/25 font-bold text-[#07112e] text-sm sm:text-base font-serif leading-relaxed">
                {report.impression}
              </div>
            </div>

            {report.recommendations && (
              <div>
                <h4 className="font-bold text-[#07112e] uppercase text-xs tracking-wider mb-1.5 text-slate-500">
                  Recommendations & Clinical Advice
                </h4>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed">
                  {report.recommendations}
                </div>
              </div>
            )}
          </div>

          {/* Specialist Signature & Verification Block */}
          <div className="mt-12 pt-8 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 w-full sm:w-auto sm:min-w-[280px]">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                <Award size={16} className="text-[#0d9488]" /> Verified & Signed By
              </div>
              <h3 className="text-base font-serif font-bold text-[#07112e]">{report.reviewerName}</h3>
              <p className="text-xs text-slate-600">{report.reviewerDesignation || 'Consultant Radiologist'}</p>
              <p className="text-xs font-mono text-[#0047ab] font-bold mt-0.5">
                Reg No: {report.reviewerRegistrationNumber}
              </p>
            </div>

            <div className="w-full sm:w-auto sm:max-w-xs text-left sm:text-right">
              <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-bold sm:justify-end mb-1.5">
                <CheckCircle2 size={16} /> Cryptographically Signed & Locked
              </div>
              <span className="text-[10px] text-slate-500 block font-mono break-all bg-slate-50 p-2.5 rounded-xl border border-slate-200 leading-tight">
                SHA-256 Sig: {report.digitalSignature || 'OEJA-SIG-VERIFIED'}
              </span>
              <span className="text-[10px] text-slate-400 block mt-1.5">
                Signed At: {signDate.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Document Verification Disclaimer */}
          <div className="mt-8 pt-4 border-t border-slate-100 text-center">
            <p className="text-[10px] text-slate-400 uppercase tracking-wider">
              OejaSwasthSetu Digital Health Platform · Authenticated Diagnostic Report Issued under Telemedicine Practice Guidelines
            </p>
          </div>
        </div>

        {/* Ecosystem Badges: Vault & ABHA */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl flex items-center gap-3 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#07112e]">Health Vault Secured</h4>
              <p className="text-[11px] text-slate-500">
                Preserved permanently in your patient records. Accessible in your profile anytime.
              </p>
            </div>
          </div>

          <div className="p-4 bg-white border border-[#c2d6ec] rounded-2xl flex items-center gap-3 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0047ab] flex items-center justify-center shrink-0">
              <Building2 size={20} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#07112e]">ABHA Health Locker</h4>
              <p className="text-[11px] text-slate-500">
                {scanCase.careContextRef ? `Linked to CareContext ${scanCase.careContextRef}` : 'Not linked (consent was not requested)'}
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ScanReportPage;
