
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import {
  sendVaultShareOtp,
  verifyVaultShareOtp,
  getSharedVaultRecords,
} from '../../services/vault.service';

import {
  ShieldCheck,
  FileText,
  Download,
  Loader2,
  AlertCircle,
  LockKeyhole,
  CheckCircle,
} from 'lucide-react';

const SharedVault = () => {
  const { token } = useParams();

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');

  const [otpSent, setOtpSent] = useState(false);
  const [verified, setVerified] = useState(false);

  const [, setShareSession] = useState('');
  const [records, setRecords] = useState([]);
  const [remainingOpens, setRemainingOpens] = useState(null);

  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Request OTP
  const handleSendOtp = async (event) => {
    event.preventDefault();

    if (!phone.trim()) {
      setError('Please enter your phone number.');
      return;
    }

    try {
      setSendingOtp(true);
      setError('');
      setSuccess('');

      const otpRes = await sendVaultShareOtp(token, phone.trim());

      setOtpSent(true);
      setSuccess(
        otpRes?.devOtp
          ? `OTP sent successfully. (Local testing OTP: ${otpRes.devOtp})`
          : 'OTP sent successfully. Please check your phone.'
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to send OTP. Please try again.'
      );
    } finally {
      setSendingOtp(false);
    }
  };

  // Verify OTP and load shared records
  const handleVerifyOtp = async (event) => {
    event.preventDefault();

    if (!/^\d{6}$/.test(otp)) {
      setError('Please enter a valid 6-digit OTP.');
      return;
    }

    try {
      setVerifyingOtp(true);
      setError('');
      setSuccess('');

      const verification = await verifyVaultShareOtp(
        token,
        phone.trim(),
        otp
      );

      if (!verification.shareSession) {
        throw new Error('Share session was not returned by the server.');
      }

      setShareSession(verification.shareSession);
      setVerified(true);

      await loadSharedRecords(verification.shareSession);
    } catch (err) {
      setVerified(false);
      setShareSession('');

      setError(
        err.response?.data?.message ||
        err.message ||
        'OTP verification failed.'
      );
    } finally {
      setVerifyingOtp(false);
    }
  };

  // Fetch records using short-lived share session
  const loadSharedRecords = async (session) => {
    try {
      setLoadingRecords(true);
      setError('');

      const data = await getSharedVaultRecords(token, session);

      setRecords(data.records || []);
      setRemainingOpens(
        data.remainingOpens ?? null
      );

      setSuccess('Phone verified successfully. Shared records loaded.');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to load shared medical records.'
      );

      setRecords([]);
      setVerified(false);
      setShareSession('');
    } finally {
      setLoadingRecords(false);
    }
  };

  // Open temporary signed download URL
  const handleDownload = (downloadUrl) => {
    if (!downloadUrl) {
      setError('Download link is unavailable.');
      return;
    }

    window.open(
      downloadUrl,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="min-h-screen bg-[#f3f8ff] flex items-center justify-center p-4">

      <div className="w-full max-w-3xl">

        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center p-4 rounded-2xl bg-blue-100 text-[#0047ab] mb-4">
            <ShieldCheck size={34} />
          </div>

          <h1 className="text-3xl font-bold text-[#10265f]">
            Secure Medical Records
          </h1>

          <p className="text-slate-500 mt-2">
            OejaSwasthSetu Secure Vault Sharing
          </p>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mb-5 p-4 rounded-xl bg-red-50 text-red-700 flex gap-2">
            <AlertCircle size={20} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-5 p-4 rounded-xl bg-green-50 text-green-700 flex gap-2">
            <CheckCircle size={20} className="shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* OTP Verification */}
        {!verified && (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8">

            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 rounded-xl bg-blue-50 text-[#0047ab]">
                <LockKeyhole size={23} />
              </div>

              <div>
                <h2 className="text-xl font-bold text-[#10265f]">
                  Verify Your Phone Number
                </h2>

                <p className="text-sm text-slate-500 mt-1">
                  Verify your identity to access the shared records.
                </p>
              </div>
            </div>

            {/* Phone form */}
            <form onSubmit={handleSendOtp}>

              <label className="block text-sm font-medium text-slate-700 mb-2">
                Phone Number
              </label>

              <input
                type="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError('');
                }}
                placeholder="Enter phone number with country code"
                className="w-full border border-slate-200 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-200"
                required
                disabled={otpSent}
              />

              {!otpSent && (
                <button
                  type="submit"
                  disabled={sendingOtp}
                  className="w-full mt-4 px-6 py-3 rounded-xl bg-[#0047ab] text-white font-semibold flex items-center justify-center gap-2 hover:bg-[#003783] disabled:opacity-60"
                >
                  {sendingOtp ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Sending OTP...
                    </>
                  ) : (
                    'Send OTP'
                  )}
                </button>
              )}
            </form>

            {/* OTP form */}
            {otpSent && (
              <form onSubmit={handleVerifyOtp} className="mt-6">

                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Enter 6-Digit OTP
                </label>

                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => {
                    setOtp(event.target.value.replace(/\D/g, ''));
                    setError('');
                  }}
                  placeholder="Enter OTP"
                  className="w-full border border-slate-200 rounded-xl p-3 tracking-[0.4em] text-center text-xl outline-none focus:ring-2 focus:ring-blue-200"
                  required
                />

                <button
                  type="submit"
                  disabled={verifyingOtp || otp.length !== 6}
                  className="w-full mt-4 px-6 py-3 rounded-xl bg-[#0f8f84] text-white font-semibold flex items-center justify-center gap-2 hover:bg-[#08766d] disabled:opacity-60"
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    'Verify OTP and View Records'
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtp('');
                    setError('');
                    setSuccess('');
                  }}
                  className="w-full mt-3 text-sm text-blue-700 hover:underline"
                >
                  Change phone number
                </button>
              </form>
            )}

            <div className="mt-6 p-3 rounded-xl bg-blue-50 text-blue-800 text-xs flex gap-2">
              <ShieldCheck size={17} className="shrink-0" />
              Your shared records are protected by phone verification.
              Access is limited by the link's expiry and open limit.
            </div>
          </section>
        )}

        {/* Shared Records */}
        {verified && (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 md:p-8">

            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#10265f]">
                  Shared Medical Documents
                </h2>

                <p className="text-sm text-slate-500 mt-1">
                  {records.length} document(s) shared with you
                </p>
              </div>

              <div className="flex items-center gap-2 text-green-700 text-sm">
                <ShieldCheck size={19} />
                Verified
              </div>
            </div>

            {remainingOpens !== null && (
              <p className="text-sm text-slate-500 mb-5">
                Remaining link opens: {remainingOpens}
              </p>
            )}

            {loadingRecords ? (
              <div className="flex justify-center py-12">
                <Loader2
                  size={32}
                  className="animate-spin text-blue-600"
                />
              </div>
            ) : records.length === 0 ? (
              <div className="text-center py-10">
                <FileText
                  size={42}
                  className="mx-auto text-slate-300 mb-3"
                />

                <p className="text-slate-600">
                  No shared records are available.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {records.map((record) => (
                  <div
                    key={record._id}
                    className="flex flex-wrap items-center justify-between gap-4 border border-slate-100 rounded-xl p-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-3 rounded-xl bg-blue-50 text-[#0047ab]">
                        <FileText size={22} />
                      </div>

                      <div>
                        <h3 className="font-semibold text-[#10265f]">
                          {record.type || 'Medical Document'}
                        </h3>

                        <p className="text-xs text-slate-500 mt-1">
                          {record.createdAt
                            ? new Date(record.createdAt).toLocaleDateString()
                            : 'Shared document'}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDownload(record.downloadUrl)}
                      className="px-4 py-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 flex items-center gap-2"
                    >
                      <Download size={18} />
                      Download
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 p-3 rounded-xl bg-green-50 text-green-800 text-xs flex gap-2">
              <ShieldCheck size={17} className="shrink-0" />
              Downloads use temporary signed links. Your access session
              is short-lived.
            </div>
          </section>
        )}

        <p className="text-center text-xs text-slate-400 mt-6">
          Powered by OejaSwasthSetu · Secure Vault Sharing
        </p>
      </div>
    </div>
  );
};

export default SharedVault;
