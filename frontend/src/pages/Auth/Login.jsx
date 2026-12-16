import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCredentials, setPhoneCredentials } from '../../store/slices/authSlice';
import api from '../../services/api';
import Footer from '../../components/common/Footer';
import { Mail, Lock, Eye, EyeOff, ArrowRight, Loader2, AlertCircle, ChevronLeft } from 'lucide-react';

const Login = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [staffChallengeToken, setStaffChallengeToken] = useState('');
  const [staffOtp, setStaffOtp] = useState('');
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const navigateForRole = (user) => {
    switch (user.role) {
      case 'Patient': navigate('/patient/dashboard'); break;
      case 'Doctor': navigate('/doctor/dashboard'); break;
      case 'Admin': navigate('/admin/dashboard'); break;
      case 'Helper': navigate('/rekha/helper'); break;
      case 'Researcher': navigate('/research/datasets'); break;
      default: navigate('/');
    }
  };

  const isReturnPathAllowedForRole = (path, role) => {
    if (!path || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return false;
    if (path.startsWith('/login') || path.startsWith('/register') || path.startsWith('/unauthorized')) return false;
    if (path.startsWith('/patient')) return role === 'Patient';
    if (path.startsWith('/doctor')) return role === 'Doctor';
    if (path.startsWith('/admin')) return role === 'Admin';
    if (path.startsWith('/rekha/helper')) return role === 'Helper';
    if (path.startsWith('/radiology')) return role === 'Doctor' || role === 'Admin';
    if (path.startsWith('/research/datasets')) return role === 'Researcher' || role === 'Admin';
    return true;
  };

  const navigateAfterLogin = (user) => {
    const returnTo = sessionStorage.getItem('auth:returnTo');
    if (returnTo) sessionStorage.removeItem('auth:returnTo');
    if (isReturnPathAllowedForRole(returnTo, user.role)) {
      navigate(returnTo, { replace: true });
      return;
    }
    navigateForRole(user);
  };

  const formatStaffAuthError = (err, fallback) => {
    const data = err.response?.data;
    const waitMs = Number(data?.retryAfter) || Number(err.response?.headers?.['retry-after']) * 1000 || 0;
    const waitSeconds = Math.max(1, Math.ceil(waitMs / 1000));
    if (data?.code === 'OTP_COOLDOWN') {
      return `A verification code was recently sent. Please wait ${waitSeconds}s and try again.`;
    }
    if (data?.code === 'OTP_LOCKED') {
      return 'Too many incorrect verification attempts. Please wait before trying again.';
    }
    if (data?.code === 'OTP_RATE_LIMITED' || data?.code === 'STAFF_RATE_LIMITED') {
      return 'Too many sign-in attempts. Please wait a little while before trying again.';
    }
    if (data?.code === 'OTP_INVALID') {
      return 'That verification code is incorrect or has expired. Please try again.';
    }
    return data?.message || fallback;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (staffChallengeToken && !/^\d{6}$/.test(staffOtp)) {
      setError('Enter the six-digit verification code.');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    try {
      if (staffChallengeToken) {
        const { data } = await api.post('/auth/phone/staff/otp', {
          challengeToken: staffChallengeToken,
          otp: staffOtp,
        });
        dispatch(setPhoneCredentials(data));
        setStaffChallengeToken('');
        navigateAfterLogin(data.user);
        return;
      }

      const payload = { ...formData, email: formData.email.trim() };
      const response = await api.post('/auth/login', payload);
      const token = response.data.token;
      const user = response.data.user ? response.data.user : response.data;

      // Guard: Doctors must be approved by Admin before dashboard access
      if (user.role === 'Doctor' && user.status === 'Pending') {
        setError('Your account is pending Admin approval. You will be notified once your application has been reviewed.');
        setLoading(false);
        return;
      }

      if (user.role === 'Doctor' && user.status === 'Rejected') {
        setError('Your application has been rejected. Please contact support for more information.');
        setLoading(false);
        return;
      }

      dispatch(setCredentials({ user, token, refreshToken: response.data.refreshToken }));
      localStorage.setItem('token', token);
      navigateAfterLogin(user);
    } catch (err) {
      if (!staffChallengeToken && err.response?.data?.code === 'STAFF_2FA_REQUIRED') {
        try {
          const payload = { ...formData, email: formData.email.trim() };
          const { data } = await api.post('/auth/phone/staff/login', payload);
          setStaffChallengeToken(data.challengeToken);
          setStaffOtp(data.devOtp || '');
          setNotice(
            data.devOtp
              ? `A verification code was sent to your staff phone. Dev OTP: ${data.devOtp}`
              : 'A verification code was sent to the phone number on your staff account.'
          );
        } catch (challengeError) {
          setError(formatStaffAuthError(challengeError, 'Staff sign-in is temporarily unavailable. Please try again.'));
        }
      } else {
        setError(formatStaffAuthError(err, 'Something went wrong. Please try again.'));
      }
    } finally {
      setLoading(false);
    }
  };


  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');
        .login-wrap * { box-sizing: border-box; }
        .login-input {
          width: 100%;
          padding: 13px 14px 13px 44px;
          font-family: 'DM Sans', sans-serif;
          font-size: .88rem;
          font-weight: 400;
          color: #0a1628;
          background: #f4f8fd;
          border: 1.5px solid #d4e2ef;
          border-radius: 10px;
          outline: none;
          transition: border-color .2s, background .2s;
        }
        .login-input:focus { border-color: #0047ab; background: #fff; }
        .login-input::placeholder { color: #9aacbf; }
        .login-input-password { padding-right: 44px; }
        .login-pw-toggle {
          position: absolute;
          right: 12px;
          top: 50%;
          transform: translateY(-50%);
          background: none;
          border: none;
          padding: 4px;
          margin: 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #9aacbf;
          cursor: pointer;
          border-radius: 6px;
        }
        .login-pw-toggle:hover { color: #0047ab; }
        .login-submit {
          width: 100%;
          padding: 15px;
          background: linear-gradient(135deg, #0057d9, #0047ab);
          color: #fff;
          font-family: 'DM Sans', sans-serif;
          font-size: .76rem;
          font-weight: 700;
          letter-spacing: .1em;
          text-transform: uppercase;
          border: none;
          border-radius: 12px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          transition: all .25s;
          box-shadow: 0 10px 30px rgba(0,71,171,.18);
        }
        .login-submit:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 16px 40px rgba(0,71,171,.24); }
        .login-submit:disabled { opacity: .65; cursor: not-allowed; }
        .back-home-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-family: 'DM Sans', sans-serif;
          font-size: .78rem;
          font-weight: 600;
          color: #536274;
          text-decoration: none;
          padding: 8px 14px;
          border-radius: 8px;
          border: 1.5px solid #d4e2ef;
          background: #fff;
          transition: all .2s;
        }
        .back-home-btn:hover { border-color: #0047ab; color: #0047ab; background: #edf4ff; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin { animation: spin .8s linear infinite; }
      `}</style>

      <div className="login-wrap oeja-grid-surface" style={{ fontFamily: "'DM Sans', sans-serif", minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(10px)', borderBottom: '1px solid #d5e2f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: 68 }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
            <img src="/logo.png" alt="Oeja Swasthsetu" style={{ width: 34, height: 34, objectFit: 'contain' }} />
            <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.45rem', fontWeight: 800, color: '#0047ab' }}>
              Oeja Swasthsetu
            </span>
          </Link>
          <Link to="/" className="back-home-btn">
            <ChevronLeft size={15} /> Back to Home
          </Link>
        </div>

        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '88px 16px 40px', position: 'relative' }}>
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,.025) 1px,transparent 1px)', backgroundSize: '52px 52px' }} />

          <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 440 }}>
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: 'clamp(24px, 6vw, 44px)' }}>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 36 }}>
                <div style={{ marginBottom: 20 }}>
                  <img src="/logo.png" alt="OejaSwasthsetu Logo" style={{ width: 64, height: 64, objectFit: 'contain' }} />
                </div>
                <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '2.2rem', fontWeight: 600, color: '#07112e', letterSpacing: '-.02em', margin: '0 0 6px', lineHeight: 1 }}>
                  Welcome Back
                </h1>
                <p style={{ fontSize: '.85rem', fontWeight: 300, color: '#7a8fa3', margin: 0 }}>
                  Sign in to your OejaSwasthsetu account
                </p>
              </div>

              {error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: 10, marginBottom: 24 }}>
                  <AlertCircle size={16} color="#e11d48" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '.82rem', color: '#be123c', fontWeight: 500 }}>{error}</span>
                </div>
              )}
              {notice && <p role="status" style={{ padding: '12px 16px', background: '#e8f2ff', border: '1.5px solid #a9c8ef', borderRadius: 10, marginBottom: 24, fontSize: '.82rem', color: '#12345f' }}>{notice}</p>}

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {staffChallengeToken ? (
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Staff verification code</label>
                    <input
                      name="staffOtp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      placeholder="000000"
                      className="login-input"
                      value={staffOtp}
                      onChange={(event) => setStaffOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                    <p style={{ fontSize: '.78rem', color: '#7a8fa3', marginTop: 8 }}>Enter the six-digit code sent to your registered staff phone.</p>
                    <button type="button" onClick={() => { setStaffChallengeToken(''); setStaffOtp(''); setError(''); setNotice(''); }} style={{ marginTop: 8, border: 0, background: 'none', color: '#0047ab', cursor: 'pointer', fontSize: '.8rem', fontWeight: 600 }}>
                      Use a different account
                    </button>
                  </div>
                ) : <>
                <div>
                  <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Email Address</label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} color="#9aacbf" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
                    <input name="email" type="email" required placeholder="name@example.com" className="login-input" value={formData.email} onChange={handleChange} />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Password</label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={16} color="#9aacbf" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="••••••••"
                      className="login-input login-input-password"
                      value={formData.password}
                      onChange={handleChange}
                    />
                    <button
                      type="button"
                      className="login-pw-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
                </>}

                <button type="submit" disabled={loading} className="login-submit" style={{ marginTop: 4 }}>
                  {loading ? <Loader2 size={18} className="spin" /> : <>{staffChallengeToken ? 'Verify and sign in' : 'Sign in'} <ArrowRight size={16} /></>}
                </button>
              </form>

              <Link to="/login/phone" style={{ display: 'block', marginTop: 16, color: '#0047ab', fontSize: '.84rem', fontWeight: 600, textAlign: 'center' }}>
                Sign in with a phone number
              </Link>

              <div style={{ marginTop: 28, paddingTop: 24, borderTop: '1px solid #edf2f7', textAlign: 'center' }}>
                <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: 0 }}>
                  New to OejaSwasthsetu?{' '}
                  <Link to="/register" style={{ color: '#0047ab', fontWeight: 700, textDecoration: 'none' }}>Create account</Link>
                </p>
              </div>

            </div>
          </div>
        </main>

        <Footer />
      </div>
    </>
  );
};

export default Login;
