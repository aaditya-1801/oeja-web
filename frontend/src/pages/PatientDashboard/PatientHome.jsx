import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { createEmergencyStatusSocket } from '../../services/emergencyStatusSocket';
import { Calendar, Pill, FileText, Loader2, ArrowRight, MessageCircle, Brain, HeartPulse, ShieldAlert, Activity, Sparkles } from 'lucide-react';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';
import FamilyContextSwitcher from '../../components/family/FamilyContextSwitcher';

const buildSocketBaseUrl = () => {
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    return apiBase.replace(/\/api\/?$/, '');
};

// Recolored to match the shared blue palette used across Doctor / Partner dashboards
const ACCENTS = {
    cobalt: { tint: '#e8f2ff', color: '#0047ab', border: '#a9c8ef', bar: '#0047ab' },
    teal: { tint: '#ddf7f4', color: '#14a397', border: 'rgba(20,163,151,0.22)', bar: '#14a397' },
    navy: { tint: '#e9eefb', color: '#10265f', border: 'rgba(16,38,95,0.18)', bar: '#10265f' },
    gold: { tint: 'rgba(180,131,31,0.1)', color: '#9a6c14', border: 'rgba(180,131,31,0.22)', bar: '#b4831f' },
    emerald: { tint: '#ddf7f4', color: '#0f8f84', border: 'rgba(15,143,132,0.22)', bar: '#0f8f84' },
};

