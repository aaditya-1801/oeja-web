import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Calendar, Pill, FileText, Loader2, ArrowRight, MessageCircle, Brain } from 'lucide-react';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';

const buildSocketBaseUrl = () => {
  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return apiBase.replace(/\/api\/?$/, '');
};

const ACCENTS = {
  cobalt: { tint: 'rgba(0,71,171,0.07)', color: '#0047ab', border: 'rgba(0,71,171,0.18)' },
  teal: { tint: 'rgba(13,148,136,0.08)', color: '#0d9488', border: 'rgba(13,148,136,0.2)' },
  navy: { tint: 'rgba(15,30,60,0.06)', color: '#1a2e4a', border: 'rgba(15,30,60,0.15)' },
  gold: { tint: 'rgba(180,131,31,0.1)', color: '#9a6c14', border: 'rgba(180,131,31,0.22)' },
  emerald: { tint: 'rgba(5,150,105,0.08)', color: '#059669', border: 'rgba(5,150,105,0.2)' },
};

const PatientHome = () => {
  const { user } = useSelector((state) => state.auth);
  
  const [stats, setStats] = useState({
    upcoming: 0,
    prescriptions: 0, // Placeholder until Medical Records is built
    reports: 0        // Placeholder until Medical Records is built
  });
  const [loading, setLoading] = useState(true);
  const [liveEmergencyText, setLiveEmergencyText] = useState('');

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch patient's appointments
        const res = await api.get('/appointments/my-appointments');
        const appointments = res.data || [];

        // Calculate "Upcoming Appointments" (Date is today or future, status is Scheduled or Accepted)
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Reset time to start of day for accurate comparison
        
        const upcomingAppointments = appointments.filter(apt => {
          const aptDate = new Date(apt.date);
          return aptDate >= today && ['Scheduled', 'Accepted'].includes(apt.status);
        });

        // Update state
        setStats(prev => ({
          ...prev,
          upcoming: upcomingAppointments.length
        }));

      } catch (error) {
        console.error("Failed to fetch dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  useEffect(() => {
    if (!user?._id) return undefined;

    const socket = io(buildSocketBaseUrl(), { transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      socket.emit('join', user._id);
    });

    socket.on('emergency.status', (payload) => {
      if (!payload?.status) return;

      const mapping = {
        Created: 'Searching for nearby volunteers',
        Matched: 'Searching for nearby volunteers',
        Notified: 'Volunteers notified',
        Escalated: 'Escalation in progress',
        Accepted: 'Volunteer accepted',
      };

      setLiveEmergencyText(mapping[payload.status] || 'Emergency status updated');
    });

    return () => {
      socket.disconnect();
    };
  }, [user?._id]);

  const statCards = [
    {
      label: 'Upcoming Appointments',
      value: stats.upcoming,
      icon: Calendar,
      to: '/patient/appointments',
      cta: 'View Appointments',
      accent: 'cobalt',
    },
    {
      label: 'Active Prescriptions',
      value: stats.prescriptions,
      icon: Pill,
      to: '/patient/records',
      cta: 'View Prescriptions',
      accent: 'teal',
    },
    {
      label: 'Pending Reports',
      value: stats.reports,
      icon: FileText,
      to: '/patient/records',
      cta: 'Check Medical Records',
      accent: 'emerald',
    },
  ];

  const featureCards = [
    {
      label: 'Health Chat Assistant',
      description: 'Get instant guidance from our AI health assistant, anytime you need it.',
      icon: MessageCircle,
      to: '/patient/chat',
      cta: 'Open Chat Assistant',
      accent: 'navy',
    },
    {
      label: 'AI Analysis',
      description: 'Upload a medical report and let our AI surface the key findings for you.',
      icon: Brain,
      to: '/patient/ai-analysis',
      cta: 'Analyse a Report',
      accent: 'gold',
    },
  ];

  return (
    <div className="flex" style={{ minHeight: '100vh', background: '#eef3fb' }}>
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          
          {/* Header */}
          <div>
            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
              Welcome back, <span className="italic" style={{ color: '#0047ab' }}>{user?.firstName}</span>!
            </h1>
            <p className="mt-1.5 text-[#3d5070] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              Here is an overview of your health journey.
            </p>
            <div className="mt-5 inline-block">
              <EmergencyTrigger />
            </div>
            {liveEmergencyText && (
              <p className="mt-3 text-sm font-semibold text-red-600">{liveEmergencyText}</p>
            )}
          </div>

          {/* Loading */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#0047ab' }} />
            </div>
          ) : (
            <>
              {/* Stat Cards Row */}
              <div className="grid grid-cols-1 gap-5 mt-8 sm:grid-cols-3">
                {statCards.map(({ label, value, icon: Icon, to, cta, accent }) => {
                  const a = ACCENTS[accent];
                  return (
                    <div
                      key={label}
                      className="relative overflow-hidden bg-white rounded-2xl border shadow-sm p-7 flex flex-col justify-between transition-shadow hover:shadow-md group"
                      style={{ borderColor: '#dce8f5', minHeight: 210 }}
                    >
                      <div
                        className="absolute w-28 h-28 rounded-full -right-9 -top-9 transition-transform group-hover:scale-110"
                        style={{ background: a.tint, opacity: 0.55 }}
                      />
                      <div className="relative z-10">
                        <div className="flex items-start justify-between">
                          <h3
                            className="text-[11px] font-bold tracking-widest uppercase text-[#94a3b8] max-w-[70%]"
                            style={{ fontFamily: "'DM Sans', sans-serif" }}
                          >
                            {label}
                          </h3>
                          <div className="p-3 rounded-xl" style={{ background: a.tint }}>
                            <Icon className="w-5 h-5" style={{ color: a.color }} />
                          </div>
                        </div>
                        <p
                          className="mt-4 text-5xl font-bold"
                          style={{ fontFamily: "'Cormorant Garamond', serif", color: a.color }}
                        >
                          {value}
                        </p>
                      </div>
                      <div className="relative z-10 mt-6">
                        <Link
                          to={to}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-bold uppercase tracking-wide transition-colors"
                          style={{
                            fontFamily: "'DM Sans', sans-serif",
                            color: a.color,
                            borderColor: a.border,
                            background: a.tint,
                          }}
                        >
                          {cta} <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Feature Cards Row */}
              <div className="grid grid-cols-1 gap-5 mt-5 lg:grid-cols-2">
                {featureCards.map(({ label, description, icon: Icon, to, cta, accent }) => {
                  const a = ACCENTS[accent];
                  return (
                    <div
                      key={label}
                      className="flex items-start gap-5 bg-white rounded-2xl border shadow-sm p-7 transition-shadow hover:shadow-md"
                      style={{ borderColor: '#dce8f5' }}
                    >
                      <div
                        className="flex items-center justify-center w-14 h-14 rounded-2xl shrink-0"
                        style={{ background: a.tint }}
                      >
                        <Icon className="w-7 h-7" style={{ color: a.color }} />
                      </div>
                      <div className="flex-1">
                        <h3
                          className="text-base font-bold text-[#07112e] mb-1.5"
                          style={{ fontFamily: "'DM Sans', sans-serif" }}
                        >
                          {label}
                        </h3>
                        <p className="text-sm text-[#64748b] mb-4 leading-relaxed">{description}</p>
                        <Link
                          to={to}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-bold uppercase tracking-wide transition-colors"
                          style={{
                            fontFamily: "'DM Sans', sans-serif",
                            color: a.color,
                            borderColor: a.border,
                            background: a.tint,
                          }}
                        >
                          {cta} <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default PatientHome;