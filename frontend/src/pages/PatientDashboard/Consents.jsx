import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { ShieldCheck, Globe, AlertTriangle, CheckCircle2, XCircle, Clock } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import { listConsents, withdrawConsent } from '../../services/consent.service';

const CONSENT_LABELS = {
  scan_review: 'AI Scan Review',
  vault_keep: 'Health Vault Storage',
  abha_share: 'ABHA Record Sharing',
  research: 'De-Identified Research',
};

const VISIBLE_CONSENT_TYPES = new Set(['scan_review', 'vault_keep', 'abha_share', 'research']);

const STATUS_BADGES = {
  granted: {
    label: 'Granted',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  withdrawn: {
    label: 'Withdrawn',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    Icon: XCircle,
  },
  not_granted: {
    label: 'Not Granted',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
    Icon: Clock,
  },
};

/**
 * `/consents` & `/patient/consents` management page (Phase 8).
 *
 * Automatically refreshes when `family.actingForId` changes so users can
 * inspect and withdraw consents for themselves or an authorized family profile.
 */
const Consents = () => {
  const actingForId = useSelector((state) => state.family?.actingForId || null);
  const [consents, setConsents] = useState([]);
  const [onBehalfContext, setOnBehalfContext] = useState(false);
  const [lang, setLang] = useState('en');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmType, setConfirmType] = useState(null);
  const [withdrawingType, setWithdrawingType] = useState(null);

  const fetchConsents = useCallback(async () => {
    // Clear any open withdrawal confirmation so switching profiles never leaves
    // a stale confirmation prompt active on the newly selected family member.
    setConfirmType(null);
    setLoading(true);
    setError('');
    try {
      const data = await listConsents();
      const filtered = (data.consents || []).filter((c) => VISIBLE_CONSENT_TYPES.has(c.type));
      setConsents(filtered);
      setOnBehalfContext(Boolean(data.onBehalf));
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to load consents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConsents();
  }, [fetchConsents, actingForId]);

  const handleWithdraw = async (type) => {
    setWithdrawingType(type);
    setError('');
    try {
      await withdrawConsent(type);
      setConfirmType(null);
      await fetchConsents();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to withdraw consent.');
    } finally {
      setWithdrawingType(null);
    }
  };

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8 overflow-y-auto">
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#c2d6ec] bg-white/95 p-6 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#e8f2ff] text-[#0047ab]">
                  <ShieldCheck className="h-6 w-6" />
                </span>
                <div>
                  <h1 className="text-xl font-bold text-[#07112e]">Consent Management</h1>
                  <p className="text-sm text-[#60748f]">
                    {onBehalfContext
                      ? 'Viewing legal consents for the selected family member.'
                      : 'Review or withdraw your active legal consents at any time.'}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-2 rounded-lg border border-[#c2d6ec] bg-[#f3f8ff] p-1 text-xs font-semibold">
                <Globe className="ml-1.5 h-3.5 w-3.5 text-[#0047ab]" />
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-3 py-1 transition ${
                    lang === 'en' ? 'bg-[#0047ab] text-white' : 'text-[#49617f]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang('hi')}
                  className={`rounded-md px-3 py-1 transition ${
                    lang === 'hi' ? 'bg-[#0047ab] text-white' : 'text-[#49617f]'
                  }`}
                >
                  हिंदी
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            {loading ? (
              <div className="rounded-xl border border-[#c2d6ec] bg-white/95 p-6 text-sm text-[#60748f]">
                Loading consent records...
              </div>
            ) : (
              <div className="space-y-4">
                {consents.map((item) => {
                  const badge = STATUS_BADGES[item.status] || STATUS_BADGES.not_granted;
                  const BadgeIcon = badge.Icon;
                  const wording = onBehalfContext
                    ? lang === 'hi'
                      ? item.guardianTextHi
                      : item.guardianTextEn
                    : lang === 'hi'
                      ? item.textHi
                      : item.textEn;

                  return (
                    <div
                      key={item.type}
                      className="rounded-xl border border-[#c2d6ec] bg-white/95 p-6 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <h2 className="text-base font-bold text-[#07112e]">
                              {CONSENT_LABELS[item.type] || item.type}
                            </h2>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                            >
                              <BadgeIcon className="h-3.5 w-3.5" />
                              {badge.label}
                            </span>
                            <span className="text-xs font-medium text-[#7a8da8]">
                              v{item.version}
                            </span>
                          </div>

                          {item.at && (
                            <p className="mt-1 text-xs text-[#60748f]">
                              Last updated: {new Date(item.at).toLocaleString()}
                              {item.onBehalf ? ' • Granted on behalf by guardian/family' : ''}
                              {item.withdrawnAt
                                ? ` • Withdrawn: ${new Date(item.withdrawnAt).toLocaleString()}`
                                : ''}
                            </p>
                          )}
                        </div>

                        {item.status === 'granted' && (
                          <div>
                            {confirmType === item.type ? (
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Confirm?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleWithdraw(item.type)}
                                  disabled={withdrawingType === item.type}
                                  className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                >
                                  {withdrawingType === item.type ? 'Withdrawing...' : 'Yes, Withdraw'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmType(null)}
                                  disabled={withdrawingType === item.type}
                                  className="rounded-md border border-[#c2d6ec] px-3 py-1.5 text-xs font-semibold text-[#49617f] hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmType(item.type)}
                                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                              >
                                Withdraw Consent
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="mt-4 rounded-lg border border-[#e2edf8] bg-[#f8fbff] p-3.5 text-sm leading-6 text-[#334155]">
                        {wording}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Consents;
