import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import {
  User,
  Mail,
  Lock,
  Phone,
  Stethoscope,
  IndianRupee,
  Building2,
  FileText,
  Calendar,
  Clock,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Upload,
  X
} from 'lucide-react';

const DoctorRegister = () => {
  // Define constants first (before state initialization)
  const SPECIALIZATIONS = [
    'Cardiologist',
    'Dermatologist',
    'Pediatrician',
    'Orthopedist',
    'General Physician',
    'Neurologist',
    'Psychiatrist',
    'ENT Specialist',
    'Ophthalmologist',
    'Dentist',
    'Other'
  ];

  const DAYS = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday'
  ];

  const QUALIFICATIONS = ['MBBS', 'MD', 'MS', 'DM', 'MCh', 'DNB', 'Other'];

  // Helper function to generate default availability
  const generateDefaultAvailability = () => {
    return DAYS.map(day => ({
      day,
      isAvailable: false,
      startTime: '09:00',
      endTime: '17:00'
    }));
  };

  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    // Basic Info
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
    // Professional Info
    specialization: '',
    medicalRegistrationNumber: '',
    qualifications: [{ degree: '', institution: '', yearCompleted: new Date().getFullYear() }],
    experienceYears: '',
    // Clinic Info
    clinicName: '',
    clinicAddress: '',
    consultationFee: '',
    // Availability
    availability: generateDefaultAvailability(),
  });

  const [documents, setDocuments] = useState({
    medicalLicense: null,
    degreeCertificate: null,
    governmentIdProof: null
  });

  const [documentPreviews, setDocumentPreviews] = useState({
    medicalLicense: null,
    degreeCertificate: null,
    governmentIdProof: null
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isPendingApproval, setIsPendingApproval] = useState(false);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleQualificationChange = (index, field, value) => {
    const updatedQualifications = [...formData.qualifications];
    updatedQualifications[index] = {
      ...updatedQualifications[index],
      [field]: value
    };
    setFormData(prev => ({
      ...prev,
      qualifications: updatedQualifications
    }));
  };

  const addQualification = () => {
    setFormData(prev => ({
      ...prev,
      qualifications: [...prev.qualifications, { degree: '', institution: '', yearCompleted: new Date().getFullYear() }]
    }));
  };

  const removeQualification = (index) => {
    setFormData(prev => ({
      ...prev,
      qualifications: prev.qualifications.filter((_, i) => i !== index)
    }));
  };

  const handleAvailabilityChange = (day, field, value) => {
    const updatedAvailability = formData.availability.map(slot =>
      slot.day === day ? { ...slot, [field]: value } : slot
    );
    setFormData(prev => ({
      ...prev,
      availability: updatedAvailability
    }));
  };

  const handleFileChange = (e, documentType) => {
    const file = e.target.files[0];
    if (file) {
      // Validate file type (only PDF and images)
      const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
      if (!allowedTypes.includes(file.type)) {
        setError('Only PDF and image files (JPG, PNG) are allowed');
        return;
      }

      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        setError('File size must not exceed 5MB');
        return;
      }

      setDocuments(prev => ({
        ...prev,
        [documentType]: file
      }));

      // Create preview
      const reader = new FileReader();
      reader.onloadend = () => {
        setDocumentPreviews(prev => ({
          ...prev,
          [documentType]: reader.result
        }));
      };
      reader.readAsDataURL(file);
      setError('');
    }
  };

  const removeDocument = (documentType) => {
    setDocuments(prev => ({
      ...prev,
      [documentType]: null
    }));
    setDocumentPreviews(prev => ({
      ...prev,
      [documentType]: null
    }));
  };

  const validateStep = (stepNumber) => {
    switch (stepNumber) {
      case 1:
        if (!formData.firstName || !formData.lastName || !formData.email || !formData.password || !formData.phone) {
          setError('Please fill in all basic information fields');
          return false;
        }
        if (formData.password.length < 6) {
          setError('Password must be at least 6 characters');
          return false;
        }
        break;
      case 2:
        if (!formData.specialization || !formData.medicalRegistrationNumber || !formData.experienceYears) {
          setError('Please fill in all professional information');
          return false;
        }
        if (formData.qualifications.some(q => !q.degree || !q.institution)) {
          setError('Please complete all qualifications');
          return false;
        }
        break;
      case 3:
        if (!formData.clinicName || !formData.clinicAddress || !formData.consultationFee) {
          setError('Please fill in clinic information');
          return false;
        }
        break;
      case 4:
        if (!documents.medicalLicense || !documents.degreeCertificate || !documents.governmentIdProof) {
          setError('Please upload all required documents');
          return false;
        }
        break;
      default:
        return true;
    }
    setError('');
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(step)) {
      setStep(step + 1);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(step)) return;

    setLoading(true);
    setError('');

    try {
      const formDataToSend = new FormData();

      // Add user fields
      formDataToSend.append('firstName', formData.firstName);
      formDataToSend.append('lastName', formData.lastName);
      formDataToSend.append('email', formData.email);
      formDataToSend.append('password', formData.password);
      formDataToSend.append('phone', formData.phone);

      // Add doctor fields
      formDataToSend.append('specialization', formData.specialization);
      formDataToSend.append('medicalRegistrationNumber', formData.medicalRegistrationNumber);
      formDataToSend.append('qualifications', JSON.stringify(formData.qualifications));
      formDataToSend.append('experienceYears', formData.experienceYears);
      formDataToSend.append('clinicName', formData.clinicName);
      formDataToSend.append('clinicAddress', formData.clinicAddress);
      formDataToSend.append('consultationFee', formData.consultationFee);
      formDataToSend.append('availability', JSON.stringify(formData.availability));

      // Add documents
      formDataToSend.append('medicalLicense', documents.medicalLicense);
      formDataToSend.append('degreeCertificate', documents.degreeCertificate);
      formDataToSend.append('governmentIdProof', documents.governmentIdProof);

      // ---> FIX: Explicitly set headers to multipart/form-data <---
      await api.post('/auth/register-doctor', formDataToSend, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setIsPendingApproval(true);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.errors?.[0]?.message || 'Registration failed. Please try again.');
      window.scrollTo(0, 0);
    } finally {
      setLoading(false);
    }
  };

  // Success view for doctors waiting for Admin approval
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
              <h2 className="text-3xl font-bold text-white font-serif mb-4">Registration Submitted!</h2>
              <p className="text-indigo-100 leading-relaxed mb-8">
                Thank you for registering with <strong>SwasthSetu</strong>. Your application including all documents is now under admin verification. 
                You will receive an email once approved and can then access your doctor dashboard.
              </p>
              <div className="bg-white/10 border border-white/20 rounded-xl p-4 mb-8 text-left">
                <p className="text-xs text-indigo-200 font-semibold mb-2">What happens next?</p>
                <ul className="text-sm text-indigo-100 space-y-2">
                  <li>✓ Admin reviews your credentials</li>
                  <li>✓ Documents are verified</li>
                  <li>✓ You receive approval email</li>
                  <li>✓ Access your dashboard immediately</li>
                </ul>
              </div>
              <div className="space-y-3">
                <p className="text-indigo-200 text-sm">Average verification time: 24-48 hours</p>
                <Link to="/" className="inline-flex items-center gap-2 text-cyan-400 font-bold hover:text-cyan-300 transition-colors">
                  Return to Home <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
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
                step === 1 ? 'Basic Information' :
                step === 2 ? 'Professional Details' :
                step === 3 ? 'Clinic Information' :
                'Upload Documents'
              }
            </p>
          </div>

          {/* Form Container */}
          <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-[2rem] p-8 md:p-12 shadow-2xl">
            {error && (
              <div className="mb-6 p-4 bg-rose-500/20 border border-rose-500/30 rounded-xl flex items-center gap-3 text-rose-100 text-sm animate-in slide-in-from-top">
                <AlertCircle className="w-5 h-5 shrink-0" />
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Step 1: Basic Information */}
              {step === 1 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Basic Information</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">First Name</label>
                      <div className="relative">
                        <User className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input
                          type="text"
                          name="firstName"
                          value={formData.firstName}
                          onChange={handleInputChange}
                          placeholder="John"
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Last Name</label>
                      <div className="relative">
                        <User className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input
                          type="text"
                          name="lastName"
                          value={formData.lastName}
                          onChange={handleInputChange}
                          placeholder="Doe"
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Email Address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                      <input
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleInputChange}
                        placeholder="john@example.com"
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Phone Number</label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input
                          type="tel"
                          name="phone"
                          value={formData.phone}
                          onChange={handleInputChange}
                          placeholder="9876543210"
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input
                          type="password"
                          name="password"
                          value={formData.password}
                          onChange={handleInputChange}
                          placeholder="Min. 6 characters"
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Professional Details */}
              {step === 2 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Professional Details</h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Specialization</label>
                      <div className="relative">
                        <Stethoscope className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <select
                          name="specialization"
                          value={formData.specialization}
                          onChange={handleInputChange}
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white outline-none focus:ring-2 focus:ring-cyan-400 transition-all appearance-none"
                        >
                          <option value="" className="bg-slate-800">Select Specialization</option>
                          {SPECIALIZATIONS.map(spec => (
                            <option key={spec} value={spec} className="bg-slate-800">{spec}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Medical Registration Number</label>
                      <div className="relative">
                        <FileText className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                        <input
                          type="text"
                          name="medicalRegistrationNumber"
                          value={formData.medicalRegistrationNumber}
                          onChange={handleInputChange}
                          placeholder="e.g., MCI123456"
                          className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Years of Experience</label>
                    <div className="relative">
                      <Calendar className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                      <input
                        type="number"
                        name="experienceYears"
                        value={formData.experienceYears}
                        onChange={handleInputChange}
                        placeholder="e.g., 10"
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                      />
                    </div>
                  </div>

                  {/* Qualifications */}
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest">Qualifications</label>
                      <button
                        type="button"
                        onClick={addQualification}
                        className="text-xs font-bold text-cyan-400 hover:text-cyan-300 uppercase tracking-widest"
                      >
                        + Add Another
                      </button>
                    </div>

                    {formData.qualifications.map((qual, index) => (
                      <div key={index} className="space-y-3 p-4 bg-white/5 border border-white/10 rounded-xl">
                        <div className="flex justify-between items-center mb-3">
                          <p className="text-sm text-indigo-300">Qualification {index + 1}</p>
                          {formData.qualifications.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeQualification(index)}
                              className="text-rose-400 hover:text-rose-300"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <select
                            value={qual.degree}
                            onChange={(e) => handleQualificationChange(index, 'degree', e.target.value)}
                            className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm outline-none focus:ring-2 focus:ring-cyan-400 appearance-none"
                          >
                            <option value="" className="bg-slate-800">Select Degree</option>
                            {QUALIFICATIONS.map(deg => (
                              <option key={deg} value={deg} className="bg-slate-800">{deg}</option>
                            ))}
                          </select>

                          <input
                            type="text"
                            value={qual.institution}
                            onChange={(e) => handleQualificationChange(index, 'institution', e.target.value)}
                            placeholder="Institution"
                            className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400"
                          />

                          <input
                            type="number"
                            value={qual.yearCompleted}
                            onChange={(e) => handleQualificationChange(index, 'yearCompleted', parseInt(e.target.value))}
                            placeholder="Year"
                            className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 3: Clinic Information */}
              {step === 3 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Clinic Information</h3>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Clinic/Hospital Name</label>
                    <div className="relative">
                      <Building2 className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                      <input
                        type="text"
                        name="clinicName"
                        value={formData.clinicName}
                        onChange={handleInputChange}
                        placeholder="e.g., City Medical Center"
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Clinic Address</label>
                    <input
                      type="text"
                      name="clinicAddress"
                      value={formData.clinicAddress}
                      onChange={handleInputChange}
                      placeholder="e.g., 123 Main St, City, State 12345"
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest ml-1">Consultation Fee (₹)</label>
                    <div className="relative">
                      <IndianRupee className="absolute left-3 top-3 w-4 h-4 text-indigo-400" />
                      <input
                        type="number"
                        name="consultationFee"
                        value={formData.consultationFee}
                        onChange={handleInputChange}
                        placeholder="e.g., 500"
                        className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-400 outline-none focus:ring-2 focus:ring-cyan-400 transition-all"
                      />
                    </div>
                  </div>

                  {/* Availability */}
                  <div className="space-y-4">
                    <label className="text-xs font-bold text-indigo-200 uppercase tracking-widest">Availability</label>
                    <div className="grid grid-cols-1 gap-3">
                      {formData.availability.map((slot) => (
                        <div key={slot.day} className="flex items-center gap-4 p-4 bg-white/5 border border-white/10 rounded-xl">
                          <div className="flex items-center gap-2 flex-1">
                            <input
                              type="checkbox"
                              checked={slot.isAvailable}
                              onChange={(e) => handleAvailabilityChange(slot.day, 'isAvailable', e.target.checked)}
                              className="w-4 h-4 rounded cursor-pointer"
                            />
                            <span className="text-sm font-semibold text-white w-20">{slot.day}</span>
                          </div>

                          {slot.isAvailable && (
                            <div className="flex items-center gap-2">
                              <Clock className="w-4 h-4 text-indigo-400" />
                              <input
                                type="time"
                                value={slot.startTime}
                                onChange={(e) => handleAvailabilityChange(slot.day, 'startTime', e.target.value)}
                                className="px-2 py-1 bg-white/5 border border-white/10 rounded text-white text-sm outline-none focus:ring-2 focus:ring-cyan-400"
                              />
                              <span className="text-white">to</span>
                              <input
                                type="time"
                                value={slot.endTime}
                                onChange={(e) => handleAvailabilityChange(slot.day, 'endTime', e.target.value)}
                                className="px-2 py-1 bg-white/5 border border-white/10 rounded text-white text-sm outline-none focus:ring-2 focus:ring-cyan-400"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4: Document Upload */}
              {step === 4 && (
                <div className="space-y-6 animate-in fade-in">
                  <h3 className="text-2xl font-bold text-white mb-6">Upload Documents</h3>
                  <p className="text-indigo-200 text-sm">Please upload all required documents. Accepted formats: PDF, JPG, PNG (Max 5MB each)</p>

                  {/* Medical License */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-2 mb-4">
                      <FileText className="w-5 h-5 text-cyan-400" />
                      <label className="text-sm font-bold text-indigo-200 uppercase tracking-widest">Medical License Certificate *</label>
                    </div>

                    {documentPreviews.medicalLicense ? (
                      <div className="space-y-3">
                        {documents.medicalLicense.type.startsWith('image') ? (
                          <img src={documentPreviews.medicalLicense} alt="Medical License" className="w-full h-48 object-cover rounded-lg" />
                        ) : (
                          <div className="w-full h-48 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center">
                            <FileText className="w-12 h-12 text-indigo-400" />
                          </div>
                        )}
                        <div className="flex gap-2">
                          <p className="text-sm text-indigo-200 flex-1 truncate">{documents.medicalLicense.name}</p>
                          <button
                            type="button"
                            onClick={() => removeDocument('medicalLicense')}
                            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 rounded-lg text-sm font-semibold transition-all"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-3 p-6 border-2 border-dashed border-white/20 rounded-xl cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/5 transition-all">
                        <Upload className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm text-indigo-200">Click to upload or drag and drop</span>
                        <input
                          type="file"
                          onChange={(e) => handleFileChange(e, 'medicalLicense')}
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  {/* Degree Certificate */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-2 mb-4">
                      <FileText className="w-5 h-5 text-cyan-400" />
                      <label className="text-sm font-bold text-indigo-200 uppercase tracking-widest">Degree Certificate *</label>
                    </div>

                    {documentPreviews.degreeCertificate ? (
                      <div className="space-y-3">
                        {documents.degreeCertificate.type.startsWith('image') ? (
                          <img src={documentPreviews.degreeCertificate} alt="Degree Certificate" className="w-full h-48 object-cover rounded-lg" />
                        ) : (
                          <div className="w-full h-48 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center">
                            <FileText className="w-12 h-12 text-indigo-400" />
                          </div>
                        )}
                        <div className="flex gap-2">
                          <p className="text-sm text-indigo-200 flex-1 truncate">{documents.degreeCertificate.name}</p>
                          <button
                            type="button"
                            onClick={() => removeDocument('degreeCertificate')}
                            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 rounded-lg text-sm font-semibold transition-all"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-3 p-6 border-2 border-dashed border-white/20 rounded-xl cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/5 transition-all">
                        <Upload className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm text-indigo-200">Click to upload or drag and drop</span>
                        <input
                          type="file"
                          onChange={(e) => handleFileChange(e, 'degreeCertificate')}
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  {/* Government ID Proof */}
                  <div className="space-y-3 p-6 bg-white/5 border border-white/10 rounded-2xl">
                    <div className="flex items-center gap-2 mb-4">
                      <FileText className="w-5 h-5 text-cyan-400" />
                      <label className="text-sm font-bold text-indigo-200 uppercase tracking-widest">Government ID Proof *</label>
                    </div>

                    {documentPreviews.governmentIdProof ? (
                      <div className="space-y-3">
                        {documents.governmentIdProof.type.startsWith('image') ? (
                          <img src={documentPreviews.governmentIdProof} alt="Government ID" className="w-full h-48 object-cover rounded-lg" />
                        ) : (
                          <div className="w-full h-48 bg-white/5 border border-white/10 rounded-lg flex items-center justify-center">
                            <FileText className="w-12 h-12 text-indigo-400" />
                          </div>
                        )}
                        <div className="flex gap-2">
                          <p className="text-sm text-indigo-200 flex-1 truncate">{documents.governmentIdProof.name}</p>
                          <button
                            type="button"
                            onClick={() => removeDocument('governmentIdProof')}
                            className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 rounded-lg text-sm font-semibold transition-all"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-3 p-6 border-2 border-dashed border-white/20 rounded-xl cursor-pointer hover:border-cyan-400 hover:bg-cyan-500/5 transition-all">
                        <Upload className="w-5 h-5 text-cyan-400" />
                        <span className="text-sm text-indigo-200">Click to upload or drag and drop</span>
                        <input
                          type="file"
                          onChange={(e) => handleFileChange(e, 'governmentIdProof')}
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="flex gap-4 pt-8">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep(step - 1)}
                    className="px-8 py-3 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl font-semibold transition-all"
                  >
                    ← Back
                  </button>
                )}

                {step < 4 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="flex-1 py-3 bg-cyan-400 hover:bg-cyan-300 text-indigo-900 rounded-xl font-bold uppercase tracking-widest transition-all hover:-translate-y-0.5"
                  >
                    Next →
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 bg-white text-indigo-900 rounded-xl font-bold uppercase tracking-widest hover:bg-cyan-50 hover:-translate-y-0.5 transition-all disabled:opacity-70 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      'Submit Registration'
                    )}
                  </button>
                )}
              </div>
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

export default DoctorRegister;