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

    const fieldLabel = "text-xs font-bold text-slate-400 uppercase tracking-widest mb-1";

    // Shared background layers used across the app
    const BgLayers = () => (
        <>
            <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        </>
    );

    // ====================================================
    // DETAILED REVIEW VIEW
    // ====================================================
    if (selectedPartner) {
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
                                    onClick={() => setSelectedPartner(null)}
                                    className="flex items-center gap-2 font-bold mb-4 transition-colors"
                                    style={{ color: '#0047ab', fontFamily: "'DM Sans', sans-serif" }}
                                >
                                    <ArrowLeft className="w-5 h-5" /> Back to Dashboard
                                </button>
                                <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e] flex items-center gap-3">
                                    <Building2 className="w-8 h-8" style={{ color: '#0047ab' }} /> Partner Application <span className="italic" style={{ color: '#0047ab' }}>Review</span>
                                </h1>
                            </div>

                            <div className="space-y-6">

                                {/* Organization Info */}
                                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                    <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                                        <Building2 className="w-5 h-5" style={{ color: '#0047ab' }} /> Organization Details
                                    </h2>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <p className={fieldLabel}>Entity Name</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.clinicName}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Partner Type</p>
                                            <p className="text-lg font-bold" style={{ color: '#0047ab' }}>{selectedPartner.partnerType}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Registration/License No.</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.licenseNumber}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Year Established</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.establishmentYear || 'N/A'}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Official Email</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.officialEmail || 'N/A'}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Official Phone</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.officialPhone || 'N/A'}</p>
                                        </div>
                                    </div>
                                    {selectedPartner.description && (
                                        <div className="mt-6">
                                            <p className={fieldLabel}>Description</p>
                                            <p className="text-slate-700 p-4 rounded-xl" style={{ background: '#f4f8fd' }}>{selectedPartner.description}</p>
                                        </div>
                                    )}
                                </div>

                                {/* Contact Person Info */}
                                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                    <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                                        <UserCheck className="w-5 h-5" style={{ color: '#14a397' }} /> Primary Contact Person
                                    </h2>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <p className={fieldLabel}>Full Name</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.user?.firstName} {selectedPartner.user?.lastName}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Designation/Role</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.contactRole || 'Owner/Manager'}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Personal Login Email</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.user?.email}</p>
                                        </div>
                                        <div>
                                            <p className={fieldLabel}>Personal Phone</p>
                                            <p className="text-lg font-bold text-[#07112e]">{selectedPartner.user?.phone}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Location */}
                                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                    <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                                        <MapPin className="w-5 h-5" style={{ color: '#9a6c14' }} /> Location Details
                                    </h2>
                                    <p className="text-lg font-bold text-[#07112e]">{selectedPartner.address?.street}</p>
                                    <p className="text-slate-600">
                                        {selectedPartner.address?.city}, {selectedPartner.address?.state} {selectedPartner.address?.zipCode}
                                    </p>
                                    {selectedPartner.address?.landmark && <p className="text-slate-500 text-sm mt-2">Landmark: {selectedPartner.address.landmark}</p>}
                                </div>

                                {/* Documents */}
                                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                    <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                                        <FileText className="w-5 h-5" style={{ color: '#0047ab' }} /> Submitted Documents
                                    </h2>
                                    <div className="grid grid-cols-1 gap-4">
                                        {selectedPartner.registrationDocuments?.governmentIdProof?.url && (
                                            <div className="border rounded-xl p-4 flex justify-between items-center" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                                                <p className="font-bold text-[#07112e]">Government ID Proof</p>
                                                <a
                                                    href={selectedPartner.registrationDocuments.governmentIdProof.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-colors"
                                                    style={{ background: '#e8f2ff', color: '#0047ab' }}
                                                >
                                                    <Download className="w-4 h-4" /> View
                                                </a>
                                            </div>
                                        )}
                                        {selectedPartner.registrationDocuments?.medicalRegistrationCert?.url && (
                                            <div className="border rounded-xl p-4 flex justify-between items-center" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                                                <p className="font-bold text-[#07112e]">Organization Registration Certificate</p>
                                                <a
                                                    href={selectedPartner.registrationDocuments.medicalRegistrationCert.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-colors"
                                                    style={{ background: '#e8f2ff', color: '#0047ab' }}
                                                >
                                                    <Download className="w-4 h-4" /> View
                                                </a>
                                            </div>
                                        )}
                                        {selectedPartner.registrationDocuments?.drugLicenseNumber && (
                                            <div className="border rounded-xl p-4" style={{ borderColor: '#e9eefb', background: '#f8fafd' }}>
                                                <p className={fieldLabel}>Drug License Number</p>
                                                <p className="font-bold text-[#07112e]">{selectedPartner.registrationDocuments.drugLicenseNumber}</p>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Action Buttons */}
                                <div className="bg-white/86 backdrop-blur border rounded-2xl p-8" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                    <h2 className="text-xl font-bold text-[#07112e] mb-6">Verification Decision</h2>
                                    <div className="flex flex-col md:flex-row gap-4">
                                        <button
                                            onClick={handleApprove}
                                            disabled={submitting}
                                            className="flex-1 py-4 text-white font-bold rounded-xl shadow-sm transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                                            style={{ background: '#14a397' }}
                                            onMouseEnter={(e) => !submitting && (e.currentTarget.style.background = '#0f8f84')}
                                            onMouseLeave={(e) => (e.currentTarget.style.background = '#14a397')}
                                        >
                                            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <><UserCheck className="w-5 h-5" /> Approve Partner</>}
                                        </button>
                                        <button
                                            onClick={handleReject}
                                            disabled={submitting}
                                            className="flex-1 py-4 text-white font-bold rounded-xl shadow-sm transition-colors disabled:opacity-70 flex items-center justify-center gap-2"
                                            style={{ background: '#e11d48' }}
                                            onMouseEnter={(e) => !submitting && (e.currentTarget.style.background = '#be123c')}
                                            onMouseLeave={(e) => (e.currentTarget.style.background = '#e11d48')}
                                        >
                                            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <><UserX className="w-5 h-5" /> Reject Application</>}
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

    // ====================================================
    // MAIN DASHBOARD VIEW
    // ====================================================
    return (
        <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
            <Sidebar />
            <div className="relative flex-1 overflow-hidden">
                <BgLayers />
                <div className="relative p-8 overflow-y-auto">
                    <div className="max-w-6xl mx-auto">

                        <div className="mb-8">
                            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e] flex items-center gap-3">
                                <ShieldCheck className="w-8 h-8" style={{ color: '#0047ab' }} /> Admin <span className="text-3xl font-bold text-[#07112e] flex items-center gap-3">Command Center</span>
                            </h1>
                            <p className="mt-2 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                                Overseeing platform integrity and partner verifications.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                            {/* Quick Stats */}
                            <div className="bg-white/86 backdrop-blur p-6 rounded-2xl border" style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}>
                                <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-1">Pending Partners</p>
                                <p className="text-5xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif", color: '#9a6c14' }}>
                                    {pendingPartners.length}
                                </p>
                            </div>

                            {/* Doctor Portal Link */}
                            <div
                                className="rounded-2xl p-6 group relative overflow-hidden flex items-center justify-between"
                                style={{ background: 'linear-gradient(135deg, #10265f 0%, #07112e 100%)', boxShadow: '0 18px 48px rgba(16,38,95,0.18)' }}
                            >
                                <div className="absolute w-40 h-40 rounded-full -right-12 -bottom-12" style={{ background: 'rgba(0,71,171,0.25)', filter: 'blur(30px)' }} />
                                <div className="relative z-10">
                                    <h3 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                                        <Stethoscope className="w-5 h-5" style={{ color: '#9be3dc' }} /> Doctor Verifications
                                    </h3>
                                    <p className="text-sm mb-4" style={{ color: 'rgba(255,255,255,0.6)' }}>Review medical licenses and approve access.</p>
                                    <Link
                                        to="/admin/doctors"
                                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-colors"
                                        style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}
                                    >
                                        Go to Portal <ArrowRight className="w-4 h-4" />
                                    </Link>
                                </div>
                            </div>
                        </div>

                        <h2 className="text-xl font-bold text-[#07112e] mb-6 flex items-center gap-2">
                            <Clock className="w-5 h-5" style={{ color: '#9a6c14' }} /> Pending Partner Approvals
                        </h2>

                        {loading ? (
                            <div className="flex justify-center py-20"><Loader2 className="animate-spin w-10 h-10" style={{ color: '#0047ab' }} /></div>
                        ) : pendingPartners.length === 0 ? (
                            <div className="bg-white/86 backdrop-blur border-2 border-dashed rounded-2xl p-20 text-center" style={{ borderColor: '#cfe0f3' }}>
                                <CheckCircle className="mx-auto w-12 h-12 mb-4" style={{ color: '#14a397' }} />
                                <p className="font-bold text-[#07112e] text-lg">All caught up!</p>
                                <p className="text-slate-500 text-sm mt-1">There are no pending partner requests at this time.</p>
                            </div>
                        ) : (
                            <div className="grid gap-4">
                                {pendingPartners.map(partner => (
                                    <div
                                        key={partner._id}
                                        className="bg-white/86 backdrop-blur border rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)] gap-4"
                                        style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                                    >
                                        <div className="flex items-center gap-4">
                                            <div
                                                className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                                                style={{ background: '#e8f2ff', color: '#0047ab' }}
                                            >
                                                <Building2 className="w-6 h-6" />
                                            </div>
                                            <div>
                                                <p className="font-bold text-[#07112e]">
                                                    {partner.clinicName}{' '}
                                                    <span
                                                        className="text-xs ml-2 px-2 py-1 rounded-full"
                                                        style={{ color: '#0047ab', background: '#e8f2ff' }}
                                                    >
                                                        {partner.partnerType}
                                                    </span>
                                                </p>
                                                <p className="text-sm text-slate-500">Contact: {partner.user?.firstName} {partner.user?.lastName} • {partner.user?.phone}</p>
                                            </div>
                                        </div>

                                        <button
                                            onClick={() => setSelectedPartner(partner)}
                                            className="px-6 py-2 text-white font-bold text-sm rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                                            style={{ background: '#0047ab' }}
                                            onMouseEnter={(e) => (e.currentTarget.style.background = '#003a8c')}
                                            onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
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
        </div>
    );
};

export default AdminHome;