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
    <div className="flex items-center justify-center h-screen" style={{ background: '#eef3fb' }}>
      <div className="flex flex-col items-center space-y-4">
        <Loader2 className="w-10 h-10 animate-spin" style={{ color: '#0047ab' }} />
        <p className="text-[#3d5070] font-medium text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
          Loading your profile...
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen" style={{ background: '#eef3fb' }}>
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-3xl mx-auto">
          <div className="mb-8">
            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
              Medical <span className="text-3xl font-bold text-[#07112e]" >Profile</span>
            </h1>
            <p className="mt-1.5 text-[#3d5070] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              Ensure your clinical details are accurate for your doctors.
            </p>
          </div>

          {message.text && (
            <div
              className="mb-6 p-4 rounded-xl flex items-center space-x-3 border"
              style={
                message.type === 'success'
                  ? { background: 'rgba(13,148,136,0.06)', borderColor: 'rgba(13,148,136,0.2)', color: '#0d9488' }
                  : { background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#e11d48' }
              }
            >
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold" style={{ fontFamily: "'DM Sans', sans-serif" }}>{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-white border rounded-2xl p-8 shadow-sm" style={{ borderColor: '#dce8f5' }}>
              
              {/* Personal Details Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                {/* Gender */}
                <div>
                  <label
                    className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                    style={{ color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}
                  >
                    Gender Selection
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#0047ab' }} />
                    <select
                      value={formData.gender}
                      onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all appearance-none text-[#07112e] border"
                      style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                      onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                      onBlur={(e) => (e.target.style.boxShadow = 'none')}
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
                  <label
                    className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                    style={{ color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}
                  >
                    Blood Group
                  </label>
                  <div className="relative">
                    <Droplets className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#e11d48' }} />
                    <select
                      value={formData.bloodGroup}
                      onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all appearance-none text-[#07112e] font-medium border"
                      style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                      onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                      onBlur={(e) => (e.target.style.boxShadow = 'none')}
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
                <label
                  className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                  style={{ color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}
                >
                  Contact Number
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#0d9488' }} />
                  <input
                    type="tel"
                    placeholder="Enter your phone number"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all text-[#07112e] border"
                    style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                    onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                    onBlur={(e) => (e.target.style.boxShadow = 'none')}
                  />
                </div>
              </div>

              {/* Medical History */}
              <div className="mb-10">
                <label
                  className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                  style={{ color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}
                >
                  Medical History &amp; Allergies
                </label>
                <div className="relative">
                  <Activity className="absolute left-3 top-4 w-4 h-4" style={{ color: '#0047ab' }} />
                  <textarea
                    rows="5"
                    value={formData.medicalHistory}
                    onChange={(e) => setFormData({ ...formData, medicalHistory: e.target.value })}
                    placeholder="Describe any chronic conditions (Asthma, Diabetes), past surgeries, or medication allergies..."
                    className="w-full pl-10 pr-4 py-3 rounded-xl outline-none transition-all resize-none text-[#07112e] leading-relaxed border"
                    style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                    onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                    onBlur={(e) => (e.target.style.boxShadow = 'none')}
                  ></textarea>
                </div>
                <div className="mt-3 flex items-start space-x-2">
                  <AlertCircle className="w-3.5 h-3.5 mt-0.5" style={{ color: '#0d9488' }} />
                  <p className="text-[10px] leading-tight italic" style={{ color: '#94a3b8', fontFamily: "'DM Sans', sans-serif" }}>
                    This clinical summary will be shared with doctors you consult to ensure patient safety and accurate diagnosis.
                  </p>
                </div>
              </div>

              {/* Action Button */}
              <button
                type="submit"
                disabled={saving}
                className="w-full flex items-center justify-center space-x-3 py-3.5 rounded-xl font-bold uppercase tracking-widest transition-colors disabled:opacity-50 disabled:cursor-not-allowed group"
                style={{ background: '#0047ab', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                onMouseEnter={(e) => !saving && (e.currentTarget.style.background = '#003a8c')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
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