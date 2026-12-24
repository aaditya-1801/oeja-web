import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { User, MapPin, Building2, Award, Save, Loader2, CheckCircle2, AlertCircle, IndianRupee, Briefcase, Activity } from 'lucide-react';

const inputClass = 'w-full border border-[#dce8f5] bg-[#f8fbff] px-4 py-2.5 font-medium text-[#07112e] outline-none placeholder:text-[#91a1b5] focus:bg-white focus:ring-2 focus:ring-[#9bdad2]';

const DoctorProfile = () => {
  const [formData, setFormData] = useState({
    designation: '',
    hospitalName: '',
    workingLocation: '',
    specialization: '',
    experienceYears: '',
    consultationFee: '',
    appointmentExtra5Fee: '',
    appointmentExtra10Fee: '',
    bio: ''
  });
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/doctors/profile');
        setFormData({
          designation: res.data.designation || '',
          hospitalName: res.data.hospitalName || '',
          workingLocation: res.data.workingLocation || '',
          specialization: res.data.specialization || '',
          experienceYears: res.data.experienceYears ?? '',
          consultationFee: res.data.consultationFee ?? '',
          appointmentExtra5Fee: res.data.appointmentExtra5Fee ?? '',
          appointmentExtra10Fee: res.data.appointmentExtra10Fee ?? '',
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

  const handleSubmit = async (e, pricingOnly = false) => {
    e.preventDefault();
    if (saving) return;
    const { consultationFee, appointmentExtra5Fee, appointmentExtra10Fee, ...profile } = formData;
    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      await api.put('/doctors/profile', pricingOnly ? { consultationFee, appointmentExtra5Fee, appointmentExtra10Fee } : profile);
      setMessage({ type: 'success', text: pricingOnly ? 'Appointment pricing saved.' : 'Professional profile updated successfully!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to update profile. Please check your connection.' });
    } finally {
      setSaving(false);
    }
  };

  const updateField = (field, value) => {
    setFormData({ ...formData, [field]: value });
  };

  if (loading) return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        <div className="relative flex flex-col items-center">
          <Loader2 className="mb-4 h-10 w-10 animate-spin text-[#0047ab]" />
          <p className="text-sm font-medium text-[#49617f]">Fetching your professional details...</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:px-10">
          <div className="mb-8">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0047ab]">Doctor Credentials</p>
            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="mt-2 text-4xl font-bold leading-tight text-[#07112e]">
              Professional Profile
            </h1>
            <p className="mt-1 text-sm text-[#49617f]">Update your designation, hospital affiliation, and clinic location.</p>
          </div>

          {message.text && (
            <div role={message.type === 'error' ? 'alert' : 'status'} className={`mb-6 flex items-center space-x-3 border p-4 shadow-sm animate-in fade-in slide-in-from-top-4 duration-300 ${
              message.type === 'success'
                ? 'border-[#9bdad2] bg-[#ddf7f4] text-[#0f8f84]'
                : 'border-red-100 bg-red-50 text-red-700'
            }`} style={{ borderRadius: 8 }}>
              {message.type === 'success' ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
              <span className="text-sm font-semibold">{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="border border-[#cfe0f3] bg-white/88 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur md:p-8" style={{ borderRadius: 8 }}>
              <div className="mb-7 flex items-start gap-4 border-b border-[#eef3f8] pb-6">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[#e8f2ff] text-[#0047ab]" style={{ borderRadius: 8 }}>
                  <User className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-[#07112e]">Clinical identity</h2>
                  <p className="mt-1 text-sm text-[#49617f]">These details appear in patient booking and consultation surfaces.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                    <Award className="mr-2 h-3.5 w-3.5" /> Current Designation
                  </label>
                  <input
                    type="text"
                    required
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    placeholder="e.g. Senior Consultant Cardiologist"
                    value={formData.designation}
                    onChange={(e) => updateField('designation', e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                    <Building2 className="mr-2 h-3.5 w-3.5" /> Primary Hospital / Clinic
                  </label>
                  <input
                    type="text"
                    required
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    placeholder="e.g. Apollo Speciality Hospital"
                    value={formData.hospitalName}
                    onChange={(e) => updateField('hospitalName', e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                    <MapPin className="mr-2 h-3.5 w-3.5" /> Working Location (City)
                  </label>
                  <input
                    type="text"
                    required
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    placeholder="e.g. Bandra, Mumbai"
                    value={formData.workingLocation}
                    onChange={(e) => updateField('workingLocation', e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                    <Briefcase className="mr-2 h-3.5 w-3.5" /> Years of Experience
                  </label>
                  <input
                    type="number"
                    required
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    value={formData.experienceYears}
                    onChange={(e) => updateField('experienceYears', e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                    <Activity className="mr-2 h-3.5 w-3.5" /> Primary Specialization
                  </label>
                  <input
                    type="text"
                    required
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    value={formData.specialization}
                    onChange={(e) => updateField('specialization', e.target.value)}
                  />
                </div>
              </div>

              <div className="mt-8 space-y-2">
                <label className="flex items-center text-[10px] font-bold uppercase tracking-widest text-[#60748f]">
                  About You / Professional Bio
                </label>
                <textarea
                  rows="4"
                  className={`${inputClass} resize-none text-sm leading-relaxed`}
                  style={{ borderRadius: 8 }}
                  placeholder="Tell patients about your expertise and clinical background..."
                  value={formData.bio}
                  onChange={(e) => updateField('bio', e.target.value)}
                />
              </div>

              <div className="mt-10 flex justify-end border-t border-[#eef3f8] pt-6">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center justify-center space-x-2 bg-[#10265f] px-10 py-3 font-bold uppercase tracking-widest text-white shadow-lg shadow-[#10265f]/15 hover:bg-[#0047ab] disabled:opacity-70"
                  style={{ borderRadius: 4 }}
                >
                  {saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Save className="mr-2 h-5 w-5" />}
                  <span>{saving ? 'Updating...' : 'Save Professional Profile'}</span>
                </button>
              </div>
            </div>
          </form>

          <form onSubmit={(event) => handleSubmit(event, true)} className="mt-6 rounded-lg border border-[#cfe0f3] bg-white/90 p-6 md:p-8">
            <div className="mb-5">
              <h2 className="flex items-center gap-2 text-lg font-black text-[#07112e]"><IndianRupee className="h-5 w-5" /> Appointment pricing</h2>
              <p className="mt-1 text-sm text-[#60748f]">Online consultations last five minutes. Add-ons apply to longer clinic visits. Clear an add-on to stop offering that duration. Your appointment slot length must fit the full visit.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {[
                ['consultationFee', 'First 5 minutes (₹)'],
                ['appointmentExtra5Fee', 'Additional 5 minutes (₹)'],
                ['appointmentExtra10Fee', 'Additional 10 minutes (₹)'],
              ].map(([key, label]) => (
                <label key={key} className="block space-y-2 text-sm font-medium text-[#60748f]">
                  <span>{label}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required={key === 'consultationFee'}
                    className={inputClass}
                    style={{ borderRadius: 8 }}
                    value={formData[key]}
                    onChange={(e) => updateField(key, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <button type="submit" disabled={saving} className="mt-5 rounded-lg bg-[#0047ab] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {saving ? 'Saving…' : 'Save pricing'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default DoctorProfile;
