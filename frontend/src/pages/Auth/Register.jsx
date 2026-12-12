import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../../store/slices/authSlice';
import api from '../../services/api';
import Footer from '../../components/common/Footer';
import { User, UserRound, HeartHandshake, Lock, ArrowRight, Loader2, AlertCircle, ChevronLeft } from 'lucide-react';

const Register = () => {
  const [role, setRole] = useState('Patient');
  const [formData, setFormData] = useState({ firstName: '', lastName: '', email: '', password: '', phone: '', dateOfBirth: '', gender: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await api.post('/auth/register', { ...formData, role });
      const token = response.data.token;
      const user = response.data.user ? response.data.user : response.data;
      dispatch(setCredentials({ user, token, refreshToken: response.data.refreshToken }));
      localStorage.setItem('token', token);
      navigate('/patient/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create account. Ensure all fields are filled.');
    } finally {
      setLoading(false);
    }
  };

  const roleOptions = [
    { id: 'Patient', icon: <User size={20} />, label: 'Patient' },
    { id: 'Doctor', icon: <UserRound size={20} />, label: 'Doctor' },
    { id: 'Helper', icon: <HeartHandshake size={20} />, label: 'Rekha Helper' },
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');
        .reg-wrap * { box-sizing: border-box; }
        .reg-input {
          width: 100%;
          padding: 12px 14px;
          font-family: 'DM Sans', sans-serif;
          font-size: .88rem;
          color: #0a1628;
          background: #f4f8fd;
          border: 1.5px solid #d4e2ef;
          border-radius: 10px;
          outline: none;
          transition: border-color .2s, background .2s;
          appearance: none;
        }
        .reg-input:focus { border-color: #0047ab; background: #fff; }
        .reg-input::placeholder { color: #9aacbf; }
        .reg-role-btn {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          padding: 16px 12px;
          border-radius: 14px;
          border: 1.5px solid #d4e2ef;
          background: #f4f8fd;
          color: #536274;
          font-family: 'DM Sans', sans-serif;
          font-size: .68rem;
          font-weight: 700;
          letter-spacing: .08em;
          text-transform: uppercase;
          cursor: pointer;
          transition: all .2s;
        }
        .reg-role-btn:hover { border-color: #0047ab; color: #0047ab; background: #edf4ff; }
        .reg-role-btn.active { border-color: #0047ab; background: #edf4ff; color: #0047ab; box-shadow: 0 4px 16px rgba(0,71,171,.12); }
        .reg-submit {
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
        .reg-submit:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 16px 40px rgba(0,71,171,.24); }
        .reg-submit:disabled { opacity: .65; cursor: not-allowed; }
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
        .reg-roles-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .reg-grid-2 { display: grid; grid-template-columns: 1fr; gap: 16px; }
        @media (min-width: 540px) {
          .reg-roles-grid { grid-template-columns: repeat(3, 1fr); gap: 12px; }
          .reg-grid-2 { grid-template-columns: 1fr 1fr; }
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin { animation: spin .8s linear infinite; }
      `}</style>

      <div className="reg-wrap" style={{ fontFamily: "'DM Sans', sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: 'rgba(255,255,255,0.96)', backdropFilter: 'blur(10px)', borderBottom: '1px solid #d5e2f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', height: 68 }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
            <img src="/logo.png" alt="Oeja Swasthsetu" style={{ width: 34, height: 34, objectFit: 'contain' }} />
            <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.35rem', fontWeight: 700, color: '#07112e' }}>
              Oeja <span style={{ color: '#0047ab' }}>Swasthsetu</span>
            </span>
          </Link>
          <Link to="/" className="back-home-btn">
            <ChevronLeft size={15} /> Back to Home
          </Link>
        </div>

        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '88px 16px 48px', position: 'relative' }}>
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,.025) 1px,transparent 1px)', backgroundSize: '52px 52px' }} />

          <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 640 }}>
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: 'clamp(22px, 5vw, 44px)' }}>

              <div style={{ textAlign: 'center', marginBottom: 36 }}>
                <span style={{ fontSize: '.65rem', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase', color: '#0d9488', display: 'block', marginBottom: 12 }}>
                  Get Started
                </span>
                <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '2.2rem', fontWeight: 600, color: '#07112e', letterSpacing: '-.02em', margin: '0 0 8px', lineHeight: 1 }}>
                  Create Account
                </h1>
                <p style={{ fontSize: '.85rem', fontWeight: 300, color: '#7a8fa3', margin: 0 }}>
                  Join OejaSwasthsetu to manage your healthcare journey
                </p>
              </div>

              {error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: 10, marginBottom: 24 }}>
                  <AlertCircle size={16} color="#e11d48" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '.82rem', color: '#be123c', fontWeight: 500 }}>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>

                <div>
                  <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 12 }}>
                    I am registering as
                  </label>
                  <div className="reg-roles-grid">
                    {roleOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`reg-role-btn${role === opt.id ? ' active' : ''}`}
                        onClick={() => {
                          if (opt.id === 'Doctor') navigate('/register-doctor');
                          else if (opt.id === 'Helper') navigate('/register-helper');
                          else setRole(opt.id);
                        }}
                      >
                        {opt.icon}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="reg-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>First Name</label>
                    <input name="firstName" required placeholder="First Name" className="reg-input" onChange={handleChange} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Last Name</label>
                    <input name="lastName" required placeholder="Last Name" className="reg-input" onChange={handleChange} />
                  </div>
                </div>

                <div className="reg-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Email Address</label>
                    <input name="email" type="email" required placeholder="Email Address" className="reg-input" onChange={handleChange} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Phone Number</label>
                    <input name="phone" required placeholder="Phone Number" className="reg-input" onChange={handleChange} />
                  </div>
                </div>

                <div className="reg-grid-2">
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Date of Birth</label>
                    <input name="dateOfBirth" type="date" required className="reg-input" onChange={handleChange} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Gender</label>
                    <select name="gender" required className="reg-input" onChange={handleChange} style={{ color: formData.gender ? '#0a1628' : '#9aacbf' }}>
                      <option value="">Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Create Password</label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={15} color="#9aacbf" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }} />
                    <input name="password" type="password" required placeholder="Min. 6 characters" className="reg-input" style={{ paddingLeft: 42 }} onChange={handleChange} />
                  </div>
                </div>

                <button type="submit" disabled={loading} className="reg-submit" style={{ marginTop: 4 }}>
                  {loading ? <Loader2 size={18} className="spin" /> : <> Create Account <ArrowRight size={16} /> </>}
                </button>
              </form>

              <div style={{ marginTop: 28, paddingTop: 24, borderTop: '1px solid #edf2f7', textAlign: 'center' }}>
                <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: 0 }}>
                  Already have an account?{' '}
                  <Link to="/login" style={{ color: '#0047ab', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
                </p>
                <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: '12px 0 0' }}>
                  Applying to be a hospital companion?{' '}
                  <Link to="/register-helper" style={{ color: '#0047ab', fontWeight: 700, textDecoration: 'none' }}>Apply as a Rekha Helper</Link>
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

export default Register;
