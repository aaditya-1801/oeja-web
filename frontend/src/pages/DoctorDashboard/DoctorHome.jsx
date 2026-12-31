import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Activity, ArrowRight, Calendar, Clock, Loader2, MessageCircle, ShieldCheck, Users, Sparkles } from 'lucide-react';

const statCards = [
  {
    key: 'today',
    label: 'Appointments Today',
    description: 'Confirmed sessions queued for your day',
    action: 'View Schedule',
    to: '/doctor/schedule',
    icon: Calendar,
    valueClass: 'text-[#0047ab]',
    badgeClass: 'bg-[#e8f2ff] text-[#0047ab]',
    barClass: 'bg-[#0047ab]',
  },
  {
    key: 'radiology',
    label: 'Scan Doctor Worklist',
    description: 'Specialist imaging review & digital sign-off (BR-03)',
    action: 'Open Scan Doctor Cockpit',
    to: '/radiology',
    icon: Sparkles,
    valueClass: 'text-[#0d9488]',
    badgeClass: 'bg-[#ddf7f4] text-[#0f8f84]',
    barClass: 'bg-[#0d9488]',
  },
  {
    key: 'pending',
    label: 'Pending Requests',
    description: 'Consultation requests awaiting review',
    action: 'Review Requests',
    to: '/doctor/schedule',
    icon: Clock,
    valueClass: 'text-[#10265f]',
    badgeClass: 'bg-[#e9eefb] text-[#10265f]',
    barClass: 'bg-[#10265f]',
  },
  {
    key: 'patients',
    label: 'Total Patients',
    description: 'People currently connected to your care',
    action: 'View Patient List',
    to: '/doctor/patients',
    icon: Users,
    valueClass: 'text-[#14a397]',
    badgeClass: 'bg-[#ddf7f4] text-[#0f8f84]',
    barClass: 'bg-[#14a397]',
  },
];

