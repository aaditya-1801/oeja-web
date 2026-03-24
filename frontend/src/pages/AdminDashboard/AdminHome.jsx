import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { 
  ShieldCheck, Clock, CheckCircle, Loader2, Building2, 
  Stethoscope, Users, Activity, ArrowRight, Eye,
  UserCheck, UserX, FileText, Download, ArrowLeft, MapPin
} from 'lucide-react';

const AdminHome = () => {
  const [pendingPartners, setPendingPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // NEW: State for detailed partner review
  const [selectedPartner, setSelectedPartner] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchPending();
  }, []);

  const fetchPending = async () => {
    try {
      const res = await api.get('/admin/pending-approvals');
      setPendingPartners(res.data);
    } catch (err) {
      console.error("Failed to fetch pending partners:", err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedPartner) return;
    setSubmitting(true);
    try {
      await api.put(`/admin/approve-partner/${selectedPartner._id}`);
      setPendingPartners(prev => prev.filter(p => p._id !== selectedPartner._id));
      setSelectedPartner(null);
    } catch (err) {
      alert(`Approval failed: ${err.response?.data?.message || err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selectedPartner) return;
    if (!window.confirm("Are you sure you want to reject this partner application?")) return;
    
    setSubmitting(true);
    try {
      await api.put(`/admin/reject-partner/${selectedPartner._id}`);
      setPendingPartners(prev => prev.filter(p => p._id !== selectedPartner._id));
      setSelectedPartner(null);
    } catch (err) {
      alert(`Rejection failed: ${err.response?.data?.message || err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ====================================================
  // DETAILED REVIEW VIEW
  // ====================================================
  if (selectedPartner) {
    return (
      <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
        <Sidebar />
        <div className="flex-1 p-8 overflow-y-auto">
          <div className="max-w-4xl mx-auto">
            
            {/* Header */}
            <div className="mb-8 animate-in fade-in slide-in-from-top-4 duration-500">
              <button
                onClick={() => setSelectedPartner(null)}
                className="flex items-center gap-2 text-indigo-600 hover:text-indigo-700 font-bold mb-4 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" /> Back to Dashboard
              </button>
              <h1 className="text-3xl font-bold text-slate-900 font-serif flex items-center gap-3">
                <Building2 className="text-indigo-600 w-8 h-8" /> Partner Application Review
              </h1>
            </div>

            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              
              {/* Organization Info */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-600" /> Organization Details
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Entity Name</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.clinicName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Partner Type</p>
                    <p className="text-lg font-bold text-indigo-600">{selectedPartner.partnerType}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Registration/License No.</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.licenseNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Year Established</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.establishmentYear || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Official Email</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.officialEmail || 'N/A'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Official Phone</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.officialPhone || 'N/A'}</p>
                  </div>
                </div>
                {selectedPartner.description && (
                  <div className="mt-6">
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Description</p>
                    <p className="text-slate-700 bg-slate-50 p-4 rounded-xl">{selectedPartner.description}</p>
                  </div>
                )}
              </div>

              {/* Contact Person Info */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-cyan-600" /> Primary Contact Person
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Full Name</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.user?.firstName} {selectedPartner.user?.lastName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Designation/Role</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.contactRole || 'Owner/Manager'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Personal Login Email</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.user?.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Personal Phone</p>
                    <p className="text-lg font-bold text-slate-900">{selectedPartner.user?.phone}</p>
                  </div>
                </div>
              </div>

              {/* Location */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-amber-500" /> Location Details
                </h2>
                <p className="text-lg font-bold text-slate-900">{selectedPartner.address?.street}</p>
                <p className="text-slate-600">
                  {selectedPartner.address?.city}, {selectedPartner.address?.state} {selectedPartner.address?.zipCode}
                </p>
                {selectedPartner.address?.landmark && <p className="text-slate-500 text-sm mt-2">Landmark: {selectedPartner.address.landmark}</p>}
              </div>

              {/* Documents */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-purple-600" /> Submitted Documents
                </h2>
                <div className="grid grid-cols-1 gap-4">
                  {selectedPartner.registrationDocuments?.governmentIdProof?.url && (
                    <div className="border border-slate-200 rounded-xl p-4 flex justify-between items-center bg-slate-50">
                      <p className="font-bold text-slate-900">Government ID Proof</p>
                      <a href={selectedPartner.registrationDocuments.governmentIdProof.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-100 text-indigo-700 rounded-lg font-bold text-sm hover:bg-indigo-200">
                        <Download className="w-4 h-4" /> View
                      </a>
                    </div>
                  )}
                  {selectedPartner.registrationDocuments?.medicalRegistrationCert?.url && (
                    <div className="border border-slate-200 rounded-xl p-4 flex justify-between items-center bg-slate-50">
                      <p className="font-bold text-slate-900">Organization Registration Certificate</p>
                      <a href={selectedPartner.registrationDocuments.medicalRegistrationCert.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-100 text-indigo-700 rounded-lg font-bold text-sm hover:bg-indigo-200">
                        <Download className="w-4 h-4" /> View
                      </a>
                    </div>
                  )}
                  {selectedPartner.registrationDocuments?.drugLicenseNumber && (
                    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-1">Drug License Number</p>
                      <p className="font-bold text-slate-900">{selectedPartner.registrationDocuments.drugLicenseNumber}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <h2 className="text-xl font-bold text-slate-900 mb-6">Verification Decision</h2>
                <div className="flex flex-col md:flex-row gap-4">
                  <button onClick={handleApprove} disabled={submitting} className="flex-1 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-70 flex items-center justify-center gap-2">
                    {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <><UserCheck className="w-5 h-5" /> Approve Partner</>}
                  </button>
                  <button onClick={handleReject} disabled={submitting} className="flex-1 py-4 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-70 flex items-center justify-center gap-2">
                    {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <><UserX className="w-5 h-5" /> Reject Application</>}
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    );
  }

  // ====================================================
  // MAIN DASHBOARD VIEW
  // ====================================================
  return (
    <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
      <Sidebar />
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          <div className="mb-8 animate-in fade-in slide-in-from-top-4 duration-500">
            <h1 className="text-3xl font-bold text-slate-900 font-serif flex items-center gap-3">
              <ShieldCheck className="text-indigo-600 w-8 h-8" /> Admin Command Center
            </h1>
            <p className="text-slate-600 mt-2">Overseeing platform integrity and partner verifications.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10 animate-in fade-in slide-in-from-bottom-4 duration-700">
            {/* Quick Stats */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-1">Pending Partners</p>
              <p className="text-4xl font-black text-amber-500">{pendingPartners.length}</p>
            </div>
            
            {/* Doctor Portal Link */}
            <div className="bg-slate-900 rounded-2xl p-6 shadow-sm group relative overflow-hidden flex items-center justify-between">
              <div className="relative z-10">
                <h3 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                  <Stethoscope className="w-5 h-5 text-cyan-400" /> Doctor Verifications
                </h3>
                <p className="text-slate-400 text-sm mb-4">Review medical licenses and approve access.</p>
                <Link to="/admin/doctors" className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 text-white rounded-lg font-bold hover:bg-white/20 transition-all text-sm">
                  Go to Portal <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              <Stethoscope className="absolute -right-4 -bottom-4 w-32 h-32 text-white/5 group-hover:scale-110 transition-transform duration-700" />
            </div>
          </div>

          <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2 animate-in fade-in">
            <Clock className="text-amber-500 w-5 h-5" /> Pending Partner Approvals
          </h2>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="animate-spin text-indigo-600 w-10 h-10" /></div>
          ) : pendingPartners.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl p-20 text-center animate-in fade-in zoom-in duration-500">
              <CheckCircle className="mx-auto text-emerald-500 w-12 h-12 mb-4" />
              <p className="font-bold text-slate-900 text-lg">All caught up!</p>
              <p className="text-slate-500 text-sm mt-1">There are no pending partner requests at this time.</p>
            </div>
          ) : (
            <div className="grid gap-4 animate-in fade-in slide-in-from-bottom-6 duration-700">
              {pendingPartners.map(partner => (
                <div key={partner._id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between shadow-sm hover:border-slate-300 transition-colors gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{partner.clinicName} <span className="text-xs text-indigo-500 ml-2 px-2 py-1 bg-indigo-50 rounded-full">{partner.partnerType}</span></p>
                      <p className="text-sm text-slate-500">Contact: {partner.user?.firstName} {partner.user?.lastName} • {partner.user?.phone}</p>
                    </div>
                  </div>
                  
                  <button 
                    onClick={() => setSelectedPartner(partner)}
                    className="px-6 py-2 bg-slate-900 text-white font-bold text-sm rounded-xl hover:bg-slate-800 shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4" /> Review Application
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

export default AdminHome;