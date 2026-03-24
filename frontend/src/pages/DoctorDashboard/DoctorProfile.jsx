import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
// --> ADDED 'Activity' to the imports below! <--
import { User, MapPin, Building2, Award, Save, Loader2, CheckCircle2, AlertCircle, IndianRupee, Briefcase, Activity } from 'lucide-react';

const DoctorProfile = () => {
  const [formData, setFormData] = useState({
    designation: '',
    hospitalName: '',
    workingLocation: '',
    specialization: '',
    experienceYears: '',
    consultationFee: '',
    bio: ''
  });
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/doctors/profile');
        // Pre-fill form with existing data from MongoDB
        setFormData({
          designation: res.data.designation || '',
          hospitalName: res.data.hospitalName || '',
          workingLocation: res.data.workingLocation || '',
          specialization: res.data.specialization || '',
          experienceYears: res.data.experienceYears || '',
          consultationFee: res.data.consultationFee || '',
          bio: res.data.bio || ''
        });
      } catch {
        setMessage({ type: 'error', text: 'Failed to load profile data.' });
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
      await api.put('/doctors/profile', formData);
      setMessage({ type: 'success', text: 'Professional profile updated successfully!' });
      
      // Clear success message after 3 seconds
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch {
      setMessage({ type: 'error', text: 'Failed to update profile. Please check your connection.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return (
    // ---> THE FIX: Added pt-20 and inline minHeight for the loading screen <---
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      <div className="flex-1 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-blue-600 animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Fetching your professional details...</p>
      </div>
    </div>
  );

  return (
    // ---> THE FIX: Added pt-20 and inline minHeight for the main layout <---
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-4xl mx-auto">
          
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Professional Profile</h1>
            <p className="text-slate-600 text-sm">Update your designation, hospital affiliation, and clinic location.</p>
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
            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                
                {/* Designation */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Award className="w-3.5 h-3.5 mr-2" /> Current Designation
                  </label>
                  <input 
                    type="text"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    placeholder="e.g. Senior Consultant Cardiologist"
                    value={formData.designation}
                    onChange={(e) => setFormData({...formData, designation: e.target.value})}
                  />
                </div>

                {/* Hospital Name */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Building2 className="w-3.5 h-3.5 mr-2" /> Primary Hospital / Clinic
                  </label>
                  <input 
                    type="text"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    placeholder="e.g. Apollo Speciality Hospital"
                    value={formData.hospitalName}
                    onChange={(e) => setFormData({...formData, hospitalName: e.target.value})}
                  />
                </div>

                {/* Working Location */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <MapPin className="w-3.5 h-3.5 mr-2" /> Working Location (City)
                  </label>
                  <input 
                    type="text"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    placeholder="e.g. Bandra, Mumbai"
                    value={formData.workingLocation}
                    onChange={(e) => setFormData({...formData, workingLocation: e.target.value})}
                  />
                </div>

                {/* Consultation Fee */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <IndianRupee className="w-3.5 h-3.5 mr-2" /> Consultation Fee (per session)
                  </label>
                  <input 
                    type="number"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    placeholder="e.g. 800"
                    value={formData.consultationFee}
                    onChange={(e) => setFormData({...formData, consultationFee: e.target.value})}
                  />
                </div>

                {/* Experience */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Briefcase className="w-3.5 h-3.5 mr-2" /> Years of Experience
                  </label>
                  <input 
                    type="number"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    value={formData.experienceYears}
                    onChange={(e) => setFormData({...formData, experienceYears: e.target.value})}
                  />
                </div>

                {/* Specialization */}
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <Activity className="w-3.5 h-3.5 mr-2" /> Primary Specialization
                  </label>
                  <input 
                    type="text"
                    required
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all text-slate-700 font-medium"
                    value={formData.specialization}
                    onChange={(e) => setFormData({...formData, specialization: e.target.value})}
                  />
                </div>
              </div>

              {/* Bio */}
              <div className="mt-8 space-y-2">
                <label className="flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                   About You / Professional Bio
                </label>
                <textarea 
                  rows="4"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all resize-none text-slate-700 text-sm leading-relaxed"
                  placeholder="Tell patients about your expertise and clinical background..."
                  value={formData.bio}
                  onChange={(e) => setFormData({...formData, bio: e.target.value})}
                />
              </div>

              <div className="mt-10 pt-6 border-t border-slate-100 flex justify-end">
                <button 
                  type="submit" 
                  disabled={saving}
                  className="px-10 py-3 bg-slate-900 text-white rounded-xl font-bold uppercase tracking-widest flex items-center justify-center space-x-2 hover:bg-blue-600 transition-all shadow-lg shadow-slate-200 disabled:opacity-70"
                >
                  {saving ? <Loader2 className="animate-spin w-5 h-5 mr-2" /> : <Save className="w-5 h-5 mr-2" />}
                  <span>{saving ? 'Updating...' : 'Save Professional Profile'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default DoctorProfile;