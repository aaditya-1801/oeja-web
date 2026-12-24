import { RegistrationEmailCode } from './RegistrationEmailCode';
import { useRegistrationEmailCode } from './useRegistrationEmailCode';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import Footer from '../../components/common/Footer';
import {
  UserCircle, Mail, Phone, Lock, Building2, MapPin,
  FileText, Upload, ArrowRight, Loader2, AlertCircle, CheckCircle2, X, ChevronLeft
} from 'lucide-react';

const PartnerRegister = () => {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPendingApproval, setIsPendingApproval] = useState(false);

  const [formData, setFormData] = useState({
    contactFullName: '', contactRole: '', contactPhone: '', contactEmail: '', password: '',
    orgName: '', partnerType: '', registrationNumber: '', establishmentYear: '',
    description: '', officialPhone: '', officialEmail: '',
    address: '', city: '', state: '', pincode: '', landmark: '',
    drugLicenseNumber: ''
  });
  const [documents, setDocuments] = useState({ governmentIdProof: null, medicalRegistrationCert: null });
  const [documentPreviews, setDocumentPreviews] = useState({ governmentIdProof: null, medicalRegistrationCert: null });

  const handleInputChange = (e) => setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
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
    setError('');
    switch (stepNumber) {
      case 1:
        if (!formData.contactFullName || !formData.contactRole || !formData.contactPhone || !formData.contactEmail || !formData.password) { setError('Please fill in all primary contact fields'); return false; }
        if (formData.password.length < 6) { setError('Password must be at least 6 characters'); return false; }
        break;
      case 2:
        if (!formData.orgName || !formData.partnerType || !formData.registrationNumber || !formData.officialPhone || !formData.officialEmail) { setError('Please fill in all required organization fields'); return false; }
        break;
      case 3:
        if (!formData.address || !formData.city || !formData.state || !formData.pincode) { setError('Please fill in all required location fields'); return false; }
        break;
      case 4:
        if (!documents.governmentIdProof || !documents.medicalRegistrationCert) { setError('Please upload all required documents'); return false; }
        break;
    }
    return true;
  };
  const handleNextStep = () => { if (validateStep(step)) setStep(step + 1); };
  const verification = useRegistrationEmailCode(formData.contactEmail, 'partner');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(step)) return;
    setLoading(true); setError('');
    try {
      const verificationToken = await verification.verify();
      if (!verificationToken) return;
      const headers = { 'X-Registration-Verification': verificationToken };
      const fd = new FormData();
      Object.keys(formData).forEach(key => fd.append(key, formData[key]));
      fd.append('governmentIdProof', documents.governmentIdProof);
      fd.append('medicalRegistrationCert', documents.medicalRegistrationCert);
      await api.post('/auth/register-partner', fd, { headers });
      setIsPendingApproval(true);
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_VERIFICATION_REQUIRED') verification.reset();
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
      window.scrollTo(0, 0);
    } finally { setLoading(false); }
  };

  const labelCls = { display: 'block', fontSize: '.65rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#536274', marginBottom: 8 };
  const stepLabels = ['Primary Contact', 'Organization', 'Location', 'Documents'];

  if (isPendingApproval) {
    return (
      <>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');`}</style>
        <div style={{ fontFamily: "'DM Sans',sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
          <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 24px 60px' }}>
            <div style={{ background: '#fff', borderRadius: 24, border: '1px solid #d4e2ef', boxShadow: '0 24px 80px rgba(10,22,40,.09)', padding: '56px 48px', maxWidth: 480, width: '100%', textAlign: 'center' }}>
              <div style={{ width: 72, height: 72, borderRadius: '50%', background: '#f0fdf4', border: '2px solid #86efac', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                <CheckCircle2 size={36} color="#16a34a" />
              </div>
              <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2.2rem', fontWeight: 600, color: '#07112e', margin: '0 0 12px' }}>Application Submitted!</h2>
              <p style={{ fontSize: '.9rem', fontWeight: 300, color: '#536274', lineHeight: 1.8, marginBottom: 28 }}>
                Thank you for applying to partner with OejaSwasthSetu. Your organization's details are under review by our admin team.
              </p>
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

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');
        .pr-wrap * { box-sizing: border-box; }
        .pr-input { width:100%; padding:12px 14px; font-family:'DM Sans',sans-serif; font-size:.88rem; color:#0a1628; background:#f4f8fd; border:1.5px solid #d4e2ef; border-radius:10px; outline:none; transition:border-color .2s,background .2s; appearance:none; }
        .pr-input:focus { border-color:#0047ab; background:#fff; }
        .pr-input::placeholder { color:#9aacbf; }
        .pr-textarea { width:100%; padding:12px 14px; font-family:'DM Sans',sans-serif; font-size:.88rem; color:#0a1628; background:#f4f8fd; border:1.5px solid #d4e2ef; border-radius:10px; outline:none; resize:none; transition:border-color .2s; }
        .pr-textarea:focus { border-color:#0047ab; background:#fff; }
        .pr-textarea::placeholder { color:#9aacbf; }
        .pr-btn-next { flex:1; padding:14px; background:linear-gradient(135deg,#0057d9,#0047ab); color:#fff; font-family:'DM Sans',sans-serif; font-size:.76rem; font-weight:700; letter-spacing:.1em; text-transform:uppercase; border:none; border-radius:12px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:8px; transition:all .25s; box-shadow:0 10px 30px rgba(0,71,171,.18); }
        .pr-btn-next:hover { transform:translateY(-2px); }
        .pr-btn-next:disabled { opacity:.65; cursor:not-allowed; }
        .pr-btn-back { padding:14px 28px; background:#f4f8fd; color:#536274; font-family:'DM Sans',sans-serif; font-size:.76rem; font-weight:700; letter-spacing:.1em; text-transform:uppercase; border:1.5px solid #d4e2ef; border-radius:12px; cursor:pointer; transition:all .2s; }
        .pr-btn-back:hover { background:#e8f0fb; border-color:#0047ab; color:#0047ab; }
        .pr-upload-zone { display:flex; align-items:center; justify-content:center; gap:12px; padding:22px; border:2px dashed #d4e2ef; border-radius:12px; cursor:pointer; transition:all .2s; background:#f4f8fd; }
        .pr-upload-zone:hover { border-color:#0047ab; background:#edf4ff; }
        .pr-hint { font-size:.65rem; fontWeight:600; color:#0047ab; }
        .back-home-btn { display:inline-flex; align-items:center; gap:5px; font-family:'DM Sans',sans-serif; font-size:.78rem; font-weight:600; color:#536274; text-decoration:none; padding:8px 14px; border-radius:8px; border:1.5px solid #d4e2ef; background:#fff; transition:all .2s; }
        .back-home-btn:hover { border-color:#0047ab; color:#0047ab; background:#edf4ff; }
        @keyframes spin { to { transform:rotate(360deg); } }
        .spin { animation:spin .8s linear infinite; }
      `}</style>

      <div className="pr-wrap" style={{ fontFamily: "'DM Sans',sans-serif", background: '#edf2f7', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

        {/* Back to Home — top right */}
<div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 100, background: '#fff', borderBottom: '1px solid #e2eaf3', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 32px', height: 64 }}>
  <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: "'DM Sans', sans-serif", fontSize: '.82rem', fontWeight: 600, color: '#4a5568', textDecoration: 'none' }}>
    <ChevronLeft size={15} /> Back to Home
  </Link>
</div>

        <main style={{ flex: 1, padding: '85px 24px 60px', position: 'relative' }}>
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

              <div style={{ marginBottom: 32 }}>
                <span style={{ fontSize: '.65rem', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase', color: '#0d9488', display: 'block', marginBottom: 8 }}>Step {step} of 4</span>
                <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2rem', fontWeight: 600, color: '#07112e', margin: 0, letterSpacing: '-.02em' }}>
                  {['Primary Contact Person', 'Organization Details', 'Location Details', 'Document Uploads'][step - 1]}
                </h2>
              </div>

              {error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', background: '#fff1f2', border: '1.5px solid #fecdd3', borderRadius: 10, marginBottom: 28 }}>
                  <AlertCircle size={16} color="#e11d48" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '.82rem', color: '#be123c', fontWeight: 500 }}>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit}>

                {step === 1 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>Full Name *</label>
                        <input name="contactFullName" value={formData.contactFullName} onChange={handleInputChange} required placeholder="John Doe" className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>Role *</label>
                        <select name="contactRole" value={formData.contactRole} onChange={handleInputChange} required className="pr-input">
                          <option value="">Select Role</option>
                          <option value="Owner">Owner</option>
                          <option value="Manager">Manager</option>
                        </select>
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <label style={{ ...labelCls, marginBottom: 0 }}>Personal Phone *</label>
                          <span className="pr-hint">OTP verify</span>
                        </div>
                        <input name="contactPhone" type="tel" value={formData.contactPhone} onChange={handleInputChange} required placeholder="9876543210" className="pr-input" />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <label style={{ ...labelCls, marginBottom: 0 }}>Personal Email *</label>
                          <span className="pr-hint">Used for login</span>
                        </div>
                        <input name="contactEmail" type="email" value={formData.contactEmail} onChange={handleInputChange} required placeholder="john@example.com" className="pr-input" />
                      </div>
                    </div>
                    <div>
                      <label style={labelCls}>Create Password *</label>
                      <input name="password" type="password" value={formData.password} onChange={handleInputChange} required placeholder="Min. 6 characters" className="pr-input" />
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>Organization Name *</label>
                        <input name="orgName" value={formData.orgName} onChange={handleInputChange} required placeholder="City Healthcare" className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>Organization Type *</label>
                        <select name="partnerType" value={formData.partnerType} onChange={handleInputChange} required className="pr-input">
                          <option value="">Select Type</option>
                          <option value="Hospital">Hospital</option>
                          <option value="Clinic">Clinic</option>
                          <option value="Pharmacy">Pharmacy</option>
                          <option value="Lab">Lab</option>
                        </select>
                      </div>
                      <div>
                        <label style={labelCls}>Registration Number *</label>
                        <input name="registrationNumber" value={formData.registrationNumber} onChange={handleInputChange} required placeholder="Reg No." className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>Year of Establishment</label>
                        <input name="establishmentYear" type="number" value={formData.establishmentYear} onChange={handleInputChange} placeholder="YYYY" className="pr-input" />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <label style={{ ...labelCls, marginBottom: 0 }}>Official Phone *</label>
                          <span className="pr-hint">OTP verify</span>
                        </div>
                        <input name="officialPhone" type="tel" value={formData.officialPhone} onChange={handleInputChange} required placeholder="Business Phone" className="pr-input" />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <label style={{ ...labelCls, marginBottom: 0 }}>Official Email *</label>
                          <span className="pr-hint">Email verify</span>
                        </div>
                        <input name="officialEmail" type="email" value={formData.officialEmail} onChange={handleInputChange} required placeholder="contact@hospital.com" className="pr-input" />
                      </div>
                    </div>
                    <div>
                      <label style={labelCls}>Description (Optional)</label>
                      <textarea name="description" value={formData.description} onChange={handleInputChange} rows={3} placeholder="Briefly describe your services..." className="pr-textarea" />
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <div>
                      <label style={labelCls}>Full Address *</label>
                      <input name="address" value={formData.address} onChange={handleInputChange} required placeholder="Street / Building No." className="pr-input" />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label style={labelCls}>City *</label>
                        <input name="city" value={formData.city} onChange={handleInputChange} required placeholder="City" className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>State *</label>
                        <input name="state" value={formData.state} onChange={handleInputChange} required placeholder="State" className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>Pincode *</label>
                        <input name="pincode" value={formData.pincode} onChange={handleInputChange} required placeholder="Pincode" className="pr-input" />
                      </div>
                      <div>
                        <label style={labelCls}>Landmark (Optional)</label>
                        <input name="landmark" value={formData.landmark} onChange={handleInputChange} placeholder="Near..." className="pr-input" />
                      </div>
                    </div>
                  </div>
                )}

                {step === 4 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#7a8fa3', margin: '0 0 8px' }}>
                      Upload valid organizational and identity documents. Max 5MB each.
                    </p>
                    {[
                      { key: 'governmentIdProof', label: 'Gov. ID Proof (Aadhaar / PAN / Passport)', icon: <FileText size={18} color="#0047ab" /> },
                      { key: 'medicalRegistrationCert', label: 'Medical / Clinic Registration Certificate', icon: <Building2 size={18} color="#0047ab" /> },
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
                          <label className="pr-upload-zone">
                            <Upload size={18} color="#0047ab" />
                            <span style={{ fontSize: '.82rem', color: '#536274' }}>Click to upload or drag and drop</span>
                            <input type="file" onChange={(e) => handleFileChange(e, key)} accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }} />
                          </label>
                        )}
                      </div>
                    ))}
                    <div style={{ background: '#f4f8fd', border: '1.5px solid #d4e2ef', borderRadius: 14, padding: '20px 22px' }}>
                      <label style={labelCls}>Drug License Number (Required for Pharmacies)</label>
                      <input name="drugLicenseNumber" value={formData.drugLicenseNumber} onChange={handleInputChange} placeholder="e.g. DL-12345" className="pr-input" />
                    </div>
                  </div>
                )}

                {step === 4 && <RegistrationEmailCode verification={verification} disabled={loading} className="pr-input" />}
                <div style={{ display: 'flex', gap: 12, marginTop: 36 }}>
                  {step > 1 && <button type="button" onClick={() => setStep(step - 1)} className="pr-btn-back">← Back</button>}
                  {step < 4 ? (
                    <button type="button" onClick={handleNextStep} className="pr-btn-next">Next Step →</button>
                  ) : (
                    <button type="submit" disabled={loading} className="pr-btn-next">
                      {loading ? <><Loader2 size={16} className="spin" /> Submitting...</> : <>{verification.awaitingCode ? 'Verify and submit' : 'Submit Application'} <ArrowRight size={16} /></>}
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

export default PartnerRegister;