import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCredentials } from '../../store/slices/authSlice';
import api from '../../services/api';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import { HeartPulse, Mail, Lock, ArrowRight, Loader2, AlertCircle } from 'lucide-react';

const Login = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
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
      const response = await api.post('/auth/login', formData);
      const token = response.data.token;
      const user = response.data.user ? response.data.user : response.data;

      // Save to Redux and LocalStorage
      dispatch(setCredentials({ user, token }));
      localStorage.setItem('token', token);

      // Role-based redirection
      switch (user.role) {
        case 'Patient': navigate('/patient/dashboard'); break;
        case 'Doctor': navigate('/doctor/dashboard'); break;
        case 'Admin': navigate('/admin/dashboard'); break;
        case 'Partner': navigate('/partner/dashboard'); break;
        case 'Volunteer': navigate('/volunteer/dashboard'); break;
        default: navigate('/');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-900">
      <Navbar />
      
      <main className="flex-1 relative flex items-center justify-center px-6 py-32 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
        <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-cyan-500/20 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2"></div>
        
        <div className="relative z-10 w-full max-w-md animate-in fade-in zoom-in duration-500">
          <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-8 md:p-10 shadow-2xl">
            
            <div className="flex flex-col items-center mb-8">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center text-white mb-4 shadow-lg">
                <HeartPulse className="w-7 h-7" />
              </div>
              <h2 className="text-3xl font-bold text-white font-serif">Welcome Back</h2>
              <p className="text-indigo-200 text-sm mt-2 text-center">Sign in to your Swasthsetu account</p>
            </div>

            {error && (
              <div className="mb-6 p-4 bg-rose-500/20 border border-rose-500/30 rounded-xl flex items-center gap-3 text-rose-100 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-indigo-200 uppercase tracking-widest mb-2 ml-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-3.5 w-5 h-5 text-indigo-300" />
                  <input 
                    name="email"
                    type="email" 
                    required
                    placeholder="name@example.com"
                    className="w-full pl-12 pr-4 py-3.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder:text-indigo-300/50 outline-none focus:ring-2 focus:ring-cyan-400 focus:bg-white/10 transition-all"
                    value={formData.email}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-indigo-200 uppercase tracking-widest mb-2 ml-1">Password</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-3.5 w-5 h-5 text-indigo-300" />
                  <input 
                    name="password"
                    type="password" 
                    required
                    placeholder="••••••••"
                    className="w-full pl-12 pr-4 py-3.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder:text-indigo-300/50 outline-none focus:ring-2 focus:ring-cyan-400 focus:bg-white/10 transition-all"
                    value={formData.password}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <button 
                type="submit" 
                disabled={loading}
                className="w-full py-4 bg-white text-indigo-900 rounded-xl font-bold uppercase tracking-widest hover:bg-cyan-50 transition-all flex items-center justify-center gap-2 mt-4 shadow-xl disabled:opacity-70"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>Sign In <ArrowRight className="w-5 h-5" /></>}
              </button>
            </form>

            <div className="mt-8 pt-8 border-t border-white/10 text-center">
              <p className="text-indigo-200 text-sm">
                New to Swasthsetu? <Link to="/register" className="text-white font-bold hover:text-cyan-300 transition-colors">Create account</Link>
              </p>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Login;