const DoctorHome = () => {
  const { user } = useSelector((state) => state.auth);
  
  // State for our dynamic numbers
  const [stats, setStats] = useState({
    today: 0,
    pending: 0,
    patients: 0
  });
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const liveRevision = useLiveRevision('appointments askdoc doctors records scan', { periodicRefresh: false });
  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch both appointments and unique patients simultaneously
        const [appointmentsRes, patientsRes, profileRes, worklistRes] = await Promise.all([
          api.get('/appointments/doctor-schedule'),
          api.get('/doctors/my-patients'),
          api.get('/doctors/profile'),
          api.get('/radiology/worklist').catch(() => ({ data: { worklist: [] } })),
        ]);

        const appointments = appointmentsRes.data || [];
        const patients = patientsRes.data || [];

        // 1. Calculate "Appointments Today" (Ignoring cancelled ones)
        const todayString = new Date().toDateString();
        const todayAppointments = appointments.filter(apt => 
          new Date(apt.date).toDateString() === todayString && 
          apt.status !== 'Cancelled'
        );

        // 2. Calculate "Pending Requests" (Needs to be Accepted/Rejected)
        const pendingRequests = appointments.filter(apt => apt.status === 'Scheduled');

        // 3. Update state with the final tallies
        setStats({
          today: todayAppointments.length,
          radiology: worklistRes?.data?.worklist?.length || 0,
          pending: pendingRequests.length,
          patients: patients.length
        });
        setIsOnline(Boolean(profileRes?.data?.isOnline));

      } catch (error) {
        console.error("Failed to fetch dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, [liveRevision]);

  const handleToggleOnlineStatus = async () => {
    setStatusMessage('');
    setStatusLoading(true);

    try {
      const nextStatus = !isOnline;
      const response = await api.put('/doctors/online-status', { isOnline: nextStatus });
      setIsOnline(Boolean(response?.data?.isOnline));
      setStatusMessage(response?.data?.message || `You are now ${nextStatus ? 'online' : 'offline'}.`);
    } catch (error) {
      console.error('Failed to toggle online status:', error);
      setStatusMessage(error?.response?.data?.message || 'Unable to update status right now.');
    } finally {
      setStatusLoading(false);
    }
  };

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-10">
          
          {/* Header Section */}
          <div className="grid gap-6 lg:grid-cols-[1fr_360px] animate-in fade-in slide-in-from-top-4 duration-500">
            <section className="overflow-hidden border border-[#cfe0f3] bg-white/78 p-6 shadow-[0_24px_70px_rgba(0,71,171,0.10)] backdrop-blur md:p-8" style={{ borderRadius: 8 }}>
              <div className="mb-7 inline-flex items-center gap-2 border border-[#a9c8ef] bg-[#e8f2ff]/80 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-[#0047ab]" style={{ borderRadius: 999 }}>
                <span className="h-2 w-2 rounded-full bg-[#14a397]" />
                Doctor Care Command
              </div>
              <div className="max-w-3xl">
                <h1 className="font-serif text-4xl font-bold leading-tight tracking-normal text-[#07112e] sm:text-5xl">
                  Welcome back, Dr. {user?.firstName || 'Doctor'}
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-[#49617f] sm:text-lg">
                  Your daily clinical overview is ready, with AskDoc availability, patient flow, and appointment requests in one calm workspace.
                </p>
              </div>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className={`inline-flex w-fit items-center gap-2 px-3.5 py-2 text-xs font-bold uppercase tracking-[0.16em] ${isOnline ? 'border border-[#9bdad2] bg-[#ddf7f4] text-[#0f8f84]' : 'border border-[#d5dfed] bg-[#eef3f8] text-[#49617f]'}`} style={{ borderRadius: 999 }}>
                  <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? 'bg-[#14a397]' : 'bg-[#91a1b5]'}`} />
                  {isOnline ? 'Online for AskDoc' : 'Offline for AskDoc'}
                </div>
                <button
                  type="button"
                  onClick={handleToggleOnlineStatus}
                  disabled={statusLoading}
                  className={`inline-flex h-11 w-fit items-center justify-center gap-2 px-5 text-sm font-bold shadow-lg disabled:cursor-not-allowed disabled:opacity-70 ${isOnline ? 'bg-[#10265f] text-white shadow-[#10265f]/20 hover:bg-[#07112e]' : 'bg-[#0047ab] text-white shadow-[#0047ab]/22 hover:bg-[#003b8f]'}`}
                  style={{ borderRadius: 4 }}
                >
                  {statusLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Updating
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-4 w-4" />
                      {isOnline ? 'Go Offline' : 'Go Online'}
                    </>
                  )}
                </button>
              </div>
              {statusMessage ? (
                <p className="mt-3 text-sm font-medium text-[#49617f]">{statusMessage}</p>
              ) : null}
            </section>

            <aside className="border border-[#cfe0f3] bg-[#10265f] p-6 text-white shadow-[0_24px_70px_rgba(16,38,95,0.18)]" style={{ borderRadius: 8 }}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/60">Today</p>
                  <p className="mt-2 text-2xl font-bold">Care Snapshot</p>
                </div>
                <div className="flex h-12 w-12 items-center justify-center bg-white/10 text-[#9be3dc]" style={{ borderRadius: 8 }}>
                  <ShieldCheck className="h-6 w-6" />
                </div>
              </div>
              <div className="mt-8 grid grid-cols-3 gap-3">
                <div className="border border-white/10 bg-white/[0.08] p-3" style={{ borderRadius: 6 }}>
                  <p className="text-2xl font-black">{stats.today}</p>
                  <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.14em] text-white/55">Visits</p>
                </div>
                <div className="border border-white/10 bg-white/[0.08] p-3" style={{ borderRadius: 6 }}>
                  <p className="text-2xl font-black">{stats.pending}</p>
                  <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.14em] text-white/55">Requests</p>
                </div>
                <div className="border border-white/10 bg-white/[0.08] p-3" style={{ borderRadius: 6 }}>
                  <p className="text-2xl font-black">{stats.patients}</p>
                  <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.14em] text-white/55">Patients</p>
                </div>
              </div>
              <div className="mt-7 flex items-start gap-3 border-t border-white/10 pt-5 text-sm leading-6 text-white/70">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#9be3dc]" />
                <p>Keep your AskDoc status current so urgent patients can find available care without delay.</p>
              </div>
            </aside>
          </div>

          {/* Dynamic Content */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-10 w-10 animate-spin text-[#0047ab]" />
            </div>
          ) : (
            <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {statCards.map((card) => {
                const Icon = card.icon;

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
                        <p className={`mt-4 text-5xl font-black leading-none ${card.valueClass}`}>{stats[card.key]}</p>
                      </div>
                      <div className={`flex h-12 w-12 items-center justify-center ${card.badgeClass}`} style={{ borderRadius: 8 }}>
                        <Icon className="h-6 w-6" />
                      </div>
                    </div>
                    <p className="mt-5 min-h-12 text-sm leading-6 text-[#49617f]">{card.description}</p>
                    <Link
                      to={card.to}
                      className="mt-6 inline-flex items-center gap-2 text-sm font-black text-[#0047ab] hover:text-[#14a397]"
                    >
                      {card.action}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DoctorHome;