const PatientHome = () => {
    const { user, token } = useSelector((state) => state.auth);
    // The stats query must follow the family context: switching a dependent in the
    // switcher above re-runs this effect so the numbers belong to that profile.
    const actingForId = useSelector((state) => state.family.actingForId);

    const [stats, setStats] = useState({
        upcoming: 0,
        prescriptions: 0, // Placeholder until Medical Records is built
        reports: 0        // Placeholder until Medical Records is built
    });
    const [loading, setLoading] = useState(true);
    const [liveEmergencyText, setLiveEmergencyText] = useState('');

    useEffect(() => {
        const fetchDashboardData = async () => {
            setLoading(true);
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
    }, [actingForId]);

    useEffect(() => {
        if (!user?._id) return undefined;

        const socket = io(buildSocketBaseUrl(), {
            transports: ['websocket', 'polling'],
            auth: { token },
        });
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
    }, [user?._id, token]);

    const statCards = [
        {
            label: 'Upcoming Appointments',
            value: stats.upcoming,
            icon: Calendar,
            to: '/patient/appointments',
            cta: 'View Appointments',
            accent: 'cobalt',
            note: 'Confirmed and pending sessions on your calendar',
        },
        {
            label: 'Active Prescriptions',
            value: stats.prescriptions,
            icon: Pill,
            to: '/patient/records',
            cta: 'View Prescriptions',
            accent: 'teal',
            note: 'Medications currently prescribed by your doctors',
        },
        {
            label: 'Pending Reports',
            value: stats.reports,
            icon: FileText,
            to: '/patient/records',
            cta: 'Check Medical Records',
            accent: 'emerald',
            note: 'Reports and records awaiting your review',
        },
    ];
    const socket = createEmergencyStatusSocket(token, user._id);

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
            accent: 'emerald',
        },
    ];

    return (
        <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
            <Sidebar />

            <div className="relative flex-1 overflow-hidden">
                {/* Same layered blue background treatment as Doctor / Partner dashboards */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

                <div className="relative p-8 overflow-y-auto">
                    <div className="max-w-5xl mx-auto">
    return () => {
      socket.disconnect();
    };
  }, [user?._id, token]);

  const statCards = [
    {
      label: 'Upcoming Appointments',
      value: stats.upcoming,
      icon: Calendar,
      to: '/patient/appointments',
      cta: 'View Appointments',
      accent: 'cobalt',
      note: 'Confirmed and pending sessions on your calendar',
    },
    {
      label: 'Active Prescriptions',
      value: stats.prescriptions,
      icon: Pill,
      to: '/patient/records',
      cta: 'View Prescriptions',
      accent: 'teal',
      note: 'Medications currently prescribed by your doctors',
    },
    {
      label: 'Pending Reports',
      value: stats.reports,
      icon: FileText,
      to: '/patient/records',
      cta: 'Check Medical Records',
      accent: 'emerald',
      note: 'Reports and records awaiting your review',
    },
  ];

  const featureCards = [
    {
      label: 'OejaScan Diagnostic AI',
      description: 'Upload X-rays, CT scans, and MRIs for automated routing, AI triage, and specialist verification.',
      icon: Sparkles,
      to: '/scan',
      cta: 'Launch OejaScan',
      accent: 'cobalt',
    },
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
      accent: 'emerald',
    },
  ];

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8 overflow-y-auto">
          <div className="max-w-5xl mx-auto">

            {/* Hero / Command Row */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
              {/* Welcome Command Card */}
              <div
                className="relative overflow-hidden rounded-3xl p-9"
                style={{ background: 'linear-gradient(135deg, #10265f 0%, #0c2a4d 55%, #07112e 100%)' }}
              >
                <div
                  className="absolute w-72 h-72 rounded-full -right-20 -top-24"
                  style={{ background: 'radial-gradient(circle, rgba(0,71,171,0.35), transparent 70%)' }}
                />
                <div
                  className="absolute w-56 h-56 rounded-full -left-16 -bottom-20"
                  style={{ background: 'radial-gradient(circle, rgba(20,163,151,0.25), transparent 70%)' }}
                />

                <div className="relative z-10">
                  <span
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest"
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      color: '#8fb8f0',
                      border: '1px solid rgba(143,184,240,0.35)',
                      fontFamily: "'DM Sans', sans-serif",
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#14a397' }} />
                    Patient Care Command
                  </span>

                  <h1
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    className="mt-4 text-5xl font-bold text-white"
                  >
                    Welcome back, <span className="italic" style={{ color: '#8fb8f0' }}>{user?.firstName}</span>
                  </h1>
                  <p
                    className="mt-2 text-base max-w-md leading-relaxed"
                    style={{ color: '#b7c4dd', fontFamily: "'DM Sans', sans-serif" }}
                  >
                    Here is an overview of your health journey, with appointments, prescriptions, and records in one calm workspace.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-4">
                    <EmergencyTrigger />
                    {liveEmergencyText && (
                      <span
                        className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-full"
                        style={{ background: 'rgba(225,29,72,0.15)', color: '#ff9eb1', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {liveEmergencyText}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Snapshot Card */}
              <div
                className="rounded-3xl p-7 flex flex-col justify-between"
                style={{ background: '#10265f' }}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <p
                      className="text-xs font-bold uppercase tracking-widest"
                      style={{ color: '#7f97c2', fontFamily: "'DM Sans', sans-serif" }}
                    >
                      Today
                    </p>
                    <div className="p-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.08)' }}>
                      <HeartPulse className="w-4 h-4" style={{ color: '#9be3dc' }} />
                    </div>
                  </div>
                  <h3
                    className="mt-1 text-2xl font-bold text-white"
                    style={{ fontFamily: "'DM Sans', sans-serif" }}
                  >
                    Health Snapshot
                  </h3>

                  <div className="mt-5 grid grid-cols-3 gap-3">
                    {[
                      { label: 'Visits', value: stats.upcoming },
                      { label: 'Meds', value: stats.prescriptions },
                      { label: 'Reports', value: stats.reports },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="rounded-2xl px-3 py-4 text-center"
                        style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)' }}
                      >
                        <p className="text-2xl font-bold text-white" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
                          {value}
                        </p>
                        <p
                          className="mt-1 text-[10px] font-bold uppercase tracking-widest"
                          style={{ color: '#8296bf', fontFamily: "'DM Sans', sans-serif" }}
                        >
                          {label}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                        {/* Hero / Command Row */}
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_320px]">
                            {/* Welcome Command Card */}
                            <div
                                className="relative overflow-hidden rounded-3xl p-9"
                                style={{ background: 'linear-gradient(135deg, #10265f 0%, #0c2a4d 55%, #07112e 100%)' }}
                            >
                                <div
                                    className="absolute w-72 h-72 rounded-full -right-20 -top-24"
                                    style={{ background: 'radial-gradient(circle, rgba(0,71,171,0.35), transparent 70%)' }}
                                />
                                <div
                                    className="absolute w-56 h-56 rounded-full -left-16 -bottom-20"
                                    style={{ background: 'radial-gradient(circle, rgba(20,163,151,0.25), transparent 70%)' }}
                                />

                                <div className="relative z-10">
                                    <span
                                        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest"
                                        style={{
                                            background: 'rgba(255,255,255,0.08)',
                                            color: '#8fb8f0',
                                            border: '1px solid rgba(143,184,240,0.35)',
                                            fontFamily: "'DM Sans', sans-serif",
                                        }}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#14a397' }} />
                                        Patient Care Command
                                    </span>

            {/* Loading */}
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#0047ab' }} />
              </div>
            ) : (
              <>
                {/* Stat Cards Row */}
                <div className="grid grid-cols-1 gap-5 mt-6 sm:grid-cols-3">
                  {statCards.map((card) => {
                    const { label, value, to, cta, accent, note } = card;
                    const Icon = card.icon;
                    const a = ACCENTS[accent];
                    return (
                      <div
                        key={label}
                        className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl flex flex-col justify-between transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                        style={{ minHeight: 220, border: '1px solid #cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                      >
                        <div className="h-1.5 w-full" style={{ background: a.bar }} />
                        <div className="p-7 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between">
                              <h3
                                className="text-xs font-bold tracking-widest uppercase text-[#60748f] max-w-[70%]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                              >
                                {label}
                              </h3>
                              <div className="p-2.5 rounded-xl" style={{ background: a.tint }}>
                                <Icon className="w-5 h-5" style={{ color: a.color }} />
                              </div>
                            </div>

                {/* Feature Cards Row */}
                <div className="grid grid-cols-1 gap-5 mt-5 lg:grid-cols-2">
                  {featureCards.map((card) => {
                    const { label, description, to, cta, accent } = card;
                    const Icon = card.icon;
                    const a = ACCENTS[accent];
                    return (
                      <div
                        key={label}
                        className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                        style={{ border: '1px solid #cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                      >
                        <div className="h-1.5 w-full" style={{ background: a.bar }} />
                        <div className="flex items-start gap-5 p-7">
                          <div
                            className="flex items-center justify-center w-14 h-14 rounded-2xl shrink-0"
                            style={{ background: a.tint }}
                          >
                            <Icon className="w-7 h-7" style={{ color: a.color }} />
                          </div>
                          <div className="flex-1">
                            <h3
                              className="text-lg font-bold text-[#07112e] mb-1.5"
                              style={{ fontFamily: "'DM Sans', sans-serif" }}
                            >
                              {label}
                            </h3>
                            <p className="text-base text-[#49617f] mb-4 leading-relaxed">{description}</p>
                            <Link
                              to={to}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-sm font-bold uppercase tracking-wide transition-colors"
                              style={{
                                fontFamily: "'DM Sans', sans-serif",
                                color: a.color,
                                borderColor: a.border,
                                background: a.tint,
                              }}
                            >
                                <div>
                                    <div className="flex items-center justify-between">
                                        <p
                                            className="text-xs font-bold uppercase tracking-widest"
                                            style={{ color: '#7f97c2', fontFamily: "'DM Sans', sans-serif" }}
                                        >
                                            Today
                                        </p>
                                        <div className="p-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.08)' }}>
                                            <HeartPulse className="w-4 h-4" style={{ color: '#9be3dc' }} />
                                        </div>
                                    </div>
                                    <h3
                                        className="mt-1 text-2xl font-bold text-white"
                                        style={{ fontFamily: "'DM Sans', sans-serif" }}
                                    >
                                        Health Snapshot
                                    </h3>

                                    <div className="mt-5 grid grid-cols-3 gap-3">
                                        {[
                                            { label: 'Visits', value: stats.upcoming },
                                            { label: 'Meds', value: stats.prescriptions },
                                            { label: 'Reports', value: stats.reports },
                                        ].map(({ label, value }) => (
                                            <div
                                                key={label}
                                                className="rounded-2xl px-3 py-4 text-center"
                                                style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)' }}
                                            >
                                                <p className="text-2xl font-bold text-white" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
                                                    {value}
                                                </p>
                                                <p
                                                    className="mt-1 text-[10px] font-bold uppercase tracking-widest"
                                                    style={{ color: '#8296bf', fontFamily: "'DM Sans', sans-serif" }}
                                                >
                                                    {label}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="mt-6 pt-5 flex items-start gap-2" style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                                    <Activity className="w-4 h-4 mt-0.5 shrink-0" style={{ color: '#9be3dc' }} />
                                    <p className="text-sm leading-relaxed" style={{ color: '#9fb0d1', fontFamily: "'DM Sans', sans-serif" }}>
                                        Keep your medical profile current so doctors have accurate context during every visit.
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Managed profiles: choose who this dashboard is acting for */}
                        <FamilyContextSwitcher />

                        {/* Loading */}
                        {loading ? (
                            <div className="flex items-center justify-center py-20">
                                <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#0047ab' }} />
                            </div>
                        ) : (
                            <>
                                {/* Stat Cards Row */}
                                <div className="grid grid-cols-1 gap-5 mt-6 sm:grid-cols-3">
                                    {statCards.map(({ label, value, icon: Icon, to, cta, accent, note }) => {
                                        const a = ACCENTS[accent];
                                        return (
                                            <div
                                                key={label}
                                                className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl flex flex-col justify-between transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                                                style={{ minHeight: 220, border: '1px solid #cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                                            >
                                                <div className="h-1.5 w-full" style={{ background: a.bar }} />
                                                <div className="p-7 flex-1 flex flex-col justify-between">
                                                    <div>
                                                        <div className="flex items-start justify-between">
                                                            <h3
                                                                className="text-xs font-bold tracking-widest uppercase text-[#60748f] max-w-[70%]"
                                                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                                                            >
                                                                {label}
                                                            </h3>
                                                            <div className="p-2.5 rounded-xl" style={{ background: a.tint }}>
                                                                <Icon className="w-5 h-5" style={{ color: a.color }} />
                                                            </div>
                                                        </div>
                                                        <p
                                                            className="mt-3 text-6xl font-bold"
                                                            style={{ fontFamily: "'Cormorant Garamond', serif", color: '#07112e' }}
                                                        >
                                                            {value}
                                                        </p>
                                                        <p className="mt-2 text-sm leading-relaxed text-[#49617f]" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                                                            {note}
                                                        </p>
                                                    </div>
                                                    <div className="mt-6">
                                                        <Link
                                                            to={to}
                                                            className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide transition-colors"
                                                            style={{ fontFamily: "'DM Sans', sans-serif", color: a.color }}
                                                        >
                                                            {cta} <ArrowRight className="w-3.5 h-3.5" />
                                                        </Link>
                                                    </div>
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
                                                className="relative overflow-hidden bg-white/86 backdrop-blur rounded-2xl transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                                                style={{ border: '1px solid #cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                                            >
                                                <div className="h-1.5 w-full" style={{ background: a.bar }} />
                                                <div className="flex items-start gap-5 p-7">
                                                    <div
                                                        className="flex items-center justify-center w-14 h-14 rounded-2xl shrink-0"
                                                        style={{ background: a.tint }}
                                                    >
                                                        <Icon className="w-7 h-7" style={{ color: a.color }} />
                                                    </div>
                                                    <div className="flex-1">
                                                        <h3
                                                            className="text-lg font-bold text-[#07112e] mb-1.5"
                                                            style={{ fontFamily: "'DM Sans', sans-serif" }}
                                                        >
                                                            {label}
                                                        </h3>
                                                        <p className="text-base text-[#49617f] mb-4 leading-relaxed">{description}</p>
                                                        <Link
                                                            to={to}
                                                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-sm font-bold uppercase tracking-wide transition-colors"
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
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default PatientHome;
