import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, Loader2, LockKeyhole, MessageSquareText, Phone, ShieldCheck } from 'lucide-react';
import api from '../../services/api';
import { setPhoneCredentials } from '../../store/slices/authSlice';
import Footer from '../../components/common/Footer';
import './PhoneLogin.css';

const countdown = ms => Math.max(0, Math.ceil(ms / 1000));
const duration = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function PhoneLogin() {
  const [phone, setPhone] = useState('+91 ');
  const [sentPhone, setSentPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const input = useRef(null);
  const inFlight = useRef(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const resendSeconds = countdown(resendAt - now);
  const lockedSeconds = countdown(lockedUntil - now);
  const expirySeconds = countdown(expiresAt - now);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => { input.current?.focus(); }, [step]);

  function showFailure(failure) {
    const data = failure.response?.data;
    const wait = Number(data?.retryAfter) || Number(failure.response?.headers?.['retry-after']) * 1000 || 0;
    if (data?.code === 'OTP_COOLDOWN') {
      setResendAt(Date.now() + (wait || 30000));
      setError('A code was recently requested. Please wait before sending another.');
    } else if (data?.code === 'OTP_LOCKED') {
      setLockedUntil(Date.now() + (wait || 900000));
      setError('Too many incorrect attempts. Please wait before trying again.');
    } else if (data?.code === 'OTP_RATE_LIMITED') {
      setResendAt(Date.now() + (wait || 3600000));
      setError('You’ve requested too many codes. Please wait before requesting another.');
    } else if (data?.code === 'OTP_INVALID') setError('That code is incorrect or has expired. Check it, or request a new code.');
    else if (data?.code === 'AUTH_INVALID') setError('This account can’t use patient phone login. Please use your staff sign-in flow or contact support.');
    else if (!failure.response || failure.response.status >= 500) setError('We couldn’t connect right now. Please try again in a moment.');
    else setError('We couldn’t sign you in. Please check your details and try again.');
  }

  async function sendCode(event) {
    event?.preventDefault();
    if (inFlight.current || resendSeconds || lockedSeconds) return;
    const normalized = (step === 'code' ? sentPhone : phone).replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{1,14}$/.test(normalized)) {
      setError('Enter a valid phone number with its country code, for example +91 98765 43210.');
      input.current?.focus(); return;
    }
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await api.post('/auth/phone/otp/send', { phone: normalized });
      setSentPhone(normalized); setOtp(data?.devOtp || ''); setStep('code');
      setResendAt(Date.now() + 30000); setExpiresAt(Date.now() + 300000); setNow(Date.now());
      setNotice(
        data?.devOtp
          ? `Code requested. Local Dev OTP: ${data.devOtp}`
          : 'Code requested. Check your messages for the six-digit code.'
      );
      input.current?.focus();
    } catch (failure) { showFailure(failure); }
    finally { inFlight.current = false; setBusy(false); }
  }

  async function verifyCode(event) {
    event.preventDefault();
    if (inFlight.current || lockedSeconds) return;
    if (!/^\d{6}$/.test(otp)) { setError('Enter the six-digit code from your message.'); return; }
    inFlight.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await api.post('/auth/phone/otp/verify', { phone: sentPhone, otp });
      dispatch(setPhoneCredentials(data));
      const from = location.state?.from?.pathname;
      navigate(from?.startsWith('/patient/') ? from : '/patient/dashboard', { replace: true });
    } catch (failure) { showFailure(failure); }
    finally { inFlight.current = false; setBusy(false); }
  }

  return <div className="phone-login">
    <header className="phone-login-header">
      <Link to="/" className="phone-login-brand"><img src="/logo.png" alt="" /><span>Oeja<span>SwasthSetu</span></span></Link>
      <Link to="/" className="phone-login-back"><ArrowLeft size={16} aria-hidden="true" /> Back to home</Link>
    </header>
    <main className="phone-login-main">
      <div className="phone-login-shell">
        <aside className="phone-login-story">
          <span className="phone-login-eyebrow"><span /> PATIENT ACCESS</span>
          <h1>Your care,<br />one code away.</h1>
          <p>One simple sign-in. A closer connection to your health.</p>
          <div className="phone-login-illustration" aria-hidden="true">
            <div className="phone-login-orbit" />
            <div className="phone-login-device"><div className="phone-login-speaker" /><ShieldCheck size={40} strokeWidth={1.4} /><span>Welcome to Oeja</span><div className="phone-login-dots">••••••</div><div className="phone-login-device-check"><Check size={14} /> You’re connected</div></div>
            <div className="phone-login-message"><MessageSquareText size={21} /><span>Your sign-in code<br /><strong>Just a message away</strong></span></div>
          </div>
          <div className="phone-login-benefits"><div><CheckCircle2 size={18} /><span>No password to remember</span></div><div><CheckCircle2 size={18} /><span>Your appointments and records, together</span></div></div>
          <p className="phone-login-story-note">A simpler way to stay connected to your care.</p>
        </aside>
        <section className="phone-login-form-panel" aria-labelledby="phone-login-title">
          <ol className="phone-login-steps" aria-label="Sign-in progress"><li className={step === 'phone' ? 'current' : 'complete'} aria-current={step === 'phone' ? 'step' : undefined}><span>{step === 'code' ? <Check size={13} /> : '1'}</span> Phone number</li><li className={step === 'code' ? 'current' : ''} aria-current={step === 'code' ? 'step' : undefined}><span>2</span> Verify code</li></ol>
          <div className="phone-login-icon">{step === 'phone' ? <Phone size={24} /> : <MessageSquareText size={24} />}</div>
          <h2 id="phone-login-title">{step === 'phone' ? 'Sign in with your phone' : 'Check your messages'}</h2>
          <p className="phone-login-description">{step === 'phone' ? 'Enter your mobile number. We’ll send you a one-time code to get started.' : <>Enter the six-digit code sent to <strong>{sentPhone}</strong>.</>}</p>
          {step === 'code' && <button type="button" className="phone-login-text-button" disabled={busy} onClick={() => { setStep('phone'); setPhone(sentPhone); setOtp(''); setError(''); setNotice(''); }}>Change phone number</button>}
          {error && <div className="phone-login-error" role="alert" id="phone-login-error">{error}</div>}
          {notice && <p className="phone-login-notice" role="status">{notice}</p>}
          <form onSubmit={step === 'phone' ? sendCode : verifyCode} noValidate aria-busy={busy}>
            <label htmlFor="phone-login-input">{step === 'phone' ? 'Mobile number' : 'Verification code'}</label>
            <div className={`phone-login-input-wrap ${step === 'code' ? 'is-code' : ''}`}>
              {step === 'phone' && <Phone size={18} aria-hidden="true" />}
              <input ref={input} id="phone-login-input" type={step === 'phone' ? 'tel' : 'text'} inputMode={step === 'phone' ? 'tel' : 'numeric'} autoComplete={step === 'phone' ? 'tel' : 'one-time-code'}
                value={step === 'phone' ? phone : otp} onChange={event => { if (step === 'phone') setPhone(event.target.value); else setOtp(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                placeholder={step === 'phone' ? '+91 98765 43210' : '000000'} maxLength={step === 'phone' ? 24 : 6} disabled={busy} aria-invalid={!!error} aria-describedby={`phone-login-hint${error ? ' phone-login-error' : ''}`} />
            </div>
            <p id="phone-login-hint" className="phone-login-hint">{step === 'phone' ? 'Include your country code, for example +91 for India.' : expirySeconds ? <><Clock3 size={13} aria-hidden="true" /> Code expires in {duration(expirySeconds)}</> : 'Your code has expired. Request a new code below.'}</p>
            <button className="phone-login-submit" disabled={busy || lockedSeconds > 0 || (step === 'phone' && resendSeconds > 0) || (step === 'code' && (!expirySeconds || otp.length !== 6))} type="submit">
              {busy ? <><Loader2 className="phone-login-spinner" size={18} /> Please wait…</> : lockedSeconds ? `Try again in ${duration(lockedSeconds)}` : step === 'phone' ? <>{resendSeconds ? `Send again in ${duration(resendSeconds)}` : 'Send verification code'}<ArrowRight size={17} /></> : <>Verify & continue<ArrowRight size={17} /></>}
            </button>
          </form>
          {step === 'code' && <div className="phone-login-resend">Didn’t receive a code? <button type="button" onClick={sendCode} disabled={busy || resendSeconds > 0 || lockedSeconds > 0}>{resendSeconds ? `Resend in ${duration(resendSeconds)}` : 'Resend code'}</button></div>}
          <p className="phone-login-privacy"><LockKeyhole size={14} aria-hidden="true" /> Keep your code private. Never share it with anyone.</p>
          <div className="phone-login-alternative"><span>Prefer using your password?</span><Link to="/login">Sign in with email <ArrowRight size={14} /></Link></div>
          <p className="phone-login-new">New here? Verifying your number creates your patient account.</p>
        </section>
      </div>
    </main>
    <Footer />
  </div>;
}
