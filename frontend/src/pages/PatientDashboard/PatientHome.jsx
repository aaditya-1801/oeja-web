import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { createEmergencyStatusSocket } from '../../services/emergencyStatusSocket';
import { ArrowRight, Loader2, ShieldAlert } from 'lucide-react';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';
import ServiceTooltip from '../../components/common/ServiceTooltip';
import {
  AppointmentIcon,
  PrescriptionIcon,
  ReportIcon,
  ScanIcon,
  ConsultIcon,
  AnalysisIcon,
} from '../../components/common/PatientCardIcons';

const PatientHome = () => {
  const { user, token } = useSelector((state) => state.auth);

  const [stats, setStats] = useState({
    upcomingAppointments: 0,
    rekhaBookings: 0,
    vaultRecords: 0,
  });
  const [loading, setLoading] = useState(true);
  const [liveEmergencyText, setLiveEmergencyText] = useState('');

  const currentDateLabel = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  useEffect(() => {
    let mounted = true;

    const fetchDashboardData = async () => {
      try {
        const [appointmentsRes, rekhaRes, vaultRes] = await Promise.all([
          api.get('/appointments/my-appointments').catch(() => ({ data: [] })),
          api.get('/rekha/bookings/my').catch(() => ({ data: { bookings: [] } })),
          api.get('/vault/overview').catch(() => ({ data: null })),
        ]);

        const appointments = Array.isArray(appointmentsRes?.data) ? appointmentsRes.data : [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const upcoming = appointments.filter((apt) => {
          const aptDate = new Date(apt.date);
          return aptDate >= today && ['Scheduled', 'Accepted'].includes(apt.status);
        });

        const bookings = Array.isArray(rekhaRes?.data?.bookings)
          ? rekhaRes.data.bookings
          : Array.isArray(rekhaRes?.data)
          ? rekhaRes.data
          : [];

        const vaultCount =
          vaultRes?.data?.summary?.totalRecords ??
          vaultRes?.data?.stats?.totalRecords ??
          vaultRes?.data?.totalRecords ??
          0;

        if (mounted) {
          setStats({
            upcomingAppointments: upcoming.length,
            rekhaBookings: bookings.length,
            vaultRecords: vaultCount,
          });
        }
      } catch (error) {
        console.error('Failed to fetch dashboard stats:', error);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchDashboardData();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!user?._id) return undefined;

    const socket = createEmergencyStatusSocket(token, user._id);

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
      value: stats.upcomingAppointments,
      icon: AppointmentIcon,
      to: '/patient/appointments',
      cta: 'View Appointments',
      color: '#0047ab',
      tint: '#edf4ff',
      bar: '#0047ab',
      note: 'Confirmed and scheduled doctor consultations',
      tooltip: 'View and manage your scheduled doctor appointments.',
    },
    {
      label: 'Rekha Visits',
      value: stats.rekhaBookings,
      icon: PrescriptionIcon,
      to: '/patient/rekha/bookings',
      cta: 'Track Rekha Bookings',
      color: '#0d9488',
      tint: '#e6f7f5',
      bar: '#0d9488',
      note: 'Hospital companion & report pickup bookings',
      tooltip: 'Track and manage your Rekha companion bookings.',
    },
    {
      label: 'Vault Records',
      value: stats.vaultRecords,
      icon: ReportIcon,
      to: '/patient/vault',
      cta: 'Open Health Vault',
      color: '#10265f',
      tint: '#eef2fb',
      bar: '#10265f',
      note: 'Encrypted clinical records & ABHA-linked files',
      tooltip: 'Store medical records securely and manage ABHA sharing.',
    },
  ];

  const activeServices = [
    {
      eyebrow: 'Diagnostic Second Opinion',
      label: 'OejaScan Imaging',
      description: 'Upload X-rays, CT scans, and MRIs for structured AI triage and blind specialist radiologist review.',
      icon: ScanIcon,
      to: '/scan',
      cta: 'Launch OejaScan',
      color: '#0047ab',
      tint: '#edf4ff',
      bar: '#0047ab',
      tooltip: 'A second opinion for your scans.',
    },
    {
      eyebrow: 'Hospital Assistance',
      label: 'Rekha Helper',
      description: 'Book a police-verified companion for OPD registration, queues, diagnostics, and safe drop-off.',
      icon: PrescriptionIcon,
      to: '/patient/rekha/book',
      cta: 'Book Rekha Helper',
      color: '#0d9488',
      tint: '#e6f7f5',
      bar: '#0d9488',
      tooltip: 'Book a verified companion for hospital visits and report pickup.',
    },
    {
      eyebrow: 'ABDM & Encrypted Storage',
      label: 'Oeja Vault & ABHA',
      description: 'Store prescriptions and lab reports with consent-gated sharing and ABHA health ID integration.',
      icon: ReportIcon,
      to: '/patient/vault',
      cta: 'Open Oeja Vault',
      color: '#10265f',
      tint: '#eef2fb',
      bar: '#10265f',
      tooltip: 'Store medical records securely and manage ABHA sharing.',
    },
    {
      eyebrow: 'Specialist Care',
      label: 'Doctor Consultation',
      description: 'Schedule in-person or clinical consultations with verified physicians across specialties.',
      icon: AppointmentIcon,
      to: '/patient/appointments/book',
      cta: 'Book Consultation',
      color: '#1b6ca8',
      tint: '#eaf4fc',
      bar: '#1b6ca8',
      tooltip: 'Find a doctor and schedule an appointment.',
    },
    {
      eyebrow: '24/7 Instant Consult',
      label: 'AskDoc Instant',
      description: 'Connect with a licensed doctor immediately for prescriptions, treatment guidance, and follow-ups.',
      icon: ConsultIcon,
      to: '/askdoc',
      cta: 'Start AskDoc',
      color: '#0f766e',
      tint: '#e7f6f4',
      bar: '#0f766e',
      tooltip: 'Consult a doctor for better treatment, guidance and medication.',
    },
    {
      eyebrow: 'Clinical Report Insights',
      label: 'AI Analysis',
      description: 'Upload a medical report and let our AI surface the key findings for you.',
      icon: AnalysisIcon,
      to: '/patient/ai-analysis',
      cta: 'Analyse a Report',
      color: '#0f8f84',
      tint: '#ddf7f4',
      bar: '#0f8f84',
      tooltip: 'Upload a medical report to review key findings with AI.',
    },
  ];

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: '100vh' }}>
      <Sidebar />

      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto">
            {/* Unified Welcome & Health Snapshot Strip */}
            <div
              className="relative rounded-3xl p-6 sm:p-7"
              style={{ background: 'linear-gradient(135deg, #10265f 0%, #0c2a4d 55%, #07112e 100%)' }}
            >
              <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
                <div
                  className="absolute w-72 h-72 rounded-full -right-20 -top-24"
                  style={{ background: 'radial-gradient(circle, rgba(0,71,171,0.35), transparent 70%)' }}
                />
                <div
                  className="absolute w-56 h-56 rounded-full -left-16 -bottom-20"
                  style={{ background: 'radial-gradient(circle, rgba(20,163,151,0.25), transparent 70%)' }}
                />
              </div>

              <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-col items-start gap-4">
                  <h1
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    className="text-4xl sm:text-5xl font-bold text-white leading-tight"
                  >
                    Welcome, <span className="italic" style={{ color: '#8fb8f0' }}>{user?.firstName}</span>
                  </h1>

                  <div className="flex flex-wrap items-center gap-3">
                    <ServiceTooltip content="Request immediate nearby volunteer assistance for an emergency." placement="top">
                      <EmergencyTrigger inlineStatus />
                    </ServiceTooltip>
                    {liveEmergencyText && (
                      <span
                        className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-full"
                        style={{ background: 'rgba(225,29,72,0.18)', color: '#ff9eb1', fontFamily: "'DM Sans', sans-serif" }}
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {liveEmergencyText}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:gap-6">
                  <div>
                    <p
                      className="text-xs font-bold uppercase tracking-widest"
                      style={{ color: '#7f97c2', fontFamily: "'DM Sans', sans-serif" }}
                    >
                      {currentDateLabel}
                    </p>
                    <h3
                      className="mt-1 text-2xl font-bold text-white"
                      style={{ fontFamily: "'DM Sans', sans-serif" }}
                    >
                      Health Snapshot
                    </h3>
                  </div>

                  <div className="grid grid-cols-3 gap-3 sm:min-w-[330px]">
                    {[
                      { label: 'Visits', value: stats.upcomingAppointments },
                      { label: 'Consultations', value: stats.rekhaBookings },
                      { label: 'Reports', value: stats.vaultRecords },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="rounded-2xl px-3 py-3.5 text-center"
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
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin" style={{ color: '#0047ab' }} />
              </div>
            ) : (
              <>
                {/* Stat Cards Row */}
                <div className="grid grid-cols-1 gap-5 mt-6 sm:grid-cols-3">
                  {statCards.map((card) => {
                    const { label, value, to, cta, color, tint, bar, note, tooltip } = card;
                    const Icon = card.icon;
                    return (
                      <ServiceTooltip key={label} content={tooltip} placement="top" className="h-full">
                        <div
                          className="relative h-full overflow-hidden bg-white/95 rounded-2xl flex flex-col justify-between transition-shadow hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]"
                          style={{ minHeight: 220, border: '1px solid #cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
                        >
                          <div className="h-1.5 w-full" style={{ background: bar }} />
                          <div className="p-7 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-start justify-between">
                                <h3
                                  className="text-xs font-bold tracking-widest uppercase text-[#60748f] max-w-[70%]"
                                  style={{ fontFamily: "'DM Sans', sans-serif" }}
                                >
                                  {label}
                                </h3>
                                <div className="p-2.5 rounded-xl" style={{ background: tint }}>
                                  <Icon className="w-5 h-5" style={{ color }} />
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
                                style={{ fontFamily: "'DM Sans', sans-serif", color }}
                              >
                                {cta} <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          </div>
                        </div>
                      </ServiceTooltip>
                    );
                  })}
                </div>

                {/* Connected Healthcare Suite */}
                <div className="mt-8">
                  <div className="flex items-end justify-between mb-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#4a6b94]">
                        Patient Care Services
                      </p>
                      <h2
                        className="mt-1 text-2xl sm:text-3xl font-bold text-[#07112e]"
                        style={{ fontFamily: "'Cormorant Garamond', serif" }}
                      >
                        Connected Healthcare Suite
                      </h2>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {activeServices.map((service) => {
                      const Icon = service.icon;
                      return (
                        <ServiceTooltip key={service.label} content={service.tooltip} placement="top" className="h-full">
                          <div className="relative h-full overflow-hidden rounded-2xl border border-[#d5e2f0] bg-white/95 shadow-[0_10px_28px_rgba(7,17,46,0.04)] hover:shadow-[0_16px_42px_rgba(7,17,46,0.09)] transition-all flex flex-col justify-between">
                            <div className="h-1 w-full" style={{ background: service.bar }} />
                            <div className="p-6 flex-1 flex flex-col justify-between">
                              <div>
                                <div className="flex items-center gap-3 mb-4">
                                  <div
                                    className="flex h-11 w-11 items-center justify-center rounded-xl shrink-0"
                                    style={{ background: service.tint, color: service.color }}
                                  >
                                    <Icon className="h-5 w-5" />
                                  </div>
                                  <div>
                                    <p
                                      className="text-[10px] font-bold uppercase tracking-[0.14em]"
                                      style={{ color: service.color }}
                                    >
                                      {service.eyebrow}
                                    </p>
                                    <h3
                                      className="text-lg font-bold text-[#07112e]"
                                      style={{ fontFamily: "'DM Sans', sans-serif" }}
                                    >
                                      {service.label}
                                    </h3>
                                  </div>
                                </div>
                                <p className="text-sm text-[#475b75] leading-relaxed mb-6">
                                  {service.description}
                                </p>
                              </div>
                              <Link
                                to={service.to}
                                className="inline-flex items-center justify-between w-full rounded-lg border border-[#dce7f3] bg-[#f7fafe] px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] hover:bg-[#edf4ff] transition-colors"
                                style={{ color: service.color }}
                              >
                                <span>{service.cta}</span>
                                <ArrowRight className="h-4 w-4" />
                              </Link>
                            </div>
                          </div>
                        </ServiceTooltip>
                      );
                    })}
                  </div>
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
