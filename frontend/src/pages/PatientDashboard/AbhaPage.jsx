import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Sidebar from "../../components/common/Sidebar";
import {
  getAbhaLink,
  giveAbhaConsent,
  startAbhaVerification,
  confirmAbhaVerification,
  unlinkAbha,
} from "../../services/abha.service";

// Task 7 (M1): link a verified ABHA to the patient's Oeja account.
const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const input =
  "w-full rounded-lg border border-slate-300 p-2.5 text-slate-800 focus:border-[#10265f] focus:outline-none";
const primaryBtn =
  "rounded-lg bg-[#10265f] px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
const secondaryBtn =
  "rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 disabled:opacity-50";

const messageFrom = (e, fallback) => {
  const data = e.response?.data;
  if (data?.code === "ABHA_PROFILE_MISMATCH" && data.mismatch) {
    const parts = [];
    if (data.mismatch.name) parts.push("name");
    if (data.mismatch.yearOfBirth) parts.push("year of birth");
    return `${data.message} (Mismatch: ${parts.join(" and ")}.)`;
  }
  return data?.errors?.[0]?.message || data?.message || fallback;
};

export default function AbhaPage() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState("");

  const [step, setStep] = useState("enter"); // enter | otp
  const [agree, setAgree] = useState(false);
  const [loginHint, setLoginHint] = useState("abha-number");
  const [abhaId, setAbhaId] = useState("");
  const [otpChannel, setOtpChannel] = useState("mobile");
  const [otp, setOtp] = useState("");

  const fail = (e, fallback) => {
    setError(messageFrom(e, fallback));
    setErrorCode(e.response?.data?.code || "");
  };
  const clearMessages = () => {
    setError("");
    setErrorCode("");
    setNotice("");
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await getAbhaLink());
    } catch (e) {
      fail(e, "Unable to load ABHA status.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const sendOtp = async (event) => {
    event?.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      if (!status.consentGiven) {
        await giveAbhaConsent();
        setStatus((s) => ({ ...s, consentGiven: true }));
      }
      const res = await startAbhaVerification({
        loginHint,
        abhaId: abhaId.trim(),
        otpChannel,
      });
      setNotice(res.mockHint ? `${res.message} ${res.mockHint}` : res.message);
      setOtp("");
      setStep("otp");
    } catch (e) {
      fail(e, "Could not send OTP.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (event) => {
    event.preventDefault();
    clearMessages();
    setBusy(true);
    try {
      const res = await confirmAbhaVerification(otp.trim());
      setStatus((s) => ({ ...s, link: res.link }));
      setStep("enter");
      setAbhaId("");
      setNotice("ABHA linked. Your name and year of birth matched.");
    } catch (e) {
      fail(e, "OTP verification failed.");
      const code = e.response?.data?.code;
      // These end the OTP session; send the patient back to the first step.
      if (["ABHA_TXN_EXPIRED", "ABHA_OTP_LOCKED", "ABHA_PROFILE_MISMATCH", "ABHA_ID_MISMATCH", "ABHA_LINKED_ELSEWHERE"].includes(code)) {
        setStep("enter");
      }
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    if (!window.confirm("Unlink this ABHA from your Oeja account?")) return;
    clearMessages();
    setBusy(true);
    try {
      await unlinkAbha();
      setStatus((s) => ({ ...s, link: null }));
      setNotice("ABHA unlinked.");
    } catch (e) {
      fail(e, "Could not unlink ABHA.");
    } finally {
      setBusy(false);
    }
  };

  const isNumber = loginHint === "abha-number";
  const canSend = abhaId.trim() && (status?.consentGiven || agree) && !busy;

  return (
    <div className="flex flex-col lg:flex-row min-h-[calc(100vh-64px)] bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-3xl p-5 md:p-8">
        <div className="mb-7">
          <h1 className="text-3xl font-bold text-[#10265f]">ABHA</h1>
          <p className="mt-2 text-slate-600">
            Link your Ayushman Bharat Health Account so your Oeja records can
            work with ABDM.
          </p>
        </div>

        {status && status.abdmEnv !== "production" && (
          <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {status.abdmEnv === "mock"
              ? "Mock mode: no real ABDM calls. Use OTP 123456."
              : status.abdmEnv === "sandbox"
                ? "ABDM sandbox: use test ABHAs only."
                : "ABHA linking is not enabled on this server."}
          </div>
        )}
        {error && (
          <div className="mb-5 rounded-lg bg-red-50 p-4 text-red-700">
            {error}
            {errorCode === "PROFILE_INCOMPLETE" && (
              <Link to="/patient/profile" className="ml-2 font-semibold underline">
                Go to My Profile
              </Link>
            )}
          </div>
        )}
        {notice && (
          <div className="mb-5 rounded-lg bg-emerald-50 p-4 text-emerald-800">
            {notice}
          </div>
        )}

        {loading ? (
          <p className="p-8 text-center">Loading ABHA status…</p>
        ) : !status ? null : status.link ? (
          <section className={card}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-xl font-bold text-[#10265f]">Linked ABHA</h2>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Verified
              </span>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">ABHA number</dt>
                <dd className="font-medium text-slate-800">
                  {status.link.abhaNumberMasked || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">ABHA address</dt>
                <dd className="font-medium break-all text-slate-800">
                  {status.link.abhaAddress || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Name on ABHA</dt>
                <dd className="font-medium text-slate-800">
                  {status.link.nameOnAbha || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Year of birth</dt>
                <dd className="font-medium text-slate-800">
                  {status.link.yearOfBirth || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Linked on</dt>
                <dd className="font-medium text-slate-800">
                  {new Date(status.link.linkedAt).toLocaleString()}
                </dd>
              </div>
            </dl>
            <button onClick={unlink} disabled={busy} className={`${secondaryBtn} mt-5`}>
              Unlink ABHA
            </button>
          </section>
        ) : step === "enter" ? (
          <form onSubmit={sendOtp} className={`${card} space-y-4`}>
            <h2 className="text-xl font-bold text-[#10265f]">Link your ABHA</h2>
            <fieldset className="flex flex-wrap gap-4 text-sm">
              {[
                ["abha-number", "ABHA number"],
                ["abha-address", "ABHA address"],
              ].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="loginHint"
                    checked={loginHint === value}
                    onChange={() => {
                      setLoginHint(value);
                      setAbhaId("");
                    }}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="block text-sm font-medium text-slate-700">
              {isNumber ? "14-digit ABHA number" : "ABHA address"}
              <input
                className={`${input} mt-1`}
                value={abhaId}
                onChange={(e) => setAbhaId(e.target.value)}
                placeholder={isNumber ? "91-1234-5678-9012" : "yourname@sbx"}
                inputMode={isNumber ? "numeric" : "text"}
                autoComplete="off"
                maxLength={isNumber ? 17 : 40}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Send OTP to
              <select
                className={`${input} mt-1`}
                value={otpChannel}
                onChange={(e) => setOtpChannel(e.target.value)}
              >
                <option value="mobile">Mobile number linked with ABHA</option>
                <option value="aadhaar">Mobile number linked with Aadhaar</option>
              </select>
            </label>
            {!status.consentGiven && (
              <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                />
                <span>
                  I agree that Oeja may verify my ABHA with ABDM, store my ABHA
                  number, address, name and year of birth, and link my Oeja
                  health records to my ABHA. I can unlink at any time.
                </span>
              </label>
            )}
            <p className="text-xs text-slate-500">
              Your name and year of birth on ABHA must match{" "}
              <Link to="/patient/profile" className="underline">
                My Profile
              </Link>
              .
            </p>
            <button type="submit" disabled={!canSend} className={primaryBtn}>
              {busy ? "Sending OTP…" : "Send OTP"}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className={`${card} space-y-4`}>
            <h2 className="text-xl font-bold text-[#10265f]">Enter OTP</h2>
            <label className="block text-sm font-medium text-slate-700">
              6-digit OTP
              <input
                className={`${input} mt-1 tracking-[0.4em]`}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={otp.length !== 6 || busy} className={primaryBtn}>
                {busy ? "Verifying…" : "Verify and link"}
              </button>
              <button type="button" onClick={sendOtp} disabled={busy} className={secondaryBtn}>
                Resend OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  clearMessages();
                  setStep("enter");
                }}
                disabled={busy}
                className={secondaryBtn}
              >
                Back
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
