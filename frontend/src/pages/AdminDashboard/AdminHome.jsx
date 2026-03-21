import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { ShieldCheck, Clock, CheckCircle, Loader2, Building2 } from 'lucide-react';

const AdminHome = () => {
  const [pendingPartners, setPendingPartners] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPending();
  }, []);

  const fetchPending = async () => {
    try {
      const res = await api.get('/admin/pending-approvals');
      setPendingPartners(res.data);
    } catch (err) {
      // Using the 'err' variable here fixes the warning and helps debugging
      console.error("Failed to fetch pending partners:", err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id) => {
    try {
      await api.put(`/admin/approve-partner/${id}`);
      // Refresh the list after approval
      setPendingPartners(prev => prev.filter(p => p._id !== id));
    } catch (err) {
      // Using the 'err' variable here as well
      alert(`Approval failed: ${err.response?.data?.message || err.message}`);
    }
  };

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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
              <p className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-1">Pending Requests</p>
              <p className="text-4xl font-black text-amber-500">{pendingPartners.length}</p>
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
                <div key={partner._id} className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between shadow-sm hover:shadow-md transition-shadow gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{partner.firstName} {partner.lastName}</p>
                      <p className="text-sm text-slate-500">{partner.email} • {partner.phone}</p>
                    </div>
                  </div>
                  
                  <div className="flex gap-3 w-full md:w-auto">
                    <button className="flex-1 md:flex-none px-4 py-2 text-rose-600 font-bold text-sm hover:bg-rose-50 rounded-xl transition-colors">
                      Reject
                    </button>
                    <button 
                      onClick={() => handleApprove(partner._id)}
                      className="flex-1 md:flex-none px-6 py-2 bg-emerald-600 text-white font-bold text-sm rounded-xl hover:bg-emerald-700 shadow-lg shadow-emerald-100 hover:-translate-y-0.5 transition-all"
                    >
                      Approve Partner
                    </button>
                  </div>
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