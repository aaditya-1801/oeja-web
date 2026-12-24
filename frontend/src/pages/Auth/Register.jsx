import { RegistrationEmailCode } from './RegistrationEmailCode';
import { useRegistrationEmailCode } from './useRegistrationEmailCode';
import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../services/api';
import Footer from '../../components/common/Footer';
import { User, UserRound, Users, Building2, Lock, ArrowRight, Loader2, AlertCircle, ChevronLeft } from 'lucide-react';

const Register = () => {
  const [role, setRole] = useState('Patient');
  const [formData, setFormData] = useState({ firstName: '', lastName: '', email: '', password: '', phone: '', dateOfBirth: '', gender: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const verification = useRegistrationEmailCode(formData.email, 'patient');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const verificationToken = await verification.verify();
      if (!verificationToken) return;
      const headers = { 'X-Registration-Verification': verificationToken };
      await api.post('/auth/register', { ...formData, role }, { headers });
      navigate('/login', { replace: true, state: { registered: true } });
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_VERIFICATION_REQUIRED') verification.reset();
      setError(err.response?.data?.message || 'Failed to create account. Ensure all fields are filled.');
    } finally {
      setLoading(false);
    }
  };

  const roleOptions = [
    { id: 'Patient',   icon: <User size={20} />,      label: 'Patient' },
    { id: 'Doctor',    icon: <UserRound size={20} />,  label: 'Doctor' },
    { id: 'Partner',   icon: <Building2 size={20} />,  label: 'Partner' },
    { id: 'Volunteer', icon: <Users size={20} />,      label: 'Volunteer' },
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
        .reg-role-btn:disabled { cursor: not-allowed; border-style: dashed; }
        .reg-role-btn:enabled:hover { border-color: #0047ab; color: #0047ab; background: #edf4ff; }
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
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin { animation: spin .8s linear infinite; }
      `}</style>

      <div className="reg-wrap" style={{ fontFamily: "'DM Sans', sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

        {/* Back to Home — top right */}
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: '#fff', borderBottom: '1px solid #e2eaf3', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 32px', height: 64 }}>
  <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'DM Sans', sans-serif", fontSize: '.82rem', fontWeight: 600, color: '#4a5568', textDecoration: 'none' }}>
    <ChevronLeft size={15} /> Back to Home
  </Link>
</div>

        <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '100px 24px 60px', position: 'relative' }}>
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,.025) 1px,transparent 1px)', backgroundSize: '52px 52px' }} />

          <div style={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 640 }}>
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: '48px 44px' }}>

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
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
                    {roleOptions.map((opt) => (
                      <button
                        key={opt.id}
                        disabled={opt.id === 'Partner'}
                        type="button"
                        className={`reg-role-btn${role === opt.id ? ' active' : ''}`}
                        onClick={() => {
                          if (opt.id === 'Doctor') navigate('/register-doctor');
                          else setRole(opt.id);
                        }}
                      >
                        {opt.icon}
                        {opt.label}
                        {opt.id === 'Partner' && <small>Coming soon</small>}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>First Name</label>
                    <input name="firstName" required placeholder="First Name" className="reg-input" onChange={handleChange} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Last Name</label>
                    <input name="lastName" required placeholder="Last Name" className="reg-input" onChange={handleChange} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Email Address</label>
                    <input name="email" type="email" required placeholder="Email Address" className="reg-input" onChange={handleChange} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 }}>Phone Number</label>
                    <input name="phone" required placeholder="Phone Number" className="reg-input" onChange={handleChange} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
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

                <RegistrationEmailCode verification={verification} disabled={loading} className="reg-input" />
                <button type="submit" disabled={loading} className="reg-submit" style={{ marginTop: 4 }}>
                  {loading ? <Loader2 size={18} className="spin" /> : <> {verification.awaitingCode ? 'Verify and create account' : 'Create Account'} <ArrowRight size={16} /> </>}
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
