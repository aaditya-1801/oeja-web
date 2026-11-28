import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Globe, X } from 'lucide-react';
import { getConsentVersion, grantConsent } from '../../services/consent.service';
import { registerConsentGateHandler } from '../../services/consentGateBridge';

const CONSENT_TITLES = {
  scan_review: 'AI Scan Review Consent',
  vault_keep: 'Health Vault Storage Consent',
  abha_share: 'ABHA Sharing Consent',
  research: 'De-Identified Research Consent',
  llm_chat: 'AI Assistant Consent',
};

/**
 * Global `<ConsentGate />` modal (Phase 7).
 *
 * Automatically opens when `api.js` intercepts a `409 CONSENT_REQUIRED` error.
 * Displays bilingual (English / हिंदी) wording — switching to guardian wording
 * when `X-Acting-For` is active — and replays the paused request once agreed.
 */
const ConsentGate = () => {
  const [prompt, setPrompt] = useState(null);
  const [versionDoc, setVersionDoc] = useState(null);
  const [lang, setLang] = useState('en');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const resolverRef = useRef(null);

  useEffect(() => {
    const unregister = registerConsentGateHandler(({ type, version, isActingFor }) => {
      return new Promise((resolve) => {
        resolverRef.current = resolve;
        setPrompt({ type, version, isActingFor });
        setVersionDoc(null);
        setError('');
        setLoading(true);

        getConsentVersion(type)
          .then((doc) => {
            setVersionDoc(doc);
          })
          .catch((err) => {
            setError(err?.response?.data?.message || 'Unable to load consent wording.');
          })
          .finally(() => {
            setLoading(false);
          });
      });
    });

    return unregister;
  }, []);

  if (!prompt) return null;

  const closeWithResult = (approved) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setPrompt(null);
    setVersionDoc(null);
    setError('');
    if (resolve) resolve(approved);
  };

  // Assumption A3: Decline closes the modal and cancels the paused action without
  // writing `granted: false` to MongoDB so the user can re-trigger later.
  const handleDecline = () => {
    if (submitting) return;
    closeWithResult(false);
  };

  const handleAgree = async () => {
    if (submitting || !versionDoc) return;
    setSubmitting(true);
    setError('');
    try {
      await grantConsent({
        type: prompt.type,
        version: versionDoc.version,
        granted: true,
      });
      closeWithResult(true);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to record consent. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Select self vs guardian wording, and English vs Hindi, using safe JSX text interpolation.
  const wording = versionDoc
    ? prompt.isActingFor
      ? lang === 'hi'
        ? versionDoc.guardianTextHi
        : versionDoc.guardianTextEn
      : lang === 'hi'
        ? versionDoc.textHi
        : versionDoc.textEn
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-gate-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#c2d6ec] bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#e2edf8] px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#e8f2ff] text-[#0047ab]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 id="consent-gate-title" className="text-base font-bold text-[#07112e]">
                {CONSENT_TITLES[prompt.type] || 'Consent Required'}
              </h2>
              <p className="text-xs text-[#60748f]">
                Version {versionDoc?.version ?? prompt.version}
                {prompt.isActingFor ? ' • Acting on behalf of family member' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDecline}
            className="rounded-md p-1 text-[#60748f] hover:bg-slate-100 hover:text-[#07112e]"
            aria-label="Close consent dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#49617f]">
              <Globe className="h-3.5 w-3.5 text-[#0047ab]" />
              Language / भाषा
            </span>
            <div className="inline-flex rounded-lg border border-[#c2d6ec] bg-[#f3f8ff] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-3 py-1 transition ${
                  lang === 'en' ? 'bg-[#0047ab] text-white' : 'text-[#49617f] hover:text-[#07112e]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('hi')}
                className={`rounded-md px-3 py-1 transition ${
                  lang === 'hi' ? 'bg-[#0047ab] text-white' : 'text-[#49617f] hover:text-[#07112e]'
                }`}
              >
                हिंदी
              </button>
            </div>
          </div>

          {loading ? (
            <div className="rounded-lg border border-[#e2edf8] bg-[#f8fbff] p-4 text-sm text-[#60748f]">
              Loading legal consent wording...
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-[#e2edf8] bg-[#f8fbff] p-4 text-sm leading-6 text-[#1e293b]">
              {wording}
            </div>
          )}

          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#e2edf8] px-6 py-4">
          <button
            type="button"
            onClick={handleDecline}
            disabled={submitting}
            className="rounded-lg border border-[#c2d6ec] px-4 py-2 text-sm font-semibold text-[#49617f] hover:bg-slate-50 disabled:opacity-50"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={handleAgree}
            disabled={loading || submitting || !versionDoc}
            className="rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003a8c] disabled:opacity-50"
          >
            {submitting ? 'Recording...' : 'I Agree'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConsentGate;
