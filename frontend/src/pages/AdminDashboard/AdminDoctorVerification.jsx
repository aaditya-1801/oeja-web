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

  useEffect(() => {
    fetchPendingDoctors();
  }, []);

  const fetchPendingDoctors = async () => {
    try {
      setLoading(true);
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

  if (selectedDoctor) {
    return (
      <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
        <Sidebar />
        
        <div className="flex-1 p-8 overflow-y-auto">
          <div className="max-w-4xl mx-auto">
            {/* Header */}
            <div className="mb-8 animate-in fade-in slide-in-from-top-4 duration-500">
              <button
                onClick={() => setSelectedDoctor(null)}
                className="flex items-center gap-2 text-indigo-600 hover:text-indigo-700 font-bold mb-4 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" /> Back to List
              </button>
              <h1 className="text-3xl font-bold text-slate-900 font-serif flex items-center gap-3">
                <Stethoscope className="text-indigo-600 w-8 h-8" /> Doctor Verification Details
              </h1>
            </div>

            {error && (
              <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 text-rose-800 animate-in slide-in-from-top">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-semibold">{error}</p>
              </div>
            )}

            {success && (
              <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 text-emerald-800 animate-in slide-in-from-top">
                <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-semibold">{success}</p>
              </div>
            )}

            <div className="space-y-6">
              {/* Personal Information */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-indigo-600" /> Personal Information
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Full Name</p>
                    <p className="text-lg font-bold text-slate-900">
                      {selectedDoctor.user?.firstName} {selectedDoctor.user?.lastName}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Email</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.user?.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Phone</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.user?.phone}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Registration Date</p>
                    <p className="text-lg font-bold text-slate-900">
                      {new Date(selectedDoctor.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              </div>

              {/* Professional Information */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-cyan-600" /> Professional Information
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Specialization</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.specialization}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Medical Registration #</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.medicalRegistrationNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Experience (Years)</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.experienceYears}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Consultation Fee</p>
                    <p className="text-lg font-bold text-slate-900">₹{selectedDoctor.consultationFee}</p>
                  </div>
                </div>

                {/* Qualifications */}
                <div className="mt-6">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Qualifications</p>
                  <div className="space-y-2">
                    {selectedDoctor.qualifications?.map((qual, index) => (
                      <div key={index} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg">
                        <div className="w-8 h-8 bg-indigo-100 text-indigo-600 rounded flex items-center justify-center font-bold text-sm">
                          {index + 1}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{qual.degree}</p>
                          <p className="text-sm text-slate-600">{qual.institution} • {qual.yearCompleted}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Clinic Information */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-600" /> Clinic Information
                </h2>

                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Clinic/Hospital Name</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.clinicName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Address</p>
                    <p className="text-lg font-bold text-slate-900">{selectedDoctor.clinicAddress}</p>
                  </div>
                </div>
              </div>

              {/* Documents */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-purple-600" /> Uploaded Documents
                </h2>

                <div className="grid grid-cols-1 gap-6">
                  {selectedDoctor.registrationDocuments?.medicalLicense && (
                    <div className="border border-slate-200 rounded-xl p-4">
                      <p className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-purple-600" /> Medical License Certificate
                      </p>
                      <a
                        href={selectedDoctor.registrationDocuments.medicalLicense.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg font-semibold text-sm transition-colors"
                      >
                        <Download className="w-4 h-4" /> View Document
                      </a>
                    </div>
                  )}

                  {selectedDoctor.registrationDocuments?.degreeCertificate && (
                    <div className="border border-slate-200 rounded-xl p-4">
                      <p className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-purple-600" /> Degree Certificate
                      </p>
                      <a
                        href={selectedDoctor.registrationDocuments.degreeCertificate.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg font-semibold text-sm transition-colors"
                      >
                        <Download className="w-4 h-4" /> View Document
                      </a>
                    </div>
                  )}

                  {selectedDoctor.registrationDocuments?.governmentIdProof && (
                    <div className="border border-slate-200 rounded-xl p-4">
                      <p className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-purple-600" /> Government ID Proof
                      </p>
                      <a
                        href={selectedDoctor.registrationDocuments.governmentIdProof.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg font-semibold text-sm transition-colors"
                      >
                        <Download className="w-4 h-4" /> View Document
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Verification Decision */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Verification Decision</h2>

                <div className="space-y-6">
                  {/* Approval Section */}
                  <div className="space-y-4">
                    <label className="text-sm font-bold text-slate-900 block">
                      Approval Notes (Optional)
                    </label>
                    <textarea
                      value={approvalNotes}
                      onChange={(e) => setApprovalNotes(e.target.value)}
                      placeholder="Add any notes for the doctor..."
                      className="w-full px-4 py-3 border border-slate-200 rounded-xl resize-none outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      rows="3"
                    />
                    <button
                      onClick={handleApproveDoctor}
                      disabled={submitting}
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg shadow-emerald-100 hover:-translate-y-0.5 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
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

                  <div className="border-t border-slate-200 pt-6">
                    <label className="text-sm font-bold text-slate-900 block mb-4">
                      Rejection Reason (if rejected)
                    </label>
                    <textarea
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Provide a reason for rejection..."
                      className="w-full px-4 py-3 border border-slate-200 rounded-xl resize-none outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent mb-4"
                      rows="3"
                    />
                    <button
                      onClick={handleRejectDoctor}
                      disabled={submitting || !rejectionReason.trim()}
                      className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-lg shadow-rose-100 hover:-translate-y-0.5 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2"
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
    );
  }

  return (
    <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          {/* Header */}
          <div className="mb-8 animate-in fade-in slide-in-from-top-4 duration-500">
            <h1 className="text-3xl font-bold text-slate-900 font-serif flex items-center gap-3">
              <ShieldCheck className="text-indigo-600 w-8 h-8" /> Doctor Verifications
            </h1>
            <p className="text-slate-600 mt-2">Review and approve pending doctor registrations</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
              <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-1">Pending Doctors</p>
              <p className="text-4xl font-black text-amber-500">{pendingDoctors.length}</p>
            </div>
          </div>

          {error && !loading && (
            <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 text-rose-800">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm font-semibold">{error}</p>
            </div>
          )}

          <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2 animate-in fade-in">
            <Clock className="text-amber-500 w-5 h-5" /> Pending Doctor Registrations
          </h2>

          {loading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="animate-spin text-indigo-600 w-10 h-10" />
            </div>
          ) : pendingDoctors.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl p-20 text-center animate-in fade-in zoom-in duration-500">
              <CheckCircle className="mx-auto text-emerald-500 w-12 h-12 mb-4" />
              <p className="font-bold text-slate-900 text-lg">No Pending Doctors</p>
              <p className="text-slate-500 text-sm mt-1">All doctor applications have been verified.</p>
            </div>
          ) : (
            <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-6 duration-700">
              {pendingDoctors.map(doctor => (
                <div
                  key={doctor._id}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between shadow-sm hover:shadow-md transition-shadow gap-4 hover:border-slate-300"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-cyan-50 text-cyan-600 rounded-xl flex items-center justify-center shrink-0">
                      <Stethoscope className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">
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
                    className="px-6 py-2 bg-indigo-600 text-white font-bold text-sm rounded-xl hover:bg-indigo-700 shadow-lg shadow-indigo-100 hover:-translate-y-0.5 transition-all flex items-center gap-2 whitespace-nowrap"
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
  );
};

export default AdminDoctorVerification;