import { useLiveRevision } from '../../services/useLiveRevision';
import { useSelector } from 'react-redux';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import { Activity, ArrowRight, Building2, ClipboardList, Plus, Settings2, ShieldCheck, Users } from 'lucide-react';
import api from '../../services/api';

const partnerStats = [
  {
    key: 'activeStaff',
    label: 'Active Staff',
    description: 'Team members currently available for service operations',
    icon: Users,
    valueClass: 'text-[#0047ab]',
    badgeClass: 'bg-[#e8f2ff] text-[#0047ab]',
    barClass: 'bg-[#0047ab]',
  },
  {
    key: 'serviceRequests',
    label: 'Service Requests',
    description: 'Open requests flowing through your facility queue',
    icon: Activity,
    valueClass: 'text-[#10265f]',
    badgeClass: 'bg-[#e9eefb] text-[#10265f]',
    barClass: 'bg-[#10265f]',
  },
  {
    key: 'verificationStatus',
    label: 'Verification',
    description: 'Admin review state for your facility credentials',
    icon: Building2,
    valueClass: 'text-[#14a397]',
    badgeClass: 'bg-[#ddf7f4] text-[#0f8f84]',
    barClass: 'bg-[#14a397]',
    isStatus: true,
  },
];

const PartnerHome = () => {
  // Use the Redux state to display actual user info
  const { user } = useSelector((state) => state.auth);
  const navigate = useNavigate();

  const [stats, setStats] = useState({ activeStaff: 0, serviceRequests: 0, verificationStatus: 'Pending' });
  const [statsLoading, setStatsLoading] = useState(true);

  const liveRevision = useLiveRevision('partner account');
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
  }, [liveRevision]);

  const getStatusClass = (status) => {
    if (status === 'Fully Operational') return 'border-[#9bdad2] bg-[#ddf7f4] text-[#0f8f84]';
    if (status === 'Pending') return 'border-[#f6cf7c] bg-[#fff7df] text-[#9b6800]';
    return 'border-[#f5b8c6] bg-[#fff1f4] text-[#be123c]';
  };

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-10">
          
          {/* Header */}
          <div className="grid gap-6 lg:grid-cols-[1fr_360px] animate-in fade-in slide-in-from-top-4 duration-500">
            <section className="overflow-hidden border border-[#cfe0f3] bg-white/78 p-6 shadow-[0_24px_70px_rgba(0,71,171,0.10)] backdrop-blur md:p-8" style={{ borderRadius: 8 }}>
              <div className="mb-7 inline-flex items-center gap-2 border border-[#a9c8ef] bg-[#e8f2ff]/80 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-[#0047ab]" style={{ borderRadius: 999 }}>
                <span className="h-2 w-2 rounded-full bg-[#14a397]" />
                Facility Operations
              </div>
              <div className="max-w-3xl">
                <h1 className="font-serif text-4xl font-bold leading-tight tracking-normal text-[#07112e] sm:text-5xl">
                  Partner Management
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-[#49617f] sm:text-lg">
                  Managing healthcare services for <strong className="font-bold text-[#07112e]">{user?.firstName || 'your facility'}</strong>, with operational status, service requests, and profile controls in one place.
                </p>
              </div>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => navigate('/partner/dashboard/manage')}
                  className="inline-flex h-11 w-fit items-center justify-center gap-2 bg-[#0047ab] px-5 text-sm font-bold text-white shadow-lg shadow-[#0047ab]/22 hover:bg-[#003b8f]"
                  style={{ borderRadius: 4 }}
                >
                  <Settings2 className="h-4 w-4" />
                  Update Facility Info
                </button>
                <span className={`inline-flex w-fit items-center gap-2 border px-3.5 py-2 text-xs font-bold uppercase tracking-[0.16em] ${getStatusClass(stats.verificationStatus)}`} style={{ borderRadius: 999 }}>
                  <span className="h-2.5 w-2.5 rounded-full bg-current" />
                  {statsLoading ? 'Checking Status' : stats.verificationStatus}
                </span>
              </div>
            </section>

            <aside className="border border-[#cfe0f3] bg-[#10265f] p-6 text-white shadow-[0_24px_70px_rgba(16,38,95,0.18)]" style={{ borderRadius: 8 }}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/60">Partner</p>
                  <p className="mt-2 text-2xl font-bold">Service Snapshot</p>
                </div>
                <div className="flex h-12 w-12 items-center justify-center bg-white/10 text-[#9be3dc]" style={{ borderRadius: 8 }}>
                  <ShieldCheck className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-8 grid grid-cols-2 gap-3">
                <div className="border border-white/10 bg-white/[0.08] p-3" style={{ borderRadius: 6 }}>
                  <p className="text-2xl font-black">{statsLoading ? '...' : stats.activeStaff}</p>
                  <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.14em] text-white/55">Staff</p>
                </div>
                <div className="border border-white/10 bg-white/[0.08] p-3" style={{ borderRadius: 6 }}>
                  <p className="text-2xl font-black">{statsLoading ? '...' : stats.serviceRequests}</p>
                  <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.14em] text-white/55">Requests</p>
                </div>
              </div>
              <div className="mt-7 flex items-start gap-3 border-t border-white/10 pt-5 text-sm leading-6 text-white/70">
                <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-[#9be3dc]" />
                <p>Keep beds, ambulance availability, pharmacy options, and contact details current for patients and care teams.</p>
              </div>
            </aside>
          </div>

          {/* Partner Stats */}
          <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {partnerStats.map((card) => {
              const Icon = card.icon;
              const value = card.isStatus ? stats.verificationStatus : stats[card.key];

              return (
                <div
                  key={card.key}
                  className="group relative overflow-hidden border border-[#cfe0f3] bg-white/86 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur transition hover:-translate-y-1 hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                  style={{ borderRadius: 8 }}
                >
                  <div className={`absolute inset-x-0 top-0 h-1 ${card.barClass}`} />
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-[0.18em] text-[#60748f]">{card.label}</h3>
                      {card.isStatus ? (
                        <span className={`mt-4 inline-flex items-center border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] ${getStatusClass(value)}`} style={{ borderRadius: 999 }}>
                          {statsLoading ? '...' : value}
                        </span>
                      ) : (
                        <p className={`mt-4 text-5xl font-black leading-none ${card.valueClass}`}>{statsLoading ? '...' : value}</p>
                      )}
                    </div>
                    <div className={`flex h-12 w-12 items-center justify-center ${card.badgeClass}`} style={{ borderRadius: 8 }}>
                      <Icon className="h-6 w-6" />
                    </div>
                  </div>
                  <p className="mt-5 min-h-12 text-sm leading-6 text-[#49617f]">{card.description}</p>
                </div>
              );
            })}
          </div>

          {/* Action Hub */}
          <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-[1.05fr_0.95fr] animate-in fade-in slide-in-from-bottom-6 duration-700">
            <div className="border border-[#cfe0f3] bg-white/86 p-7 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur" style={{ borderRadius: 8 }}>
              <h3 className="mb-4 flex items-center gap-2 text-xl font-bold text-[#07112e]">
                <Plus className="h-5 w-5 text-[#0047ab]" /> Manage Services
              </h3>
              <p className="mb-6 text-sm leading-6 text-[#49617f]">
                Update your facility details, available beds, or ambulance availability to keep your listing current.
              </p>
              <button
                type="button"
                onClick={() => navigate('/partner/dashboard/manage')}
                className="inline-flex h-12 w-full items-center justify-center gap-2 bg-[#0047ab] px-5 text-sm font-bold text-white shadow-lg shadow-[#0047ab]/20 hover:-translate-y-0.5 hover:bg-[#003b8f]"
                style={{ borderRadius: 4 }}
              >
                Update Facility Info
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            
            <div className="relative overflow-hidden bg-[#10265f] p-7 text-white shadow-[0_24px_70px_rgba(16,38,95,0.18)]" style={{ borderRadius: 8 }}>
              <Building2 className="absolute -bottom-8 -right-8 h-40 w-40 text-white/5 transition-transform duration-700 group-hover:scale-110" />
              <h3 className="mb-2 text-xl font-bold">Verified Status</h3>
              <p className="mb-6 max-w-md text-sm leading-6 text-white/65">
                Your license status is visible to the Oeja Swasthsetu admin team and helps patients trust your facility profile.
              </p>
              <div className={`inline-flex items-center gap-2 border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] ${getStatusClass(stats.verificationStatus)}`} style={{ borderRadius: 999 }}>
                <Activity className="h-3 w-3 animate-pulse" />
                {statsLoading ? 'Checking' : stats.verificationStatus}
              </div>
            </div>
          </div>
          
        </div>
      </div>
    </div>
  );
};

export default PartnerHome;
