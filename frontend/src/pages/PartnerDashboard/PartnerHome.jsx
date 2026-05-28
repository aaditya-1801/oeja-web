import { useSelector } from 'react-redux';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import { Building2, Users, Activity, Plus } from 'lucide-react';
import api from '../../services/api';

const PartnerHome = () => {
  // Use the Redux state to display actual user info
  const { user } = useSelector((state) => state.auth);
  const navigate = useNavigate();

  const [stats, setStats] = useState({ activeStaff: 0, serviceRequests: 0, verificationStatus: 'Pending' });
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      setStatsLoading(true);
      try {
        const res = await api.get('/partner/stats');
        setStats(res.data);
      } catch (err) {
        console.error('Could not load partner stats:', err.response?.data?.message || err.message);
      } finally {
        setStatsLoading(false);
      }
    };

    fetchStats();
  }, []);

  const getStatusClass = (status) => {
    if (status === 'Fully Operational') return 'bg-emerald-100 text-emerald-700 border-emerald-200';
    if (status === 'Pending') return 'bg-amber-100 text-amber-700 border-amber-200';
    return 'bg-rose-100 text-rose-700 border-rose-200';
  };

  return (
    <div className="flex bg-slate-50" style={{ minHeight: 'calc(100vh - 4rem)' }}>
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          {/* Header */}
          <div className="mb-8 animate-in fade-in slide-in-from-top-4 duration-500">
            <h1 className="text-3xl font-bold text-slate-900 font-serif">Partner Management</h1>
            <p className="text-slate-600 mt-2">
              Managing healthcare services for <strong>{user?.firstName || 'your facility'}</strong>
            </p>
          </div>

          {/* Partner Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Active Staff</p>
                <p className="text-2xl font-black text-slate-900">{statsLoading ? '...' : stats.activeStaff}</p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center">
                <Activity className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Service Requests</p>
                <p className="text-2xl font-black text-slate-900">{statsLoading ? '...' : stats.serviceRequests}</p>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4 hover:shadow-md transition-shadow">
              <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm text-slate-500 font-bold uppercase tracking-wider">Verification</p>
                <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusClass(stats.verificationStatus)}`}>
                  {statsLoading ? '...' : stats.verificationStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Action Hub */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 animate-in fade-in slide-in-from-bottom-6 duration-700">
            <div className="bg-white border border-slate-200 rounded-2xl p-8 hover:border-indigo-200 transition-colors">
              <h3 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
                <Plus className="text-indigo-600 w-5 h-5" /> Manage Services
              </h3>
              <p className="text-slate-600 mb-6 text-sm">
                Update your facility details, available beds, or ambulance availability to keep your listing current.
              </p>
              <button onClick={() => navigate('/partner/dashboard/manage')} className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 hover:-translate-y-0.5 transition-all shadow-lg shadow-indigo-100">
                Update Facility Info
              </button>
            </div>
            
            <div className="bg-slate-900 text-white rounded-2xl p-8 relative overflow-hidden group">
              <Building2 className="absolute -right-8 -bottom-8 w-40 h-40 text-white/5 group-hover:scale-110 transition-transform duration-700" />
              <h3 className="text-xl font-bold mb-2">Verified Status</h3>
              <p className="text-slate-400 text-sm mb-6">Your license has been verified by the Oeja Swasthsetu Admin team.</p>
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-500/20 border border-emerald-500/40 rounded-full text-emerald-400 text-xs font-bold uppercase tracking-widest">
                <Activity className="w-3 h-3 animate-pulse" /> Fully Operational
              </div>
            </div>
          </div>
          
        </div>
      </div>
    </div>
  );
};

export default PartnerHome;