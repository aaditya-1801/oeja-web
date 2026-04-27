import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../../store/slices/authSlice';
import api from '../../services/api';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import { 
  User, 
  UserRound, 
  Users,
  Building2, 
  Lock, 
  ArrowRight, 
  Loader2, 
  AlertCircle
} from 'lucide-react';

const Register = () => {
  const [role, setRole] = useState('Patient');
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
    dateOfBirth: '',
    gender: ''
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const navigate = useNavigate();
  const dispatch = useDispatch();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await api.post('/auth/register', { ...formData, role });
      const token = response.data.token;
      const user = response.data.user ? response.data.user : response.data;

      dispatch(setCredentials({ user, token }));
      localStorage.setItem('token', token);

      if (user.role === 'Volunteer') {
        navigate('/volunteer/dashboard');
      } else {
        navigate('/patient/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create account. Ensure all fields are filled.');
    } finally {
      setLoading(false);
    }
  };

  const roleOptions = [
    { id: 'Patient', icon: <User className="w-6 h-6" />, label: 'Patient' },
    { id: 'Doctor', icon: <UserRound className="w-6 h-6" />, label: 'Doctor' },
    { id: 'Partner', icon: <Building2 className="w-6 h-6" />, label: 'Partner' },
    { id: 'Volunteer', icon: <Users className="w-6 h-6" />, label: 'Volunteer' }
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-900">
      <Navbar />
      <main className="flex-1 relative flex items-center justify-center px-6 py-32 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
        
        <div className="relative z-10 w-full max-w-2xl animate-in fade-in zoom-in duration-500">
          <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-8 md:p-12 shadow-2xl">
            
            <div className="text-center mb-10">
              <h2 className="text-3xl font-bold text-white font-serif">Create Account</h2>
              <p className="text-indigo-200 text-sm mt-2">Join SwasthSetu to manage your healthcare journey</p>
            </div>

            {error && (
              <div className="mb-6 p-4 bg-rose-500/20 border border-rose-500/30 rounded-xl flex items-center gap-3 text-rose-100 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Role Selector */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">I am registering as</label>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {roleOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'Doctor') {
                          navigate('/register-doctor');
                        } else if (opt.id === 'Partner') {
                          navigate('/register-partner'); // <-- NOW REDIRECTS TO NEW PAGE
                        } else {
                          setRole(opt.id);
                        }
                      }}
                      className={`flex flex-col items-center gap-2 p-4 rounded-2xl border transition-all ${
                        role === opt.id 
                        ? 'bg-white/20 border-cyan-400 text-white shadow-lg shadow-cyan-500/20' 
                        : 'bg-white/5 border-white/10 text-indigo-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.icon}
                      <span className="text-xs font-bold tracking-wider">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Standard Patient Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">First Name</label>
                  <input name="firstName" required placeholder="John" onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Last Name</label>
                  <input name="lastName" required placeholder="Doe" onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Email Address</label>
                  <input name="email" type="email" required placeholder="john@example.com" onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Phone Number</label>
                  <input name="phone" required placeholder="+91 98765 43210" onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Date of Birth</label>
                  <input name="dateOfBirth" type="date" required onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all appearance-none" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Gender</label>
                  <select name="gender" required onChange={handleChange}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all appearance-none">
                    <option value="" className="bg-slate-800">Select Gender</option>
                    <option value="Male" className="bg-slate-800">Male</option>
                    <option value="Female" className="bg-slate-800">Female</option>
                    <option value="Other" className="bg-slate-800">Other</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Create Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3.5 w-4 h-4 text-indigo-300" />
                  <input name="password" type="password" required placeholder="Min. 6 characters" onChange={handleChange}
                    className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full py-4 bg-white text-indigo-900 rounded-2xl font-bold uppercase tracking-widest hover:bg-cyan-50 hover:-translate-y-0.5 transition-all shadow-xl disabled:opacity-70"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Create Account'}
              </button>
            </form>

            <p className="mt-8 text-center text-indigo-200 text-sm">
              Already have an account? <Link to="/login" className="text-white font-bold hover:text-cyan-300 transition-colors">Sign in</Link>
            </p>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Register;