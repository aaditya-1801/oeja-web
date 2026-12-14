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
  }, []);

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
    <div className="flex flex-col lg:flex-row bg-[#f4f8fd]" style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}>
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        <div className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-9">
          
          {/* Header Section */}
          <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="overflow-hidden rounded-2xl border border-[#d5e2f0] bg-white p-6 shadow-[0_14px_40px_rgba(7,17,46,0.06)] md:p-8">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#c5daf4] bg-[#edf4ff] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#0047ab]">
                <span className="h-2 w-2 rounded-full bg-[#0d9488]" />
                Doctor Care Command
              </div>
              <div className="max-w-3xl">
                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight text-[#07112e]">
                  Welcome back, Dr. {user?.firstName || 'Doctor'}
                </h1>
                <p className="mt-3 max-w-2xl text-sm sm:text-base leading-relaxed text-[#475b75]">
                  Your daily clinical overview is ready, with AskDoc availability, patient flow, OejaScan reading worklist, and appointment requests in one calm workspace.
                </p>
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className={`inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold uppercase tracking-[0.12em] ${isOnline ? 'border border-[#9bdad2] bg-[#f0fdfa] text-[#0f766e]' : 'border border-[#d5dfed] bg-[#f4f7fb] text-[#475b75]'}`}>
                  <span className={`h-2.5 w-2.5 rounded-full ${isOnline ? 'bg-[#0d9488]' : 'bg-[#91a1b5]'}`} />
                  {isOnline ? 'Online for AskDoc' : 'Offline for AskDoc'}
                </div>
                <button
                  type="button"
                  onClick={handleToggleOnlineStatus}
                  disabled={statusLoading}
                  className={`inline-flex h-10 w-fit items-center justify-center gap-2 rounded-lg px-5 text-xs font-bold uppercase tracking-[0.08em] shadow-sm disabled:cursor-not-allowed disabled:opacity-70 ${isOnline ? 'bg-[#07112e] text-white hover:bg-[#10265f]' : 'bg-[#0047ab] text-white hover:bg-[#003a8c]'}`}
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
                <p className="mt-3 text-sm font-medium text-[#475b75]">{statusMessage}</p>
              ) : null}
            </section>

            <aside
              className="rounded-2xl p-6 sm:p-7 text-white shadow-[0_18px_48px_rgba(7,17,46,0.16)] flex flex-col justify-between"
              style={{ background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)' }}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#5eead4]">Today</p>
                    <p className="mt-1 text-2xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif" }}>Care Snapshot</p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#5eead4]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3 text-center">
                    <p className="text-2xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{stats.today}</p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9cb4d4]">Visits</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3 text-center">
                    <p className="text-2xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{stats.pending}</p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9cb4d4]">Requests</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.06] p-3 text-center">
                    <p className="text-2xl font-bold" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{stats.patients}</p>
                    <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#9cb4d4]">Patients</p>
                  </div>
                </div>
              </div>
              <div className="mt-6 flex items-start gap-2.5 border-t border-white/10 pt-4 text-xs leading-relaxed text-[#b7cae3]">
                <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#5eead4]" />
                <p>Keep your AskDoc status current so patients seeking immediate consultation can connect without delay.</p>
              </div>
            </aside>
          </div>

          {/* Dynamic Content */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-[#0047ab]" />
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {statCards.map((card) => {
                const Icon = card.icon;

                return (
                  <div
                    key={card.key}
                    className="group relative overflow-hidden rounded-2xl border border-[#d5e2f0] bg-white p-6 shadow-[0_10px_28px_rgba(7,17,46,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_18px_42px_rgba(7,17,46,0.09)] flex flex-col justify-between"
                  >
                    <div className={`absolute inset-x-0 top-0 h-1 ${card.barClass}`} />
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#647892]" style={{ fontFamily: "'DM Sans', sans-serif" }}>{card.label}</h3>
                          <p className={`mt-3 text-4xl sm:text-5xl font-bold leading-none ${card.valueClass}`} style={{ fontFamily: "'Cormorant Garamond', serif" }}>{stats[card.key]}</p>
                        </div>
                        <div className={`flex h-11 w-11 items-center justify-center rounded-xl shrink-0 ${card.badgeClass}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                      </div>
                      <p className="mt-4 text-xs leading-relaxed text-[#5b708b]">{card.description}</p>
                    </div>
                    <Link
                      to={card.to}
                      className="mt-5 pt-4 border-t border-[#f0f4fa] inline-flex items-center justify-between text-xs font-bold uppercase tracking-[0.08em] text-[#0047ab] hover:text-[#0d9488]"
                    >
                      <span>{card.action}</span>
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
