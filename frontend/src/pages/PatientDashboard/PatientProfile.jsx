import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { User, Droplets, Activity, Save, CheckCircle2, AlertCircle, Loader2, Phone } from 'lucide-react';

const PatientProfile = () => {
  const [formData, setFormData] = useState({
    bloodGroup: '',
    medicalHistory: '',
    phone: '',
    gender: ''
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await api.get('/patients/profile');
        const { bloodGroup, medicalHistory, user } = response.data;
        setFormData({
          bloodGroup: bloodGroup || '',
          medicalHistory: medicalHistory || '',
          phone: user?.phone || '',
          gender: user?.gender || ''
        });
      } catch {
        console.error("Failed to fetch profile data");
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      await api.put('/patients/profile', formData);
      setMessage({ type: 'success', text: 'Medical profile updated successfully!' });
    } catch {
      // Option 1: Catch block without the (err) variable to resolve ESLint warning
      setMessage({ type: 'error', text: 'Failed to update profile. Please try again.' });
    } finally {
      setSaving(false);
      // Clear message after 3 seconds
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-screen bg-slate-50">
      <div className="flex flex-col items-center space-y-4">
        <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
        <p className="text-slate-500 font-medium">Loading your profile...</p>
      </div>
    </div>
  );

  return (
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-3xl mx-auto">
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Medical Profile</h1>
            <p className="text-slate-600">Ensure your clinical details are accurate for your doctors.</p>
          </div>

          {message.text && (
            <div className={`mb-6 p-4 rounded-xl flex items-center space-x-3 animate-in fade-in slide-in-from-top-4 duration-300 ${
              message.type === 'success' 
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100 shadow-sm' 
                : 'bg-red-50 text-red-700 border border-red-100 shadow-sm'
            }`}>
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold">{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
              
              {/* Personal Details Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                {/* Gender */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Gender Selection</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <select 
                      value={formData.gender}
                      onChange={(e) => setFormData({...formData, gender: e.target.value})}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all appearance-none text-slate-700"
                    >
                      <option value="">Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                {/* Blood Group */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Blood Group</label>
                  <div className="relative">
                    <Droplets className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <select 
                      value={formData.bloodGroup}
                      onChange={(e) => setFormData({...formData, bloodGroup: e.target.value})}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all appearance-none text-slate-700 font-medium"
                    >
                      <option value="">Select Blood Group</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(group => (
                        <option key={group} value={group}>{group}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Contact Info */}
              <div className="mb-8">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Contact Number</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input 
                    type="tel"
                    placeholder="Enter your phone number"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-slate-700"
                  />
                </div>
              </div>

              {/* Medical History */}
              <div className="mb-10">
                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Medical History & Allergies</label>
                <div className="relative">
                  <Activity className="absolute left-3 top-4 w-4 h-4 text-slate-400" />
                  <textarea 
                    rows="5"
                    value={formData.medicalHistory}
                    onChange={(e) => setFormData({...formData, medicalHistory: e.target.value})}
                    placeholder="Describe any chronic conditions (Asthma, Diabetes), past surgeries, or medication allergies..."
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all resize-none text-slate-700 leading-relaxed"
                  ></textarea>
                </div>
                <div className="mt-3 flex items-start space-x-2">
                  <AlertCircle className="w-3.5 h-3.5 text-blue-500 mt-0.5" />
                  <p className="text-[10px] text-slate-400 leading-tight italic">
                    This clinical summary will be shared with doctors you consult to ensure patient safety and accurate diagnosis.
                  </p>
                </div>
              </div>

              {/* Action Button */}
              <button 
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center space-x-3 py-3.5 bg-slate-900 text-white rounded-xl font-bold uppercase tracking-widest hover:bg-blue-600 transition-all shadow-lg hover:shadow-blue-200 disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {saving ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Save className="w-5 h-5 group-hover:scale-110 transition-transform" />
                )}
                <span>{saving ? 'Saving Records...' : 'Save Medical Profile'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default PatientProfile;