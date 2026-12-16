import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { getPatientFamilyAccess } from '../../services/rekha.service';
import {
  User,
  Droplets,
  Activity,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Phone,
  Pencil,
  Users,
  ShieldCheck,
  Mail,
} from 'lucide-react';

const PatientProfile = () => {
  const { user: authUser } = useSelector((state) => state.auth);
  const [formData, setFormData] = useState({
    bloodGroup: '',
    medicalHistory: '',
    phone: '',
    gender: '',
  });
  const [accountInfo, setAccountInfo] = useState({
    firstName: authUser?.firstName || '',
    lastName: authUser?.lastName || '',
    email: authUser?.email || '',
  });
  const [hasSavedProfile, setHasSavedProfile] = useState(false);
  const [isEditing, setIsEditing] = useState(true);
  const [sharedAccess, setSharedAccess] = useState([]);
  const [sharedAccessLoading, setSharedAccessLoading] = useState(true);
  const [sharedAccessError, setSharedAccessError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const messageTimerRef = useRef(null);

  useEffect(() => {
    const fetchProfileAndAccess = async () => {
      const [profileResult, accessResult] = await Promise.allSettled([
        api.get('/patients/profile'),
        getPatientFamilyAccess(),
      ]);

      if (profileResult.status === 'fulfilled') {
        const { bloodGroup, medicalHistory, user } = profileResult.value.data || {};
        const nextForm = {
          bloodGroup: bloodGroup || '',
          medicalHistory: medicalHistory || '',
          phone: user?.phone || authUser?.phone || '',
          gender: user?.gender || '',
        };
        setFormData(nextForm);
        setAccountInfo({
          firstName: user?.firstName || authUser?.firstName || '',
          lastName: user?.lastName || authUser?.lastName || '',
          email: user?.email || authUser?.email || '',
        });

        const profileExists = Boolean(bloodGroup || medicalHistory || user?.gender);
        setHasSavedProfile(profileExists);
        setIsEditing(!profileExists);
      } else {
        setFormData((prev) => ({
          ...prev,
          phone: authUser?.phone || prev.phone,
        }));
        setHasSavedProfile(false);
        setIsEditing(true);
      }

      if (accessResult.status === 'fulfilled') {
        setSharedAccess(accessResult.value.data?.access || []);
        setSharedAccessError('');
      } else {
        setSharedAccess([]);
        setSharedAccessError('Shared access details are currently unavailable.');
      }

      setSharedAccessLoading(false);
      setLoading(false);
    };

    fetchProfileAndAccess();

    return () => {
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    };
  }, [authUser?.email, authUser?.firstName, authUser?.lastName, authUser?.phone]);

  const showTimedMessage = (type, text) => {
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    setMessage({ type, text });
    messageTimerRef.current = setTimeout(() => setMessage({ type: '', text: '' }), 3500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      const response = await api.put('/patients/profile', formData);
      const savedPatient = response.data?.patient;
      if (savedPatient) {
        const savedUser = savedPatient.user || {};
        setFormData({
          bloodGroup: savedPatient.bloodGroup || '',
          medicalHistory: savedPatient.medicalHistory || '',
          phone: savedUser.phone ?? formData.phone,
          gender: savedUser.gender ?? formData.gender,
        });
        setAccountInfo((prev) => ({
          firstName: savedUser.firstName || prev.firstName,
          lastName: savedUser.lastName || prev.lastName,
          email: savedUser.email || prev.email,
        }));
      }
      setHasSavedProfile(true);
      setIsEditing(false);
      showTimedMessage('success', 'Medical profile saved successfully!');
    } catch (err) {
      const errorText = err.response?.data?.message || 'Failed to update profile. Please try again.';
      showTimedMessage('error', errorText);
    } finally {
      setSaving(false);
    }
  };

  const fullName = [accountInfo.firstName, accountInfo.lastName].filter(Boolean).join(' ').trim() || 'Patient';

  if (loading) return (
    <div className="flex items-center justify-center h-screen bg-[#f3f8ff]">
      <div className="flex flex-col items-center space-y-4">
        <Loader2 className="w-10 h-10 animate-spin" style={{ color: '#0047ab' }} />
        <p className="text-[#49617f] font-medium text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
          Loading your profile...
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-4 sm:p-6 lg:p-8">
          <div className="max-w-3xl mx-auto">
            <div className="mb-8">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                Medical <span className="text-3xl font-bold text-[#07112e]">Profile</span>
              </h1>
              <p className="mt-1.5 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Ensure your clinical details are accurate for your doctors.
              </p>
            </div>

            {message.text && (
              <div
                className="mb-6 p-4 rounded-xl flex items-center space-x-3 border"
                style={
                  message.type === 'success'
                    ? { background: 'rgba(20,163,151,0.08)', borderColor: 'rgba(20,163,151,0.22)', color: '#14a397' }
                    : { background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#e11d48' }
                }
              >
                {message.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertCircle className="w-5 h-5 shrink-0" />}
                <span className="text-sm font-semibold" style={{ fontFamily: "'DM Sans', sans-serif" }}>{message.text}</span>
              </div>
            )}

            {isEditing ? (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div
                  className="bg-white/95 border rounded-2xl p-4 sm:p-6 lg:p-8"
                  style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                >
                  {/* Personal Details Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    {/* Gender */}
                    <div>
                      <label
                        className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                        style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        Gender Selection
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#0047ab' }} />
                        <select
                          value={formData.gender}
                          onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all appearance-none text-[#07112e] border"
                          style={{ background: '#f4f8fd', borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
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
                        style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        Blood Group
                      </label>
                      <div className="relative">
                        <Droplets className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#e11d48' }} />
                        <select
                          value={formData.bloodGroup}
                          onChange={(e) => setFormData({ ...formData, bloodGroup: e.target.value })}
                          className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all appearance-none text-[#07112e] font-medium border"
                          style={{ background: '#f4f8fd', borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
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
                      style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
                    >
                      Contact Number
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#14a397' }} />
                      <input
                        type="tel"
                        placeholder="Enter your phone number"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl outline-none transition-all text-[#07112e] border"
                        style={{ background: '#f4f8fd', borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
                        onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                        onBlur={(e) => (e.target.style.boxShadow = 'none')}
                      />
                    </div>
                  </div>

                  {/* Medical History */}
                  <div className="mb-10">
                    <label
                      className="block text-[10px] font-bold uppercase mb-2 tracking-widest"
                      style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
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
                        style={{ background: '#f4f8fd', borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
                        onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                        onBlur={(e) => (e.target.style.boxShadow = 'none')}
                      ></textarea>
                    </div>
                    <div className="mt-3 flex items-start space-x-2">
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5" style={{ color: '#14a397' }} />
                      <p className="text-[10px] leading-tight italic" style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}>
                        This clinical summary will be shared with doctors you consult to ensure patient safety and accurate diagnosis.
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    {hasSavedProfile && (
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        disabled={saving}
                        className="sm:w-40 py-3.5 rounded-xl font-bold uppercase tracking-widest text-xs border transition-colors disabled:opacity-50"
                        style={{ background: '#f4f8fd', borderColor: '#cfe0f3', color: '#49617f', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 flex items-center justify-center space-x-3 py-3.5 rounded-xl font-bold uppercase tracking-widest transition-colors disabled:opacity-50 disabled:cursor-not-allowed group"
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
                </div>
              </form>
            ) : (
              <div className="space-y-6">
                {/* Saved Profile Summary Card */}
                <div
                  className="bg-white/95 border rounded-2xl p-8"
                  style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#e2edf8]">
                    <div>
                      <p
                        className="text-[10px] font-bold uppercase tracking-widest"
                        style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        Patient Account
                      </p>
                      <h2
                        className="mt-1 text-2xl font-bold text-[#07112e]"
                        style={{ fontFamily: "'Cormorant Garamond', serif" }}
                      >
                        {fullName}
                      </h2>
                      {accountInfo.email && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#49617f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                          <Mail className="w-3.5 h-3.5 text-[#0047ab]" />
                          {accountInfo.email}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold uppercase tracking-widest text-xs transition-colors"
                      style={{ background: '#0047ab', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#003a8c')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit Profile
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
                    <div className="rounded-xl border p-4" style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}>
                      <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}>
                        <User className="w-3.5 h-3.5 text-[#0047ab]" /> Gender
                      </p>
                      <p className="mt-2 text-sm font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        {formData.gender || 'Not specified'}
                      </p>
                    </div>

                    <div className="rounded-xl border p-4" style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}>
                      <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}>
                        <Droplets className="w-3.5 h-3.5 text-[#e11d48]" /> Blood Group
                      </p>
                      <p className="mt-2 text-sm font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        {formData.bloodGroup || 'Not specified'}
                      </p>
                    </div>

                    <div className="rounded-xl border p-4" style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}>
                      <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}>
                        <Phone className="w-3.5 h-3.5 text-[#14a397]" /> Contact Number
                      </p>
                      <p className="mt-2 text-sm font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        {formData.phone || 'Not provided'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 rounded-xl border p-5" style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}>
                    <p className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5" style={{ color: '#60748f', fontFamily: "'DM Sans', sans-serif" }}>
                      <Activity className="w-3.5 h-3.5 text-[#0047ab]" /> Medical History &amp; Allergies
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-[#07112e] whitespace-pre-line" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                      {formData.medicalHistory || 'No medical history or allergies recorded.'}
                    </p>
                  </div>
                </div>

                {/* Shared Access Overview Section */}
                <div
                  className="bg-white/95 border rounded-2xl p-8"
                  style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                >
                  <div className="flex items-start gap-3 pb-5 border-b border-[#e2edf8]">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f2ff] text-[#0047ab]">
                      <Users className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="text-xl font-bold text-[#07112e]" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
                        Shared Access Overview
                      </h2>
                      <p className="mt-0.5 text-sm text-[#49617f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        Family members and authorized contacts with access to your medical account, bookings, or tracking.
                      </p>
                    </div>
                  </div>

                  {sharedAccessLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-[#0047ab]" />
                    </div>
                  ) : sharedAccessError ? (
                    <p className="mt-5 text-sm text-[#60748f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                      {sharedAccessError}
                    </p>
                  ) : sharedAccess.length === 0 ? (
                    <div className="mt-5 rounded-xl border border-dashed p-6 text-center" style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}>
                      <ShieldCheck className="w-7 h-7 mx-auto text-[#4a7ab5]" />
                      <p className="mt-2 text-sm font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        No shared access yet
                      </p>
                      <p className="mt-1 text-xs text-[#60748f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                        You have not shared access to your medical account, bookings, or tracking with any family members.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-3">
                      {sharedAccess.map((entry) => {
                        const memberName = [entry.familyUser?.firstName, entry.familyUser?.lastName]
                          .filter(Boolean)
                          .join(' ')
                          .trim() || 'Authorized Contact';
                        const memberEmail = entry.familyUser?.email || 'No email on file';
                        const permissions = [
                          entry.canBook && 'Booking',
                          entry.canTrack && 'Tracking',
                          entry.canView && 'Records & Account',
                        ].filter(Boolean);

                        return (
                          <div
                            key={entry._id}
                            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border p-4"
                            style={{ background: '#f4f8fd', borderColor: '#cfe0f3' }}
                          >
                            <div>
                              <p className="text-sm font-semibold text-[#07112e]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                                {memberName}
                              </p>
                              <p className="text-xs text-[#60748f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                                {memberEmail}
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {permissions.length > 0 ? (
                                permissions.map((perm) => (
                                  <span
                                    key={perm}
                                    className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border"
                                    style={{
                                      background: '#e8f2ff',
                                      color: '#0047ab',
                                      borderColor: '#a9c8ef',
                                      fontFamily: "'DM Sans', sans-serif",
                                    }}
                                  >
                                    {perm}
                                  </span>
                                ))
                              ) : (
                                <span
                                  className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold border"
                                  style={{
                                    background: '#fff',
                                    color: '#60748f',
                                    borderColor: '#cfe0f3',
                                    fontFamily: "'DM Sans', sans-serif",
                                  }}
                                >
                                  No active permissions
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PatientProfile;
