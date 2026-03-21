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
  Building2, 
  Mail, 
  Lock, 
  Phone, 
  ArrowRight, 
  Loader2, 
  AlertCircle, 
  Stethoscope, 
  IndianRupee,
  ShieldCheck,
  Truck,
  FlaskConical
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
    gender: '',
    // Doctor Specific
    specialization: '',
    consultationFee: '',
    // Partner Specific
    clinicName: '',
    licenseNumber: '',
    partnerType: '' // Hospital, Ambulance, or Chemist
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPendingApproval, setIsPendingApproval] = useState(false);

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
      
      // If the registering user is a Partner, show the pending message instead of redirecting
      if (role === 'Partner') {
        setIsPendingApproval(true);
        setLoading(false);
        return;
      }

      const token = response.data.token;
      const user = response.data.user ? response.data.user : response.data;

      dispatch(setCredentials({ user, token }));
      localStorage.setItem('token', token);

      const dashboardPath = role === 'Patient' ? '/patient/dashboard' : '/doctor/dashboard';
      navigate(dashboardPath);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create account. Ensure all fields are filled.');
    } finally {
      if (role !== 'Partner') setLoading(false);
    }
  };

  const roleOptions = [
    { id: 'Patient', icon: <User className="w-6 h-6" />, label: 'Patient' },
    { id: 'Doctor', icon: <UserRound className="w-6 h-6" />, label: 'Doctor' },
    { id: 'Partner', icon: <Building2 className="w-6 h-6" />, label: 'Partner' }
  ];

  // Success view for Partners waiting for Admin approval
  if (isPendingApproval) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-900">
        <Navbar />
        <main className="flex-1 relative flex items-center justify-center px-6 py-32 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
          <div className="relative z-10 w-full max-w-md animate-in fade-in zoom-in duration-500">
            <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-10 shadow-2xl text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto mb-6">
                <ShieldCheck className="w-10 h-10" />
              </div>
              <h2 className="text-3xl font-bold text-white font-serif mb-4">Request Submitted</h2>
              <p className="text-indigo-100 leading-relaxed mb-8">
                Thank you for joining <strong>Oeja Swasthsetu</strong>. Your partner application is now under review by our Admin team. 
                You will receive an email with your dashboard access link once approved.
              </p>
              <Link to="/" className="inline-flex items-center gap-2 text-cyan-400 font-bold hover:text-cyan-300 transition-colors">
                Return to Home <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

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
                <div className="grid grid-cols-3 gap-4">
                  {roleOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRole(opt.id)}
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

              {/* Dynamic Doctor Fields */}
              {role === 'Doctor' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 bg-cyan-500/10 border border-cyan-400/20 rounded-2xl animate-in slide-in-from-top-2 duration-300">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-cyan-300 uppercase tracking-widest ml-1">Specialization</label>
                    <div className="relative">
                      <Stethoscope className="absolute left-3 top-3 w-4 h-4 text-cyan-400" />
                      <input name="specialization" required placeholder="e.g. Cardiologist" onChange={handleChange}
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-cyan-300 uppercase tracking-widest ml-1">Consultation Fee (₹)</label>
                    <div className="relative">
                      <IndianRupee className="absolute left-3 top-3 w-4 h-4 text-cyan-400" />
                      <input name="consultationFee" type="number" required placeholder="e.g. 500" onChange={handleChange}
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                    </div>
                  </div>
                </div>
              )}

              {/* Dynamic Partner Fields */}
              {role === 'Partner' && (
                <div className="space-y-6 p-6 bg-indigo-500/10 border border-indigo-400/20 rounded-2xl animate-in slide-in-from-top-2 duration-300">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-300 uppercase tracking-widest ml-1">Partner Type</label>
                      <select name="partnerType" required onChange={handleChange}
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all appearance-none">
                        <option value="" className="bg-slate-800">Select Type</option>
                        <option value="Hospital" className="bg-slate-800">Hospital / Clinic</option>
                        <option value="Ambulance" className="bg-slate-800">Ambulance Service</option>
                        <option value="Chemist" className="bg-slate-800">Chemist Shop</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-300 uppercase tracking-widest ml-1">Entity Name</label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input name="clinicName" required placeholder="e.g. City Hospital" onChange={handleChange}
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-300 uppercase tracking-widest ml-1">License / Registration Number</label>
                    <input name="licenseNumber" required placeholder="Enter valid registration number" onChange={handleChange}
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                  </div>
                </div>
              )}

              {/* Standard Fields */}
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
                  <input name="password" type="password" required placeholder="Min. 8 characters" onChange={handleChange}
                    className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all" />
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full py-4 bg-white text-indigo-900 rounded-2xl font-bold uppercase tracking-widest hover:bg-cyan-50 hover:-translate-y-0.5 transition-all shadow-xl disabled:opacity-70"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Request Partnership"}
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