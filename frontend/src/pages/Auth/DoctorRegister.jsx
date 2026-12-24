import { RegistrationEmailCode } from './RegistrationEmailCode';
import { useRegistrationEmailCode } from './useRegistrationEmailCode';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import Footer from '../../components/common/Footer';
import {
  User, Mail, Lock, Phone, Stethoscope, IndianRupee, Building2,
  FileText, Calendar, Clock, ArrowRight, Loader2, AlertCircle,
  CheckCircle2, Upload, X, ChevronLeft
} from 'lucide-react';

const DoctorRegister = () => {
  const SPECIALIZATIONS = ['Cardiologist','Dermatologist','Pediatrician','Orthopedist','General Physician','Neurologist','Psychiatrist','ENT Specialist','Ophthalmologist','Dentist','Other'];
  const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const QUALIFICATIONS = ['MBBS','MD','MS','DM','MCh','DNB','Other'];

  const generateDefaultAvailability = () => DAYS.map(day => ({ day, isAvailable: false, startTime: '09:00', endTime: '17:00' }));

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', password: '', phone: '',
    specialization: '', medicalRegistrationNumber: '',
    qualifications: [{ degree: '', institution: '', yearCompleted: new Date().getFullYear() }],
    experienceYears: '', clinicName: '', clinicAddress: '', consultationFee: '',
    availability: generateDefaultAvailability(),
  });
  const [documents, setDocuments] = useState({ medicalLicense: null, degreeCertificate: null, governmentIdProof: null });
  const [documentPreviews, setDocumentPreviews] = useState({ medicalLicense: null, degreeCertificate: null, governmentIdProof: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPendingApproval, setIsPendingApproval] = useState(false);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };
  const handleQualificationChange = (index, field, value) => {
    const updated = [...formData.qualifications];
    updated[index] = { ...updated[index], [field]: value };
    setFormData(prev => ({ ...prev, qualifications: updated }));
  };
  const addQualification = () => setFormData(prev => ({ ...prev, qualifications: [...prev.qualifications, { degree: '', institution: '', yearCompleted: new Date().getFullYear() }] }));
  const removeQualification = (index) => setFormData(prev => ({ ...prev, qualifications: prev.qualifications.filter((_, i) => i !== index) }));
  const handleAvailabilityChange = (day, field, value) => {
    setFormData(prev => ({ ...prev, availability: prev.availability.map(s => s.day === day ? { ...s, [field]: value } : s) }));
  };
  const handleFileChange = (e, documentType) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!['application/pdf','image/jpeg','image/png','image/jpg'].includes(file.type)) { setError('Only PDF and image files allowed'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('File size must not exceed 5MB'); return; }
    setDocuments(prev => ({ ...prev, [documentType]: file }));
    const reader = new FileReader();
    reader.onloadend = () => setDocumentPreviews(prev => ({ ...prev, [documentType]: reader.result }));
    reader.readAsDataURL(file);
    setError('');
  };
  const removeDocument = (documentType) => {
    setDocuments(prev => ({ ...prev, [documentType]: null }));
    setDocumentPreviews(prev => ({ ...prev, [documentType]: null }));
  };
  const validateStep = (stepNumber) => {
    switch (stepNumber) {
      case 1:
        if (!formData.firstName || !formData.lastName || !formData.email || !formData.password || !formData.phone) { setError('Please fill in all basic information fields'); return false; }
        if (formData.password.length < 6) { setError('Password must be at least 6 characters'); return false; }
        break;
      case 2:
        if (!formData.specialization || !formData.medicalRegistrationNumber || !formData.experienceYears) { setError('Please fill in all professional information'); return false; }
        if (formData.qualifications.some(q => !q.degree || !q.institution)) { setError('Please complete all qualifications'); return false; }
        break;
      case 3:
        if (!formData.clinicName || !formData.clinicAddress || !formData.consultationFee) { setError('Please fill in clinic information'); return false; }
        break;
      case 4:
        if (!documents.medicalLicense || !documents.degreeCertificate || !documents.governmentIdProof) { setError('Please upload all required documents'); return false; }
        break;
    }
    setError(''); return true;
  };
  const handleNextStep = () => { if (validateStep(step)) setStep(step + 1); };
  const verification = useRegistrationEmailCode(formData.email, 'doctor');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(step)) return;
    setLoading(true); setError('');
    try {
      const verificationToken = await verification.verify();
      if (!verificationToken) return;
      const headers = { 'X-Registration-Verification': verificationToken };
      const fd = new FormData();
      fd.append('firstName', formData.firstName); fd.append('lastName', formData.lastName);
      fd.append('email', formData.email); fd.append('password', formData.password);
      fd.append('phone', formData.phone); fd.append('specialization', formData.specialization);
      fd.append('medicalRegistrationNumber', formData.medicalRegistrationNumber);
      fd.append('qualifications', JSON.stringify(formData.qualifications));
      fd.append('experienceYears', formData.experienceYears); fd.append('clinicName', formData.clinicName);
      fd.append('clinicAddress', formData.clinicAddress); fd.append('consultationFee', formData.consultationFee);
      fd.append('availability', JSON.stringify(formData.availability));
      fd.append('medicalLicense', documents.medicalLicense);
      fd.append('degreeCertificate', documents.degreeCertificate);
      fd.append('governmentIdProof', documents.governmentIdProof);
      await api.post('/auth/register-doctor', fd, { headers });
      setIsPendingApproval(true);
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_VERIFICATION_REQUIRED') verification.reset();
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
      window.scrollTo(0, 0);
    } finally { setLoading(false); }
  };

  
  const labelCls = { display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 };

  /* ── Shared top bar ── */
  const TopBar = () => (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: '#fff', borderBottom: '1px solid #e2eaf3', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 32px', height: 64 }}>
  <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'DM Sans', sans-serif", fontSize: '.82rem', fontWeight: 600, color: '#4a5568', textDecoration: 'none' }}>
    <ChevronLeft size={15} /> Back to Home
  </Link>
</div>
  );

  if (isPendingApproval) {
    return (
      <>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');`}</style>
        <div style={{ fontFamily: "'DM Sans',sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
          <TopBar />
          <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 24px 60px' }}>
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: '56px 48px', maxWidth: 480, width: '100%', textAlign: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #86efac', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                <CheckCircle2 size={36} color="#16a34a" />
              </div>
              <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2.2rem', fontWeight: 600, color: '#07112e', margin: '0 0 12px' }}>Registration Submitted!</h2>
              <p style={{ fontSize: '.9rem', fontWeight: 300, color: '#536274', lineHeight: 1.8, marginBottom: 28 }}>
                An admin is reviewing your doctor application. We will email you the decision. You can sign in only after approval.
              </p>
              <div style={{ background: '#f4f8fd', border: '1px solid #d4e2ef', borderRadius: 12, padding: '16px 20px', marginBottom: 28, textAlign: 'left' }}>
                <p style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: '#0047ab', marginBottom: 10 }}>What happens next?</p>
                {['Admin reviews your credentials', 'Documents are verified', 'We email you the decision', 'Sign in after approval'].map((t, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <CheckCircle2 size={14} color="#0d9488" />
                    <span style={{ fontSize: '.82rem', color: '#536274' }}>{t}</span>
                  </div>
                ))}
              </div>
              <p style={{ fontSize: '.78rem', color: '#9aacbf', marginBottom: 20 }}>Average verification time: 24–48 hours</p>
              <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#0047ab', fontWeight: 700, fontSize: '.82rem', textDecoration: 'none' }}>
                Return to Home <ArrowRight size={14} />
              </Link>
            </div>
          </main>
          <Footer />
        </div>
      </>
    );
  }

  const stepLabels = ['Basic Information', 'Professional Details', 'Clinic Information', 'Upload Documents'];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');
        .dr-wrap * { box-sizing: border-box; }
        .dr-input { width:100%; padding:12px 14px; font-family:'DM Sans',sans-serif; font-size:.88rem; color:#0a1628; background:#f4f8fd; border:1.5px solid #d4e2ef; border-radius:10px; outline:none; transition:border-color .2s,background .2s; appearance:none; }
        .dr-input:focus { border-color:#0047ab; background:#fff; }
        .dr-input::placeholder { color:#9aacbf; }
        .dr-input-icon { width:100%; padding:12px 14px 12px 42px; font-family:'DM Sans',sans-serif; font-size:.88rem; color:#0a1628; background:#f4f8fd; border:1.5px solid #d4e2ef; border-radius:10px; outline:none; transition:border-color .2s,background .2s; appearance:none; }
        .dr-input-icon:focus { border-color:#0047ab; background:#fff; }
        .dr-input-icon::placeholder { color:#9aacbf; }
        .dr-btn-next { flex:1; padding:14px; background:linear-gradient(135deg,#0057d9,#0047ab); color:#fff; font-family:'DM Sans',sans-serif; font-size:.76rem; font-weight:700; letter-spacing:.1em; text-transform:uppercase; border:none; border-radius:12px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:8px; transition:all .25s; box-shadow:0 10px 30px rgba(0,71,171,.18); }
        .dr-btn-next:hover { transform:translateY(-2px); box-shadow:0 16px 40px rgba(0,71,171,.24); }
        .dr-btn-back { padding:14px 28px; background:#f4f8fd; color:#536274; font-family:'DM Sans',sans-serif; font-size:.76rem; font-weight:700; letter-spacing:.1em; text-transform:uppercase; border:1.5px solid #d4e2ef; border-radius:12px; cursor:pointer; transition:all .2s; }
        .dr-btn-back:hover { background:#e8f0fb; border-color:#0047ab; color:#0047ab; }
        .dr-upload-zone { display:flex; align-items:center; justify-content:center; gap:12px; padding:24px; border:2px dashed #d4e2ef; border-radius:12px; cursor:pointer; transition:all .2s; background:#f4f8fd; }
        .dr-upload-zone:hover { border-color:#0047ab; background:#edf4ff; }
        .dr-avail-row { display:flex; align-items:center; gap:12px; padding:12px 16px; background:#f4f8fd; border:1.5px solid #d4e2ef; border-radius:10px; }
        @keyframes spin { to { transform:rotate(360deg); } }
        .spin { animation:spin .8s linear infinite; }
      `}</style>

      <div className="dr-wrap" style={{ fontFamily: "'DM Sans',sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <TopBar />

        <main style={{ flex: 1, padding: '88px 24px 60px', position: 'relative' }}>
          <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,.03) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,.025) 1px,transparent 1px)', backgroundSize: '52px 52px' }} />

          <div style={{ position: 'relative', zIndex: 1, maxWidth: 760, margin: '0 auto' }}>

            {/* Progress */}
            <div style={{ marginBottom: 36 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16 }}>
                {[1,2,3,4].map((num) => (
                  <div key={num} style={{ display: 'flex', alignItems: 'center', flex: num < 4 ? 1 : 'none' }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'DM Sans',sans-serif", fontSize: '.82rem', fontWeight: 700, flexShrink: 0, transition: 'all .3s',
                      background: num < step ? '#0d9488' : num === step ? '#0047ab' : '#fff',
                      color: num <= step ? '#fff' : '#9aacbf',
                      border: num > step ? '1.5px solid #d4e2ef' : 'none',
                      boxShadow: num === step ? '0 6px 20px rgba(0,71,171,.25)' : 'none'
                    }}>
                      {num < step ? <CheckCircle2 size={18} /> : num}
                    </div>
                    {num < 4 && <div style={{ flex: 1, height: 2, margin: '0 8px', background: num < step ? '#0d9488' : '#d4e2ef', borderRadius: 2, transition: 'background .3s' }} />}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                {stepLabels.map((label, i) => (
                  <span key={i} style={{ fontSize: '.62rem', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: i + 1 === step ? '#0047ab' : i + 1 < step ? '#0d9488' : '#9aacbf', flex: i < 3 ? 1 : 'none', textAlign: i === 0 ? 'left' : i === 3 ? 'right' : 'center' }}>
                    {label}
                  </span>
                ))}
              </div>
            </div>

            {/* Card */}
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: '44px 40px' }}>

              {/* Step label */}
              <div style={{ marginBottom: 32 }}>
                <span style={{ fontSize: '.65rem', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase', color: '#0d9488', display: 'block', marginBottom: 8 }}>
                  Step {step} of 4
                </span>
                <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2rem', fontWeight: 600, color: '#07112e', margin: 0, letterSpacing: '-.02em' }}>
                  {stepLabels[step - 1]}
                </h2>
              </div>

              {/* Error */}
              {error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: 10, marginBottom: 28 }}>
                  <AlertCircle size={16} color="#e11d48" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '.82rem', color: '#be123c', fontWeight: 500 }}>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit}>

                {/* ── STEP 1 ── */}
                {step === 1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>First Name</label>
                        <div style={{ position: 'relative' }}>
                          <User size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                          <input name="firstName" value={formData.firstName} onChange={handleInputChange} placeholder="John" className="dr-input-icon" />
                        </div>
                      </div>
                      <div>
                        <label style={labelCls}>Last Name</label>
                        <div style={{ position: 'relative' }}>
                          <User size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                          <input name="lastName" value={formData.lastName} onChange={handleInputChange} placeholder="Doe" className="dr-input-icon" />
                        </div>
                      </div>
                    </div>
                    <div>
                      <label style={labelCls}>Email Address</label>
                      <div style={{ position: 'relative' }}>
                        <Mail size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                        <input name="email" type="email" value={formData.email} onChange={handleInputChange} placeholder="john@example.com" className="dr-input-icon" />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>Phone Number</label>
                        <div style={{ position: 'relative' }}>
                          <Phone size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                          <input name="phone" type="tel" value={formData.phone} onChange={handleInputChange} placeholder="9876543210" className="dr-input-icon" />
                        </div>
                      </div>
                      <div>
                        <label style={labelCls}>Password</label>
                        <div style={{ position: 'relative' }}>
                          <Lock size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                          <input name="password" type="password" value={formData.password} onChange={handleInputChange} placeholder="Min. 6 characters" className="dr-input-icon" />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── STEP 2 ── */}
                {step === 2 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>Specialization</label>
                        <div style={{ position: 'relative' }}>
                          <Stethoscope size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                          <select name="specialization" value={formData.specialization} onChange={handleInputChange} className="dr-input-icon">
                            <option value="">Select Specialization</option>
                            {SPECIALIZATIONS.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label style={labelCls}>Medical Registration No.</label>
                        <div style={{ position: 'relative' }}>
                          <FileText size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                          <input name="medicalRegistrationNumber" value={formData.medicalRegistrationNumber} onChange={handleInputChange} placeholder="e.g. MCI123456" className="dr-input-icon" />
                        </div>
                      </div>
                    </div>
                    <div>
                      <label style={labelCls}>Years of Experience</label>
                      <div style={{ position: 'relative' }}>
                        <Calendar size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                        <input name="experienceYears" type="number" value={formData.experienceYears} onChange={handleInputChange} placeholder="e.g. 10" className="dr-input-icon" />
                      </div>
                    </div>

                    {/* Qualifications */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <label style={{ ...labelCls, marginBottom: 0 }}>Qualifications</label>
                        <button type="button" onClick={addQualification} style={{ fontSize: '.72rem', fontWeight: 700, color: '#0047ab', background: 'none', border: 'none', cursor: 'pointer', letterSpacing: '.06em' }}>+ Add Another</button>
                      </div>
                      {formData.qualifications.map((qual, index) => (
                        <div key={index} style={{ background: '#f4f8fd', border: '1.5px solid #d4e2ef', borderRadius: 12, padding: '16px', marginBottom: 12 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                            <span style={{ fontSize: '.78rem', fontWeight: 600, color: '#536274' }}>Qualification {index + 1}</span>
                            {formData.qualifications.length > 1 && (
                              <button type="button" onClick={() => removeQualification(index)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#e11d48' }}><X size={16} /></button>
                            )}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                            <select value={qual.degree} onChange={(e) => handleQualificationChange(index, 'degree', e.target.value)} className="dr-input" style={{ fontSize: '.82rem' }}>
                              <option value="">Degree</option>
                              {QUALIFICATIONS.map(d => <option key={d} value={d}>{d}</option>)}
                            </select>
                            <input value={qual.institution} onChange={(e) => handleQualificationChange(index, 'institution', e.target.value)} placeholder="Institution" className="dr-input" style={{ fontSize: '.82rem' }} />
                            <input type="number" value={qual.yearCompleted} onChange={(e) => handleQualificationChange(index, 'yearCompleted', parseInt(e.target.value))} placeholder="Year" className="dr-input" style={{ fontSize: '.82rem' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── STEP 3 ── */}
                {step === 3 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div>
                      <label style={labelCls}>Clinic / Hospital Name</label>
                      <div style={{ position: 'relative' }}>
                        <Building2 size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                        <input name="clinicName" value={formData.clinicName} onChange={handleInputChange} placeholder="e.g. City Medical Center" className="dr-input-icon" />
                      </div>
                    </div>
                    <div>
                      <label style={labelCls}>Clinic Address</label>
                      <input name="clinicAddress" value={formData.clinicAddress} onChange={handleInputChange} placeholder="e.g. 123 Main St, City, State" className="dr-input" />
                    </div>
                    <div>
                      <label style={labelCls}>Consultation Fee (₹)</label>
                      <div style={{ position: 'relative' }}>
                        <IndianRupee size={15} color="#9aacbf" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)' }} />
                        <input name="consultationFee" type="number" value={formData.consultationFee} onChange={handleInputChange} placeholder="e.g. 500" className="dr-input-icon" />
                      </div>
                    </div>

                    {/* Availability */}
                    <div>
                      <label style={{ ...labelCls, marginBottom: 12 }}>Availability</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {formData.availability.map((slot) => (
                          <div key={slot.day} className="dr-avail-row">
                            <input type="checkbox" checked={slot.isAvailable} onChange={(e) => handleAvailabilityChange(slot.day, 'isAvailable', e.target.checked)} style={{ width: 16, height: 16, accentColor: '#0047ab', cursor: 'pointer' }} />
                            <span style={{ fontSize: '.82rem', fontWeight: 600, color: '#07112e', width: 90 }}>{slot.day}</span>
                            {slot.isAvailable && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Clock size={14} color="#9aacbf" />
                                <input type="time" value={slot.startTime} onChange={(e) => handleAvailabilityChange(slot.day, 'startTime', e.target.value)} className="dr-input" style={{ width: 120, padding: '6px 10px', fontSize: '.82rem' }} />
                                <span style={{ fontSize: '.82rem', color: '#536274' }}>to</span>
                                <input type="time" value={slot.endTime} onChange={(e) => handleAvailabilityChange(slot.day, 'endTime', e.target.value)} className="dr-input" style={{ width: 120, padding: '6px 10px', fontSize: '.82rem' }} />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* ── STEP 4 ── */}
                {step === 4 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: '0 0 8px' }}>
                      Upload all required documents. Accepted: PDF, JPG, PNG — max 5MB each.
                    </p>
                    {[
                      { key: 'medicalLicense', label: 'Medical License Certificate', icon: <FileText size={18} color="#0047ab" /> },
                      { key: 'degreeCertificate', label: 'Degree Certificate', icon: <FileText size={18} color="#0047ab" /> },
                      { key: 'governmentIdProof', label: 'Government ID Proof', icon: <FileText size={18} color="#0047ab" /> },
                    ].map(({ key, label, icon }) => (
                      <div key={key} style={{ background: '#f4f8fd', border: '1.5px solid #d4e2ef', borderRadius: 14, padding: '20px 22px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                          {icon}
                          <label style={{ fontSize: '.7rem', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: '#536274' }}>{label} *</label>
                        </div>
                        {documentPreviews[key] ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <CheckCircle2 size={16} color="#16a34a" />
                            <span style={{ fontSize: '.82rem', color: '#07112e', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{documents[key].name}</span>
                            <button type="button" onClick={() => removeDocument(key)} style={{ padding: '4px 12px', background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: 6, color: '#e11d48', fontSize: '.72rem', fontWeight: 700, cursor: 'pointer' }}>Remove</button>
                          </div>
                        ) : (
                          <label className="dr-upload-zone">
                            <Upload size={18} color="#0047ab" />
                            <span style={{ fontSize: '.82rem', color: '#536274' }}>Click to upload or drag and drop</span>
                            <input type="file" onChange={(e) => handleFileChange(e, key)} accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }} />
                          </label>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Nav buttons */}
                {step === 4 && <RegistrationEmailCode verification={verification} disabled={loading} className="dr-input" />}
                <div style={{ display: 'flex', gap: 12, marginTop: 36 }}>
                  {step > 1 && <button type="button" onClick={() => setStep(step - 1)} className="dr-btn-back">← Back</button>}
                  {step < 4 ? (
                    <button type="button" onClick={handleNextStep} className="dr-btn-next">Next Step →</button>
                  ) : (
                    <button type="submit" disabled={loading} className="dr-btn-next" style={loading ? { opacity: .65, cursor: 'not-allowed' } : {}}>
                      {loading ? <><Loader2 size={16} className="spin" /> Submitting...</> : <>{verification.awaitingCode ? 'Verify and submit' : 'Submit Registration'} <ArrowRight size={16} /></>}
                    </button>
                  )}
                </div>
              </form>

              <div style={{ marginTop: 28, paddingTop: 24, borderTop: '1px solid #edf2f7', textAlign: 'center' }}>
                <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: 0 }}>
                  Already have an account?{' '}
                  <Link to="/login" style={{ color: '#0047ab', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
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

export default DoctorRegister;