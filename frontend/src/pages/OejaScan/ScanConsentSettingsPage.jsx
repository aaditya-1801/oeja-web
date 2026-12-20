import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle, Shield, Trash2, Loader2 } from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const ScanConsentSettingsPage = () => {
  const [consents, setConsents] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [withdrawing, setWithdrawing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const liveRevision = useLiveRevision('scan records');
  useEffect(() => {
    loadConsents();
  }, [liveRevision]);

  const loadConsents = async () => {
    try {
      setLoading(true);
      const res = await oejaScanService.getMyConsents();
      setConsents(res.data.consents || []);
      setWithdrawals(res.data.withdrawals || []);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleWithdrawAllResearch = async () => {
    try {
      setWithdrawing(true);
      setError('');
      const res = await oejaScanService.withdrawResearchConsent({
        reason: 'Patient withdrew optional research consent in Settings',
      });
      setNotice(res.data.notice);
      await loadConsents();
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        <Link to="/scan" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0047ab] hover:underline uppercase mb-4">
          <ArrowLeft size={14} /> Back to OejaScan
        </Link>

        <h1 className="text-3xl font-serif font-bold text-[#07112e] mb-2">
          DPDP Consent & Research Withdrawal Settings
        </h1>
        <p className="text-xs text-slate-600 mb-6">
          Review every versioned consent you have recorded for OejaScan. You may withdraw optional Research Consent at any time to delete Copy 3 and exclude your scans from all future research exports.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={15} /> <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> <span>{notice}</span>
          </div>
        )}

        {/* Withdraw Research Consent Card */}
        <div className="bg-white border border-rose-200 rounded-2xl p-6 mb-6 shadow-sm">
          <h2 className="text-lg font-serif font-bold text-[#07112e] mb-1 flex items-center gap-2">
            <Shield size={18} className="text-rose-600" /> Optional Research Consent Withdrawal
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed mb-4">
            Withdrawing research consent immediately deletes your de-identified Research Copy (Copy 3) and adds your account to the exclusion list checked before every future dataset export.{' '}
            <strong>If your scan has already been used in research, that use cannot be undone.</strong>
          </p>
          <button
            type="button"
            disabled={withdrawing}
            onClick={handleWithdrawAllResearch}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase flex items-center gap-2 disabled:opacity-50"
          >
            {withdrawing ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
            Withdraw Research Consent & Delete Copy 3
          </button>
        </div>

        {/* Consent Ledger */}
        <div className="bg-white border border-[#c2d6ec] rounded-2xl p-6 shadow-sm mb-6">
          <h3 className="text-base font-serif font-bold text-[#07112e] mb-3">Your Versioned Consent Records</h3>
          {loading ? (
            <div className="py-8 text-center">
              <Loader2 size={22} className="animate-spin text-[#0047ab] mx-auto" />
            </div>
          ) : consents.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">No consent records yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {consents.map((c) => (
                <div key={c._id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#07112e] uppercase">
                      {c.purpose.replace(/_/g, ' ')} {c.case?.caseNo ? `· ${c.case.caseNo}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Version: {c.textVersion} · Lang: {c.language?.toUpperCase()} · Recorded: {new Date(c.consentedAt || c.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      c.withdrawnAt
                        ? 'bg-rose-100 text-rose-700'
                        : c.granted
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {c.withdrawnAt ? 'Withdrawn' : c.granted ? 'Granted' : 'Declined'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Withdrawal History */}
        {withdrawals.length > 0 && (
          <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm text-xs">
            <h3 className="font-serif font-bold text-[#07112e] text-base mb-2">Research Withdrawal Audit Trail</h3>
            {withdrawals.map((w) => (
              <div key={w._id} className="py-2 border-t border-slate-100 flex justify-between">
                <span>{w.reason} ({w.researchFilesDeletedCount} Copy-3 file(s) deleted)</span>
                <span className="text-slate-400">{new Date(w.withdrawnAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default ScanConsentSettingsPage;
