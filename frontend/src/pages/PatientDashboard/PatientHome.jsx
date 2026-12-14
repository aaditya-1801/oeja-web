import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import {
  Activity,
  ArrowRight,
  Calendar,
  FileLock2,
  HeartHandshake,
  HeartPulse,
  Loader2,
  MessageCircle,
  ScanLine,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';

const PatientHome = () => {
  const { user } = useSelector((state) => state.auth);

  const [stats, setStats] = useState({
    upcomingAppointments: 0,
    rekhaBookings: 0,
    vaultRecords: 0,
  });
  const [loading, setLoading] = useState(true);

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

  const statCards = [
    {
      label: 'Upcoming Consultations',
      value: stats.upcomingAppointments,
      icon: Calendar,
      to: '/patient/appointments',
      cta: 'View Appointments',
      bar: '#0047ab',
      iconBg: '#edf4ff',
      iconColor: '#0047ab',
      note: 'Scheduled and confirmed doctor consultations',
    },
    {
      label: 'OejaRekha Visits',
      value: stats.rekhaBookings,
      icon: HeartHandshake,
      to: '/patient/rekha/bookings',
      cta: 'Manage Rekha Bookings',
      bar: '#0d9488',
      iconBg: '#f0fdfa',
      iconColor: '#0f766e',
      note: 'Verified hospital companion bookings and history',
    },
    {
      label: 'OejaVault Records',
      value: stats.vaultRecords,
      icon: FileLock2,
      to: '/patient/vault',
      cta: 'Open Health Vault',
      bar: '#07112e',
      iconBg: '#eef2f9',
      iconColor: '#07112e',
      note: 'Encrypted ABHA-ready documents stored safely',
    },
  ];

  const activeServices = [
    {
      eyebrow: 'Radiology Second Opinion',
      label: 'OejaScan',
      description:
        'Upload DICOM studies, CT scans, X-rays, or MRIs for de-identified blind review and digitally signed specialist reports.',
      icon: ScanLine,
      to: '/scan',
      cta: 'Launch OejaScan',
      tint: '#edf4ff',
      color: '#0047ab',
      bar: '#0047ab',
    },
    {
      eyebrow: 'Hospital Companion Network',
      label: 'OejaRekha',
      description:
        'Book a KYC-verified, police-checked Helper for OPD assistance, diagnostics guidance, and live-tracked hospital visits.',
      icon: HeartHandshake,
      to: '/patient/rekha/book',
      cta: 'Book Rekha Helper',
      tint: '#f0fdfa',
      color: '#0f766e',
      bar: '#0d9488',
    },
    {
      eyebrow: 'ABHA-Linked Records',
      label: 'OejaVault',
      description:
        'Organize prescriptions, lab reports, and imaging records with ABHA linking, family delegation, and OTP doctor sharing.',
      icon: ShieldCheck,
      to: '/patient/vault',
      cta: 'Open OejaVault',
      tint: '#eef2f9',
      color: '#10265f',
      bar: '#10265f',
    },
    {
      eyebrow: 'Scheduled Specialist Care',
      label: 'Doctor Consultation',
      description:
        'Browse verified doctors, pick a preferred time slot, and keep every consultation synced with your longitudinal health profile.',
      icon: Stethoscope,
      to: '/patient/appointments/book',
      cta: 'Book Doctor',
      tint: '#edf4ff',
      color: '#0047ab',
      bar: '#0047ab',
    },
    {
      eyebrow: 'On-Demand Medical Guidance',
      label: 'AskDoc Instant Consult',
      description:
        'Start a guided instant consultation with an available doctor online and receive your direct meeting link in minutes.',
      icon: MessageCircle,
      to: '/askdoc',
      cta: 'Start AskDoc',
      tint: '#f0fdfa',
      color: '#0f766e',
      bar: '#0d9488',
    },
  ];

  const displayName =
    typeof user?.firstName === 'string'
      ? user.firstName.trim().replace(/\s+Demo$/i, '').trim() || 'Patient'
      : 'Patient';

  return (
    <div
      className="flex flex-col lg:flex-row bg-[#f4f8fd]"
      style={{ minHeight: 'calc(100dvh - var(--oeja-nav-h, 64px))' }}
    >
      <Sidebar />

      <div className="relative flex-1 min-w-0 overflow-x-hidden">
        <div className="relative p-4 sm:p-6 lg:p-9 overflow-y-auto">
          <div className="max-w-6xl mx-auto">
            {/* Hero Row */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.8fr]">
              <div
                className="relative overflow-hidden rounded-2xl p-6 sm:p-8 text-white shadow-[0_20px_54px_rgba(7,17,46,0.16)]"
                style={{ background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)' }}
              >
                <div
                  className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(0,71,171,0.35), transparent 70%)',
                  }}
                />
                <div
                  className="pointer-events-none absolute -left-16 -bottom-20 h-56 w-56 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(13,148,136,0.25), transparent 70%)',
                  }}
                />

                <div className="relative z-10">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#5eead4]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#2dd4bf]" />
                    Patient Care Workspace
                  </span>

                  <h1
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.08]"
                  >
                    Welcome back, <span className="italic text-[#8fb8f0]">{displayName}</span>
                  </h1>
                  <p className="mt-3 text-sm sm:text-base text-[#bfd0e8] max-w-lg leading-relaxed">
                    Access your radiology reviews, verified hospital companions, ABHA health vault,
                    and doctor consultations from one unified clinical command center.
                  </p>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      to="/askdoc"
                      className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[#07112e] hover:bg-[#eaf2ff]"
                    >
                      <MessageCircle className="h-4 w-4 text-[#0d9488]" />
                      AskDoc Instant Consult
                    </Link>
                    <Link
                      to="/patient/appointments/book"
                      className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-white hover:bg-white/15"
                    >
                      Book Doctor <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>

              {/* Health Snapshot */}
              <div className="rounded-2xl border border-[#d5e2f0] bg-white p-6 sm:p-7 flex flex-col justify-between shadow-[0_12px_36px_rgba(7,17,46,0.05)]">
                <div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#647892]">
                        Overview
                      </p>
                      <h2
                        className="mt-1 text-2xl font-bold text-[#07112e]"
                        style={{ fontFamily: "'Cormorant Garamond', serif" }}
                      >
                        Health Snapshot
                      </h2>
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f0fdfa] border border-[#bae6df] text-[#0f766e]">
                      <HeartPulse className="h-5 w-5" />
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-3">
                    {[
                      { label: 'Consults', value: stats.upcomingAppointments },
                      { label: 'Rekha', value: stats.rekhaBookings },
                      { label: 'Vault', value: stats.vaultRecords },
                    ].map(({ label, value }) => (
                      <div
                        key={label}
                        className="rounded-xl border border-[#e3edf7] bg-[#f7fafe] px-3 py-3.5 text-center"
                      >
                        <p
                          className="text-2xl font-bold text-[#07112e]"
                          style={{ fontFamily: "'Cormorant Garamond', serif" }}
                        >
                          {value}
                        </p>
                        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#647892]">
                          {label}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#ebf1f8] flex items-start gap-2.5">
                  <Activity className="h-4 w-4 mt-0.5 shrink-0 text-[#0d9488]" />
                  <p className="text-xs leading-relaxed text-[#475b75]">
                    Keep your{' '}
                    <Link to="/patient/profile" className="font-semibold text-[#0047ab] hover:underline">
                      patient profile
                    </Link>{' '}
                    and ABHA ID linked so doctors have accurate context during every consultation.
                  </p>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="h-8 w-8 animate-spin text-[#0047ab]" />
              </div>
            ) : (
              <>
                {/* KPI Cards Row */}
                <div className="grid grid-cols-1 gap-5 mt-6 sm:grid-cols-3">
                  {statCards.map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.label}
                        className="relative overflow-hidden rounded-2xl border border-[#d5e2f0] bg-white shadow-[0_10px_30px_rgba(7,17,46,0.04)] hover:shadow-[0_16px_40px_rgba(7,17,46,0.08)] transition-all flex flex-col justify-between"
                      >
                        <div className="h-1 w-full" style={{ background: card.bar }} />
                        <div className="p-6 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-3">
                              <h3
                                className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#647892]"
                                style={{ fontFamily: "'DM Sans', sans-serif" }}
                              >
                                {card.label}
                              </h3>
                              <div
                                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                                style={{ background: card.iconBg, color: card.iconColor }}
                              >
                                <Icon className="h-5 w-5" />
                              </div>
                            </div>
                            <p
                              className="mt-3 text-4xl sm:text-5xl font-bold text-[#07112e]"
                              style={{ fontFamily: "'Cormorant Garamond', serif" }}
                            >
                              {card.value}
                            </p>
                            <p className="mt-2 text-xs leading-relaxed text-[#5b708b]">
                              {card.note}
                            </p>
                          </div>
                          <div className="mt-5 pt-4 border-t border-[#f0f4fa]">
                            <Link
                              to={card.to}
                              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em]"
                              style={{ color: card.iconColor }}
                            >
                              {card.cta} <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Active Care Services Section */}
                <div className="mt-9">
                  <div className="mb-5 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0d9488]">
                        Your Active Services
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
                        <div
                          key={service.label}
                          className="relative overflow-hidden rounded-2xl border border-[#d5e2f0] bg-white shadow-[0_10px_28px_rgba(7,17,46,0.04)] hover:shadow-[0_16px_42px_rgba(7,17,46,0.09)] transition-all flex flex-col justify-between"
                        >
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
