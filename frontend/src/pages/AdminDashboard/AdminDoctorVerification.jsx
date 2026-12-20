import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import {
  ShieldCheck, Clock, CheckCircle, Loader2, Stethoscope, FileText,
  AlertCircle, Eye, X, ArrowLeft, Download, UserCheck, UserX
} from 'lucide-react';

const AdminDoctorVerification = () => {
  const [pendingDoctors, setPendingDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const liveRevision = useLiveRevision('doctors account');
  useEffect(() => {
    fetchPendingDoctors();
  }, [liveRevision]);

  const fetchPendingDoctors = async () => {
    try {
      if (!liveRevision) setLoading(true);
      const res = await api.get('/admin/pending-doctors');
      setPendingDoctors(res.data);
      setError('');
    } catch (err) {
      console.error('Failed to fetch pending doctors:', err);
      setError(err.response?.data?.message || 'Failed to fetch pending doctors');
    } finally {
      setLoading(false);
    }
  };

  const handleApproveDoctor = async () => {
    if (!selectedDoctor?._id) return;

    setSubmitting(true);
    setError('');
    try {
      await api.put(`/admin/approve-doctor/${selectedDoctor._id}`, {
        verificationNotes: approvalNotes || 'Approved by admin'
      });

      setSuccess('Doctor approved successfully!');
      setPendingDoctors(prev => prev.filter(d => d._id !== selectedDoctor._id));
      setSelectedDoctor(null);
      setApprovalNotes('');
      
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to approve doctor');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectDoctor = async () => {
    if (!selectedDoctor?._id || !rejectionReason.trim()) {
      setError('Please provide a rejection reason');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await api.put(`/admin/reject-doctor/${selectedDoctor._id}`, {
        rejectionReason: rejectionReason.trim()
      });

      setSuccess('Doctor application rejected');
      setPendingDoctors(prev => prev.filter(d => d._id !== selectedDoctor._id));
      setSelectedDoctor(null);
      setRejectionReason('');
      
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reject doctor');
    } finally {
      setSubmitting(false);
    }
  };

  const fieldLabel = "text-xs font-bold text-slate-400 uppercase tracking-widest mb-1";

  const BgLayers = () => (
    <>
      <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
    </>
  );

  if (selectedDoctor) {
    return (
      <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
        <Sidebar />
        
        <div className="relative flex-1 overflow-hidden">
          <BgLayers />
          <div className="relative p-8 overflow-y-auto">
            <div className="max-w-4xl mx-auto">
              {/* Header */}
              <div className="mb-8">
                <button
                  onClick={() => setSelectedDoctor(null)}
                  className="flex items-center gap-2 font-bold mb-4 transition-colors"
                  style={{ color: '#0047ab', fontFamily: "'DM Sans', sans-serif" }}
                >
                  <ArrowLeft className="w-5 h-5" /> Back to List
                </button>
                <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e] flex items-center gap-3">
                  <Stethoscope className="w-8 h-8" style={{ color: '#0047ab' }} /> Doctor Verification <span className="italic" style={{ color: '#0047ab' }}>Details</span>
                </h1>
              </div>

              {error && (
                <div
                  className="mb-6 p-4 rounded-xl flex items-start gap-3 border"
                  style={{ background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#b91c1c' }}
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold">{error}</p>
                </div>
              )}

              {success && (
                <div
                  className="mb-6 p-4 rounded-xl flex items-start gap-3 border"
                  style={{ background: '#ddf7f4', borderColor: 'rgba(20,163,151,0.22)', color: '#14a397' }}
                >
                  <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="text-sm font-semibold">{success}</p>
                </div>
              )}

              <div className="space-y-6">
                {/* Personal Information */}
                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                  <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                    <UserCheck className="w-5 h-5" style={{ color: '#0047ab' }} /> Personal Information
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <p className={fieldLabel}>Full Name</p>
                      <p className="text-lg font-bold text-[#07112e]">
                        {selectedDoctor.user?.firstName} {selectedDoctor.user?.lastName}
                      </p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Email</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.user?.email}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Phone</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.user?.phone}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Registration Date</p>
                      <p className="text-lg font-bold text-[#07112e]">
                        {new Date(selectedDoctor.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Professional Information */}
                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                  <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                    <Stethoscope className="w-5 h-5" style={{ color: '#14a397' }} /> Professional Information
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <p className={fieldLabel}>Specialization</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.specialization}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Medical Registration #</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.medicalRegistrationNumber}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Experience (Years)</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.experienceYears}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Consultation Fee</p>
                      <p className="text-lg font-bold" style={{ color: '#14a397' }}>₹{selectedDoctor.consultationFee}</p>
                    </div>
                  </div>

                  {/* Qualifications */}
                  <div className="mt-6">
                    <p className={`${fieldLabel} mb-3`}>Qualifications</p>
                    <div className="space-y-2">
                      {selectedDoctor.qualifications?.map((qual, index) => (
                        <div key={index} className="flex items-center gap-3 p-3 rounded-lg" style={{ background: '#f4f8fd' }}>
                          <div
                            className="w-8 h-8 rounded flex items-center justify-center font-bold text-sm"
                            style={{ background: '#e8f2ff', color: '#0047ab' }}
                          >
                            {index + 1}
                          </div>
                          <div>
                            <p className="font-bold text-[#07112e]">{qual.degree}</p>
                            <p className="text-sm text-slate-600">{qual.institution} • {qual.yearCompleted}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Clinic Information */}
                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                  <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                    <FileText className="w-5 h-5" style={{ color: '#0047ab' }} /> Clinic Information
                  </h2>

                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <p className={fieldLabel}>Clinic/Hospital Name</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.clinicName}</p>
                    </div>
                    <div>
                      <p className={fieldLabel}>Address</p>
                      <p className="text-lg font-bold text-[#07112e]">{selectedDoctor.clinicAddress}</p>
                    </div>
                  </div>
                </div>

                {/* Documents */}
                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                  <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                    <FileText className="w-5 h-5" style={{ color: '#0047ab' }} /> Uploaded Documents
                  </h2>

                  <div className="grid grid-cols-1 gap-6">
                    {selectedDoctor.registrationDocuments?.medicalLicense && (
                      <div className="border rounded-xl p-4" style={{ borderColor: '#e9eefb' }}>
                        <p className="text-sm font-bold text-[#07112e] mb-3 flex items-center gap-2">
                          <FileText className="w-4 h-4" style={{ color: '#0047ab' }} /> Medical License Certificate
                        </p>
                        <a
                          href={selectedDoctor.registrationDocuments.medicalLicense.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-colors"
                          style={{ background: '#e8f2ff', color: '#0047ab' }}
                        >
                          <Download className="w-4 h-4" /> View Document
                        </a>
                      </div>
                    )}

                    {selectedDoctor.registrationDocuments?.degreeCertificate && (
                      <div className="border rounded-xl p-4" style={{ borderColor: '#e9eefb' }}>
                        <p className="text-sm font-bold text-[#07112e] mb-3 flex items-center gap-2">
                          <FileText className="w-4 h-4" style={{ color: '#0047ab' }} /> Degree Certificate
                        </p>
                        <a
                          href={selectedDoctor.registrationDocuments.degreeCertificate.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-colors"
                          style={{ background: '#e8f2ff', color: '#0047ab' }}
                        >
                          <Download className="w-4 h-4" /> View Document
                        </a>
                      </div>
                    )}

                    {selectedDoctor.registrationDocuments?.governmentIdProof && (
                      <div className="border rounded-xl p-4" style={{ borderColor: '#e9eefb' }}>
                        <p className="text-sm font-bold text-[#07112e] mb-3 flex items-center gap-2">
                          <FileText className="w-4 h-4" style={{ color: '#0047ab' }} /> Government ID Proof
                        </p>
                        <a
                          href={selectedDoctor.registrationDocuments.governmentIdProof.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-colors"
                          style={{ background: '#e8f2ff', color: '#0047ab' }}
                        >
                          <Download className="w-4 h-4" /> View Document
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* Verification Decision */}
                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                  <h2 className="text-xl font-bold text-[#07112e] mb-6">Verification Decision</h2>

                  <div className="space-y-6">
                    {/* Approval Section */}
                    <div className="space-y-4">
                      <label className="text-sm font-bold text-[#07112e] block">
                        Approval Notes (Optional)
                      </label>
                      <textarea
                        value={approvalNotes}
                        onChange={(e) => setApprovalNotes(e.target.value)}
                        placeholder="Add any notes for the doctor..."
                        className="w-full px-4 py-3 rounded-xl resize-none outline-none border"
                        style={{ borderColor: '#cfe0f3' }}
                        onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                        onBlur={(e) => (e.target.style.boxShadow = 'none')}
                        rows="3"
                      />
                      <button
                        onClick={handleApproveDoctor}
                        disabled={submitting}
                        className="w-full py-3 text-white font-bold rounded-xl shadow-sm transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        style={{ background: '#14a397' }}
                        onMouseEnter={(e) => !submitting && (e.currentTarget.style.background = '#0f8f84')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#14a397')}
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" /> Approving...
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-5 h-5" /> Approve Doctor
                          </>
                        )}
                      </button>
                    </div>

                    <div className="border-t pt-6" style={{ borderColor: '#e9eefb' }}>
                      <label className="text-sm font-bold text-[#07112e] block mb-4">
                        Rejection Reason (if rejected)
                      </label>
                      <textarea
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Provide a reason for rejection..."
                        className="w-full px-4 py-3 rounded-xl resize-none outline-none border mb-4"
                        style={{ borderColor: '#cfe0f3' }}
                        onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(225,29,72,0.25)')}
                        onBlur={(e) => (e.target.style.boxShadow = 'none')}
                        rows="3"
                      />
                      <button
                        onClick={handleRejectDoctor}
                        disabled={submitting || !rejectionReason.trim()}
                        className="w-full py-3 text-white font-bold rounded-xl shadow-sm transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        style={{ background: '#e11d48' }}
                        onMouseEnter={(e) => !submitting && (e.currentTarget.style.background = '#be123c')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#e11d48')}
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" /> Rejecting...
                          </>
                        ) : (
                          <>
                            <UserX className="w-5 h-5" /> Reject Application
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
      <Sidebar />
      
      <div className="relative flex-1 overflow-hidden">
        <BgLayers />
        <div className="relative p-8 overflow-y-auto">
          <div className="max-w-6xl mx-auto">
            
            {/* Header */}
            <div className="mb-8">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e] flex items-center gap-3">
                <ShieldCheck className="w-8 h-8" style={{ color: '#0047ab' }} /> Doctor <span className="text-3xl font-bold text-[#07112e] flex items-center gap-3">Verifications</span>
              </h1>
              <p className="mt-2 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Review and approve pending doctor registrations
              </p>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
              <div className="bg-white/86 backdrop-blur p-6 rounded-2xl border" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-1">Pending Doctors</p>
                <p className="text-5xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif", color: '#9a6c14' }}>
                  {pendingDoctors.length}
                </p>
              </div>
            </div>

            {error && !loading && (
              <div
                className="mb-6 p-4 rounded-xl flex items-start gap-3 border"
                style={{ background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#b91c1c' }}
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-semibold">{error}</p>
              </div>
            )}

            <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
              <Clock className="w-5 h-5" style={{ color: '#9a6c14' }} /> Pending Doctor Registrations
            </h2>

            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="animate-spin w-10 h-10" style={{ color: '#0047ab' }} />
              </div>
            ) : pendingDoctors.length === 0 ? (
              <div className="bg-white/86 backdrop-blur border-2 border-dashed rounded-2xl p-20 text-center" style={{ borderColor: '#cfe0f3' }}>
                <CheckCircle className="mx-auto w-12 h-12 mb-4" style={{ color: '#14a397' }} />
                <p className="font-bold text-[#07112e] text-lg">No Pending Doctors</p>
                <p className="text-slate-500 text-sm mt-1">All doctor applications have been verified.</p>
              </div>
            ) : (
              <div className="grid gap-4">
                {pendingDoctors.map(doctor => (
                  <div
                    key={doctor._id}
                    className="bg-white/86 backdrop-blur border rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)] gap-4"
                    style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                        style={{ background: '#ddf7f4', color: '#14a397' }}
                      >
                        <Stethoscope className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="font-bold text-[#07112e]">
                          Dr. {doctor.user?.firstName} {doctor.user?.lastName}
                        </p>
                        <p className="text-sm text-slate-500">
                          {doctor.specialization} • {doctor.user?.email}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Registered: {new Date(doctor.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    
                    <button
                      onClick={() => setSelectedDoctor(doctor)}
                      className="px-6 py-2 text-white font-bold text-sm rounded-xl shadow-sm transition-colors flex items-center gap-2 whitespace-nowrap"
                      style={{ background: '#0047ab' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#003a8c')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
                    >
                      <Eye className="w-4 h-4" /> Review Details
                    </button>
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDoctorVerification;