import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import {
  UserCircle, Mail, Phone, Lock, Building2, MapPin, 
  FileText, Upload, ArrowRight, Loader2, AlertCircle, CheckCircle2, X
} from 'lucide-react';

const PartnerRegister = () => {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPendingApproval, setIsPendingApproval] = useState(false);

  const [formData, setFormData] = useState({
    // Step 1: Contact Person Details (Owner/Manager)
    contactFullName: '',
    contactRole: '',
    contactPhone: '',
    contactEmail: '',
    password: '',
    
    // Step 2: Organization Details
    orgName: '',
    partnerType: '', // Hospital / Clinic / Pharmacy / Lab
    registrationNumber: '',
    establishmentYear: '',
    description: '',
    officialPhone: '',
    officialEmail: '',
    
    // Step 3: Location
    address: '',
    city: '',
    state: '',
    pincode: '',
    landmark: '',
    
    // Step 4: Documents (Text input)
    drugLicenseNumber: ''
  });

  const [documents, setDocuments] = useState({
    governmentIdProof: null,
    medicalRegistrationCert: null
  });

  const [documentPreviews, setDocumentPreviews] = useState({
    governmentIdProof: null,
    medicalRegistrationCert: null
  });

  const handleInputChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleFileChange = (e, documentType) => {
    const file = e.target.files[0];
    if (file) {
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
      if (!allowedTypes.includes(file.type)) {
        setError('Only PDF and image files (JPG, PNG) are allowed');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('File size must not exceed 5MB');
        return;
      }

      setDocuments(prev => ({ ...prev, [documentType]: file }));

      const reader = new FileReader();
      reader.onloadend = () => {
        setDocumentPreviews(prev => ({ ...prev, [documentType]: reader.result }));
      };
      reader.readAsDataURL(file);
      setError('');
    }
  };

  const removeDocument = (documentType) => {
    setDocuments(prev => ({ ...prev, [documentType]: null }));
    setDocumentPreviews(prev => ({ ...prev, [documentType]: null }));
  };

  const validateStep = (stepNumber) => {
    setError('');
    switch (stepNumber) {
      case 1:
        if (!formData.contactFullName || !formData.contactRole || !formData.contactPhone || !formData.contactEmail || !formData.password) {
          setError('Please fill in all primary contact fields');
          return false;
        }
        if (formData.password.length < 6) {
          setError('Password must be at least 6 characters');
          return false;
        }
        break;
      case 2:
        if (!formData.orgName || !formData.partnerType || !formData.registrationNumber || !formData.officialPhone || !formData.officialEmail) {
          setError('Please fill in all required organization fields');
          return false;
        }
        break;
      case 3:
        if (!formData.address || !formData.city || !formData.state || !formData.pincode) {
          setError('Please fill in all required location fields');
          return false;
        }
        break;
      case 4:
        if (!documents.governmentIdProof || !documents.medicalRegistrationCert) {
          setError('Please upload all required identity and medical documents');
          return false;
        }
        break;
      default:
        return true;
    }
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(step)) setStep(step + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(step)) return;

    setLoading(true);
    setError('');

    try {
      const formDataToSend = new FormData();
      
      // Append all text fields
      Object.keys(formData).forEach(key => {
        formDataToSend.append(key, formData[key]);
      });

      // Append files
      formDataToSend.append('governmentIdProof', documents.governmentIdProof);
      formDataToSend.append('medicalRegistrationCert', documents.medicalRegistrationCert);

      // Backend route logic (to be built next)
      await api.post('/auth/register-partner', formDataToSend, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setIsPendingApproval(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
      window.scrollTo(0, 0);
    } finally {
      setLoading(false);
    }
  };

  if (isPendingApproval) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-900">
        <Navbar />
        <main className="flex-1 relative flex items-center justify-center px-6 py-32 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>
          <div className="relative z-10 w-full max-w-md animate-in fade-in zoom-in duration-500">
            <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-10 shadow-2xl text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto mb-6">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h2 className="text-3xl font-bold text-white font-serif mb-4">Application Submitted!</h2>
              <p className="text-indigo-100 leading-relaxed mb-8">
                Thank you for applying to partner with SwasthSetu. Your organization's details are currently under review by our Admin team.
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
      <main className="flex-1 relative px-6 py-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-indigo-800 to-cyan-700 opacity-90"></div>

        <div className="relative z-10 w-full max-w-4xl mx-auto">
          {/* Progress Indicator */}
          <div className="mb-12">
            <div className="flex justify-between items-center mb-8">
              {[1, 2, 3, 4].map(num => (
                <div key={num} className="flex items-center">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg transition-all ${
                    num === step ? 'bg-cyan-400 text-indigo-900 scale-110' :
                    num < step ? 'bg-emerald-500 text-white' :
                    'bg-white/10 text-white border border-white/20'
                  }`}>
                    {num < step ? '✓' : num}
                  </div>
                  {num < 4 && (
                    <div className={`flex-1 h-1 mx-2 rounded-full ${
                      num < step ? 'bg-emerald-500' : 'bg-white/10'
                    }`}></div>
                  )}
                </div>
              ))}
            </div>
            <p className="text-indigo-200 text-sm text-center">
              Step {step} of 4: {
                step === 1 ? 'Primary Contact Details' :
                step === 2 ? 'Organization Details' :
                step === 3 ? 'Location Details' :
                'Document Uploads'
              }
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-8 md:p-12 shadow-2xl">
            {error && (
              <div className="mb-6 p-4 bg-rose-500/20 border border-rose-500/30 rounded-xl flex items-center gap-3 text-rose-100 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-8">
              
              {/* Step 1: Contact Details */}
              {step === 1 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Primary Contact Person</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Full Name *</label>
                      <input name="contactFullName" value={formData.contactFullName} onChange={handleInputChange} required placeholder="John Doe"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Role *</label>
                      <select name="contactRole" value={formData.contactRole} onChange={handleInputChange} required
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 appearance-none">
                        <option value="" className="bg-slate-800">Select Role</option>
                        <option value="Owner" className="bg-slate-800">Owner</option>
                        <option value="Manager" className="bg-slate-800">Manager</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1 flex justify-between">
                        <span>Personal Phone *</span> <span className="text-cyan-400">(OTP verify)</span>
                      </label>
                      <input name="contactPhone" type="tel" value={formData.contactPhone} onChange={handleInputChange} required placeholder="9876543210"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1 flex justify-between">
                        <span>Personal Email ID *</span> <span className="text-cyan-400">Used for Login</span>
                      </label>
                      <input name="contactEmail" type="email" value={formData.contactEmail} onChange={handleInputChange} required placeholder="john@example.com"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Create Account Password *</label>
                    <input name="password" type="password" value={formData.password} onChange={handleInputChange} required placeholder="Min 6 characters"
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                  </div>
                </div>
              )}

              {/* Step 2: Organization Details */}
              {step === 2 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Organization Details</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Organization Name *</label>
                      <input name="orgName" value={formData.orgName} onChange={handleInputChange} required placeholder="City Healthcare"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Organization Type *</label>
                      <select name="partnerType" value={formData.partnerType} onChange={handleInputChange} required
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 appearance-none">
                        <option value="" className="bg-slate-800">Select Type</option>
                        <option value="Hospital" className="bg-slate-800">Hospital</option>
                        <option value="Clinic" className="bg-slate-800">Clinic</option>
                        <option value="Pharmacy" className="bg-slate-800">Pharmacy</option>
                        <option value="Lab" className="bg-slate-800">Lab</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Registration Number *</label>
                      <input name="registrationNumber" value={formData.registrationNumber} onChange={handleInputChange} required placeholder="Reg No."
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Year of Establishment</label>
                      <input name="establishmentYear" type="number" value={formData.establishmentYear} onChange={handleInputChange} placeholder="YYYY"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1 flex justify-between">
                        <span>Official Phone Number *</span> <span className="text-cyan-400">(OTP verify)</span>
                      </label>
                      <input name="officialPhone" type="tel" value={formData.officialPhone} onChange={handleInputChange} required placeholder="Business Phone"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1 flex justify-between">
                        <span>Official Email Address *</span> <span className="text-cyan-400">(Email verify)</span>
                      </label>
                      <input name="officialEmail" type="email" value={formData.officialEmail} onChange={handleInputChange} required placeholder="contact@hospital.com"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Description (Optional)</label>
                    <textarea name="description" value={formData.description} onChange={handleInputChange} rows="3" placeholder="Briefly describe your services..."
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 resize-none" />
                  </div>
                </div>
              )}

              {/* Step 3: Location Details */}
              {step === 3 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Location Details</h3>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Full Address *</label>
                    <input name="address" value={formData.address} onChange={handleInputChange} required placeholder="Street / Building No."
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">City *</label>
                      <input name="city" value={formData.city} onChange={handleInputChange} required placeholder="City"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">State *</label>
                      <input name="state" value={formData.state} onChange={handleInputChange} required placeholder="State"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Pincode *</label>
                      <input name="pincode" value={formData.pincode} onChange={handleInputChange} required placeholder="Pincode"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Landmark (Optional)</label>
                      <input name="landmark" value={formData.landmark} onChange={handleInputChange} placeholder="Near..."
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4: Documents */}
              {step === 4 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Document Uploads</h3>
                  <p className="text-indigo-200 text-sm">Please upload valid organizational and identity documents. (Max 5MB each)</p>

                  {/* Gov ID */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-2 mb-4">
                      <FileText className="w-5 h-5 text-cyan-400" />
                      <label className="text-sm font-bold text-indigo-200 uppercase tracking-widest">Gov. ID Proof (Aadhaar/PAN/Passport) *</label>
                    </div>
                    {documentPreviews.governmentIdProof ? (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          <p className="text-sm text-indigo-200 flex-1 truncate">{documents.governmentIdProof.name}</p>
                          <button type="button" onClick={() => removeDocument('governmentIdProof')} className="px-3 py-1 bg-rose-500/20 text-rose-300 rounded-lg text-sm font-semibold">Remove</button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-3 p-6 border-2 border-dashed border-white/20 rounded-xl cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/5 transition-all">
                        <Upload className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm text-indigo-200">Click to upload or drag and drop</span>
                        <input type="file" onChange={(e) => handleFileChange(e, 'governmentIdProof')} accept=".pdf,.jpg,.jpeg,.png" className="hidden" />
                      </label>
                    )}
                  </div>

                  {/* Medical Registration */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-2 mb-4">
                      <Building2 className="w-5 h-5 text-cyan-400" />
                      <label className="text-sm font-bold text-indigo-200 uppercase tracking-widest">Medical / Clinic Registration Certificate *</label>
                    </div>
                    {documentPreviews.medicalRegistrationCert ? (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          <p className="text-sm text-indigo-200 flex-1 truncate">{documents.medicalRegistrationCert.name}</p>
                          <button type="button" onClick={() => removeDocument('medicalRegistrationCert')} className="px-3 py-1 bg-rose-500/20 text-rose-300 rounded-lg text-sm font-semibold">Remove</button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-3 p-6 border-2 border-dashed border-white/20 rounded-xl cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/5 transition-all">
                        <Upload className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm text-indigo-200">Click to upload or drag and drop</span>
                        <input type="file" onChange={(e) => handleFileChange(e, 'medicalRegistrationCert')} accept=".pdf,.jpg,.jpeg,.png" className="hidden" />
                      </label>
                    )}
                  </div>

                  {/* Drug License (Conditional/Optional based on logic, keeping it as requested text input) */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Drug License Number (Required for Pharmacies)</label>
                    <input name="drugLicenseNumber" value={formData.drugLicenseNumber} onChange={handleInputChange} placeholder="e.g. DL-12345"
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400" />
                  </div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="flex gap-4 pt-8">
                {step > 1 && (
                  <button type="button" onClick={() => setStep(step - 1)} className="px-8 py-3 bg-white/10 text-white rounded-xl font-semibold transition-all hover:bg-white/20">
                    ← Back
                  </button>
                )}

                {step < 4 ? (
                  <button type="button" onClick={handleNextStep} className="flex-1 py-3 bg-cyan-400 hover:bg-cyan-300 text-indigo-900 rounded-xl font-bold uppercase tracking-widest transition-all">
                    Next →
                  </button>
                ) : (
                  <button type="submit" disabled={loading} className="flex-1 py-3 bg-white text-indigo-900 rounded-xl font-bold uppercase tracking-widest hover:bg-cyan-50 transition-all disabled:opacity-70 flex justify-center gap-2">
                    {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> Submitting...</> : 'Submit Application'}
                  </button>
                )}
              </div>

            </form>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default PartnerRegister;