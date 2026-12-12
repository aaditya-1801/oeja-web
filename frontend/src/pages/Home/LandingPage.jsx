import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  FileLock2,
  HeartHandshake,
  Lock,
  MessageCircle,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import Footer from '../../components/common/Footer';

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated, role } = useSelector((state) => state.auth);

  const handleBookAppointment = (e) => {
    e.preventDefault();
    if (isAuthenticated && role === 'Patient') {
      navigate('/patient/appointments/book');
    } else if (isAuthenticated) {
      navigate('/askdoc');
    } else {
      navigate('/login');
    }
  };

  const handleServiceCta = (patientPath, fallbackPath = '/login') => {
    if (isAuthenticated && role === 'Patient') {
      navigate(patientPath);
    } else {
      navigate(fallbackPath);
    }
  };

  const coreProducts = [
    {
      id: 'OejaScan',
      eyebrow: 'Radiology Second Opinion',
      title: 'OejaScan',
      desc: 'Structured DICOM imaging intake with de-identified blind specialist review and digitally signed radiology reports.',
      icon: ScanLine,
      cta: 'Start a Scan Review',
      onClick: () => handleServiceCta('/scan', '/login'),
      theme: 'navy',
      highlights: ['DICOM & imaging intake', 'Blind specialist reading desk', 'Signed clinical PDF report'],
    },
    {
      id: 'OejaRekha',
      eyebrow: 'Hospital Companion Network',
      title: 'OejaRekha',
      desc: 'KYC-verified, police-checked Helpers who accompany patients through OPD registration, diagnostics, and hospital visits.',
      icon: HeartHandshake,
      cta: 'Book Hospital Support',
      onClick: () => handleServiceCta('/patient/rekha/book', '/login'),
      theme: 'light',
      highlights: ['Verified hospital companions', 'Live visit step tracking', 'Audited in-visit messaging'],
    },
    {
      id: 'OejaVault',
      eyebrow: 'ABHA-Linked Health Records',
      title: 'OejaVault',
      desc: 'An encrypted longitudinal health cabinet with ABHA/ABDM integration, family delegation, and OTP-protected doctor sharing.',
      icon: FileLock2,
      cta: 'Open Health Vault',
      onClick: () => handleServiceCta('/patient/vault', '/login'),
      theme: 'light',
      highlights: ['ABHA & ABDM health sync', 'OTP-gated doctor share links', 'Immutable access audit trail'],
    },
  ];

  const clinicalCareServices = [
    {
      id: 'DoctorConsultation',
      eyebrow: 'Scheduled Clinical Care',
      title: 'Doctor Consultation',
      desc: 'Connect with verified specialists for scheduled appointments, longitudinal care tracking, and structured digital prescriptions.',
      icon: Stethoscope,
      cta: 'Book a Consultation',
      to: isAuthenticated && role === 'Patient' ? '/patient/appointments/book' : '/login',
    },
    {
      id: 'AskDoc',
      eyebrow: 'On-Demand Medical Guidance',
      title: 'AskDoc Instant Consult',
      desc: 'Start an immediate, guided consultation with an online doctor — verified in minutes with direct video room handoff.',
      icon: MessageCircle,
      cta: 'Start AskDoc Now',
      to: '/askdoc',
    },
  ];

  const trustPillars = [
    {
      title: 'DPDP Act 2023 Aligned',
      detail: 'Granular, revocable consent records with India-resident encrypted storage.',
    },
    {
      title: 'ABDM & ABHA Interoperable',
      detail: 'Voluntary ABHA linking so your health records travel securely across care settings.',
    },
    {
      title: 'Verified Clinical & Field Network',
      detail: 'Doctors vetted via medical registration; Rekha Helpers vetted via KYC and background review.',
    },
    {
      title: 'End-to-End Auditability',
      detail: 'Every vault share, radiology sign-off, and companion visit step is logged cleanly.',
    },
  ];

  const missionPillars = [
    {
      title: 'The Clinical Gap',
      body: 'Patients across India routinely navigate fragmented records, multi-day radiology delays, and intimidating hospital workflows without reliable support.',
    },
    {
      title: 'Our Architecture',
      body: 'We are building the trust layer: structured radiology review, verified human hospital accompaniment, ABHA-linked records, and direct doctor access.',
    },
    {
      title: 'The Standard',
      body: 'A healthcare experience where clinical accuracy, data privacy, and dignified human assistance are built into every step of the patient journey.',
    },
  ];

  return (
    <div className="bg-[#f7f9fc] text-[#07112e] overflow-x-hidden">
      {/* ── HERO ── */}
      <section className="relative overflow-hidden bg-white border-b border-[#dde7f3]">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(rgba(0,71,171,0.032) 1px, transparent 1px), linear-gradient(90deg, rgba(0,71,171,0.032) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 60% 55% at 85% 20%, rgba(13,148,136,0.09), transparent 65%), radial-gradient(ellipse 50% 50% at 10% 80%, rgba(0,71,171,0.06), transparent 60%)',
          }}
        />

        <div className="relative mx-auto max-w-[1360px] px-5 sm:px-8 lg:px-14 py-16 sm:py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-12 lg:gap-16 items-center">
            {/* Hero Copy */}
            <div>
              <div className="inline-flex items-center gap-2.5 rounded-full border border-[#cce0f5] bg-[#f2f7ff] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#0047ab] mb-7">
                <span className="h-2 w-2 rounded-full bg-[#0d9488]" />
                Clinical Infrastructure · India
              </div>

              <h1
                className="text-4xl sm:text-5xl lg:text-[4.25rem] font-bold text-[#07112e] tracking-[-0.03em] leading-[1.04] max-w-2xl"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Building the <em className="italic text-[#0047ab] font-semibold">trust layer</em>{' '}
                India&apos;s healthcare system depends on.
              </h1>

              <p className="mt-6 text-base sm:text-lg text-[#475b75] leading-relaxed max-w-xl font-normal">
                Five integrated services engineered around the patient: radiology second opinions,
                verified hospital companions, ABHA-linked health records, scheduled doctor
                consultations, and instant AskDoc care.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/askdoc"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#07112e] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(7,17,46,0.18)] hover:bg-[#10265f]"
                >
                  <MessageCircle className="h-4 w-4 text-[#5eead4]" />
                  Consult via AskDoc
                </Link>
                <a
                  href="#book"
                  onClick={handleBookAppointment}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#c5daf4] bg-[#f2f7ff] px-6 py-3.5 text-sm font-semibold text-[#0047ab] hover:bg-[#e5f0ff]"
                >
                  Book Doctor Consultation
                  <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  to="/research"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-3.5 text-sm font-semibold text-[#334a6b] hover:text-[#07112e]"
                >
                  Explore R&amp;D
                </Link>
              </div>

              <div className="mt-10 pt-7 border-t border-[#e5eef7] grid grid-cols-3 gap-6 max-w-lg">
                <div>
                  <p
                    className="text-2xl sm:text-3xl font-bold text-[#07112e]"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                  >
                    5
                  </p>
                  <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#647892]">
                    Integrated Services
                  </p>
                </div>
                <div>
                  <p
                    className="text-2xl sm:text-3xl font-bold text-[#07112e]"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                  >
                    ABHA
                  </p>
                  <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#647892]">
                    ABDM Interoperable
                  </p>
                </div>
                <div>
                  <p
                    className="text-2xl sm:text-3xl font-bold text-[#07112e]"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}
                  >
                    100%
                  </p>
                  <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#647892]">
                    Verified Providers
                  </p>
                </div>
              </div>
            </div>

            {/* Enterprise Architecture Overview Card */}
            <div className="rounded-2xl border border-[#d5e2f0] bg-[#07112e] p-6 sm:p-8 text-white shadow-[0_24px_64px_rgba(7,17,46,0.16)] relative overflow-hidden">
              <div
                className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full"
                style={{ background: 'radial-gradient(circle, rgba(13,148,136,0.28), transparent 70%)' }}
              />
              <div className="relative z-10">
                <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#5eead4]">
                      Unified Care Suite
                    </p>
                    <h2
                      className="mt-1 text-2xl font-semibold text-white"
                      style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    >
                      Clinical &amp; Patient Ecosystem
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-[#c9ddf5]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5eead4]" />
                    Encrypted
                  </span>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      icon: ScanLine,
                      name: 'OejaScan',
                      role: 'DICOM imaging & radiologist second opinions',
                      accent: 'text-[#7dd3fc] bg-[#0047ab]/35 border-[#3b82f6]/30',
                    },
                    {
                      icon: HeartHandshake,
                      name: 'OejaRekha',
                      role: 'Verified hospital companions & visit tracking',
                      accent: 'text-[#5eead4] bg-[#0d9488]/25 border-[#14b8a6]/30',
                    },
                    {
                      icon: FileLock2,
                      name: 'OejaVault',
                      role: 'ABHA-linked records & OTP doctor sharing',
                      accent: 'text-[#93c5fd] bg-[#1e40af]/35 border-[#60a5fa]/30',
                    },
                    {
                      icon: Stethoscope,
                      name: 'Doctor Consultation & AskDoc',
                      role: 'Scheduled specialists & instant video consults',
                      accent: 'text-[#fde68a] bg-[#b45309]/25 border-[#f59e0b]/30',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.name}
                        className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3.5 hover:bg-white/[0.08] transition-colors"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${item.accent}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white">{item.name}</p>
                          <p className="text-xs text-[#b7cae3] truncate">{item.role}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-[#9cb4d4]">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#5eead4]" />
                    India-resident data governance
                  </span>
                  <Link
                    to="/register"
                    className="font-semibold text-white hover:text-[#5eead4] inline-flex items-center gap-1"
                  >
                    Create Account <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── PRODUCTS & SERVICES ── */}
      <section id="products" className="py-20 sm:py-24 bg-[#f7f9fc]">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 lg:px-14">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-12 items-end mb-14">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#0d9488] block mb-3">
                Core Products &amp; Clinical Care
              </span>
              <h2
                className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#07112e] tracking-[-0.025em] leading-[1.08]"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                One connected platform. Five disciplined healthcare services.
              </h2>
            </div>
            <p className="text-base text-[#475b75] leading-relaxed">
              Every module is designed around clinical accuracy, verified identity, and transparent
              patient consent — working seamlessly together from diagnosis to follow-up.
            </p>
          </div>

          {/* Primary 3 Flagship Products */}
          <div className="lp-products-grid grid grid-cols-1 md:grid-cols-3 gap-6">
            {coreProducts.map((card) => {
              const Icon = card.icon;
              const isNavy = card.theme === 'navy';
              return (
                <div
                  key={card.id}
                  data-product={card.id}
                  className={`rounded-2xl p-7 sm:p-8 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 ${
                    isNavy
                      ? 'bg-[#07112e] text-white border border-[#1a2f63] shadow-[0_20px_50px_rgba(7,17,46,0.16)]'
                      : 'bg-white text-[#07112e] border border-[#d5e2f0] shadow-[0_12px_36px_rgba(7,17,46,0.05)] hover:shadow-[0_18px_44px_rgba(7,17,46,0.09)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-6">
                      <span
                        className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                          isNavy
                            ? 'bg-white/10 text-[#5eead4] border border-white/15'
                            : 'bg-[#edf4ff] text-[#0047ab] border border-[#d5e5fa]'
                        }`}
                      >
                        <Icon className="h-6 w-6" />
                      </span>
                      <span
                        className={`text-[11px] font-bold uppercase tracking-[0.12em] ${
                          isNavy ? 'text-[#8fb8f0]' : 'text-[#5b708b]'
                        }`}
                      >
                        {card.eyebrow}
                      </span>
                    </div>

                    <h3
                      className={`text-3xl font-bold tracking-[-0.02em] mb-3 ${
                        isNavy ? 'text-white' : 'text-[#07112e]'
                      }`}
                      style={{ fontFamily: "'Cormorant Garamond', serif" }}
                    >
                      {card.title}
                    </h3>

                    <p
                      className={`text-sm leading-relaxed mb-6 ${
                        isNavy ? 'text-[#c2d4ec]' : 'text-[#475b75]'
                      }`}
                    >
                      {card.desc}
                    </p>

                    <ul className="space-y-2.5 mb-8">
                      {card.highlights.map((item) => (
                        <li
                          key={item}
                          className={`flex items-center gap-2.5 text-xs font-medium ${
                            isNavy ? 'text-[#dce8f8]' : 'text-[#334a6b]'
                          }`}
                        >
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              isNavy ? 'text-[#5eead4]' : 'text-[#0d9488]'
                            }`}
                          />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={card.onClick}
                    className={`inline-flex items-center justify-between w-full rounded-lg px-4 py-3 text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                      isNavy
                        ? 'bg-white text-[#07112e] hover:bg-[#eaf2ff]'
                        : 'bg-[#f4f8fd] text-[#0047ab] border border-[#d5e2f0] hover:bg-[#e8f2ff]'
                    }`}
                  >
                    <span>{card.cta}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Direct Clinical Care Row: Doctor Consultation & AskDoc */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            {clinicalCareServices.map((service) => {
              const Icon = service.icon;
              return (
                <div
                  key={service.id}
                  className="rounded-2xl border border-[#d5e2f0] bg-white p-7 sm:p-8 shadow-[0_10px_32px_rgba(7,17,46,0.04)] hover:shadow-[0_16px_42px_rgba(7,17,46,0.08)] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-6"
                >
                  <div className="flex items-start gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f0fdfa] border border-[#bae6df] text-[#0f766e]">
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0d9488] mb-1">
                        {service.eyebrow}
                      </p>
                      <h3
                        className="text-2xl font-bold text-[#07112e] mb-2"
                        style={{ fontFamily: "'Cormorant Garamond', serif" }}
                      >
                        {service.title}
                      </h3>
                      <p className="text-sm text-[#475b75] leading-relaxed max-w-md">
                        {service.desc}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={service.to}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0047ab] px-5 py-3 text-xs font-bold uppercase tracking-[0.08em] text-white hover:bg-[#003a8c] whitespace-nowrap shrink-0"
                  >
                    {service.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── PLATFORM & ENTERPRISE TRUST ── */}
      <section id="platform" className="py-20 sm:py-24 bg-white border-y border-[#dde7f3]">
        <div className="mx-auto max-w-[1360px] px-5 sm:px-8 lg:px-14">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#0d9488] block mb-3">
                The Platform
              </span>
              <h2
                className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#07112e] tracking-[-0.025em] leading-[1.08] mb-6"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                ABHA-linked. Human-delivered care.
              </h2>
              <p className="text-base text-[#475b75] leading-relaxed mb-8">
                Oeja Swasthsetu combines structured clinical workflows with verified human
                coordination so patients and doctors operate on a single trusted record.
              </p>

              <div className="space-y-5">
                {[
                  {
                    icon: CalendarCheck,
                    title: 'Unified Care & Doctor Consultation',
                    desc: 'Book scheduled appointments or start an AskDoc session with full access to your consented medical history.',
                  },
                  {
                    icon: ScanLine,
                    title: 'OejaScan — Radiology Clinical Review',
                    desc: 'Upload DICOM imaging studies for blind partner radiologist review, structured impressions, and signed reports.',
                  },
                  {
                    icon: UserCheck,
                    title: 'OejaRekha — Verified Hospital Visit Support',
                    desc: 'Approved Helpers support hospital visits with structured booking, upfront pricing, and live step-by-step tracking.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#edf4ff] text-[#0047ab] border border-[#d5e5fa]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-[#07112e] mb-1" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                          {item.title}
                        </h3>
                        <p className="text-sm text-[#475b75] leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Enterprise Governance Panel */}
            <div className="rounded-2xl bg-[#07112e] p-7 sm:p-9 text-white shadow-[0_24px_60px_rgba(7,17,46,0.16)]">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#5eead4] mb-2">
                Security &amp; Clinical Governance
              </p>
              <h3
                className="text-2xl sm:text-3xl font-semibold text-white mb-6"
                style={{ fontFamily: "'Cormorant Garamond', serif" }}
              >
                Built to enterprise healthcare compliance standards
              </h3>

              <div className="divide-y divide-white/10">
                {trustPillars.map((pillar) => (
                  <div key={pillar.title} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2.5 mb-1">
                      <ShieldCheck className="h-4 w-4 text-[#5eead4] shrink-0" />
                      <p className="text-sm font-semibold text-white">{pillar.title}</p>
                    </div>
                    <p className="text-xs text-[#b5c9e3] leading-relaxed pl-6">{pillar.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── ABOUT / MISSION ── */}
      <section id="about" className="py-20 sm:py-24 bg-[#07112e] text-white relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 80% 30%, rgba(0,71,171,0.28) 0%, transparent 60%)',
          }}
        />
        <div className="relative z-10 mx-auto max-w-[1360px] px-5 sm:px-8 lg:px-14">
          <div className="max-w-2xl mb-14">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#5eead4] block mb-3">
              Mission
            </span>
            <h2
              className="text-3xl sm:text-4xl lg:text-5xl font-semibold text-white tracking-[-0.02em] leading-[1.12]"
              style={{ fontFamily: "'Cormorant Garamond', serif" }}
            >
              We care <em className="italic text-[#7dd3fc]">like mother.</em>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
            {missionPillars.map((m) => (
              <div key={m.title} className="border-t border-white/15 pt-6">
                <h3
                  className="text-2xl font-semibold text-white mb-3"
                  style={{ fontFamily: "'Cormorant Garamond', serif" }}
                >
                  {m.title}
                </h3>
                <p className="text-sm text-[#b9cce6] leading-relaxed">{m.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-wrap gap-3.5">
            <Link
              to="/team"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-[#07112e] hover:bg-[#eaf2ff]"
            >
              Meet Our Leadership
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/careers"
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/5 px-6 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-white hover:bg-white/10"
            >
              Join Our Team
            </Link>
          </div>
        </div>
      </section>

      {/* ── BOTTOM CTA ── */}
      <section className="py-20 bg-[#f7f9fc]">
        <div className="mx-auto max-w-2xl px-5 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#0047ab] block mb-3">
            Get Started
          </span>
          <h2
            className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#07112e] tracking-[-0.02em] leading-[1.1] mb-4"
            style={{ fontFamily: "'Cormorant Garamond', serif" }}
          >
            Your health, <em className="italic text-[#0047ab]">your records,</em> always with you.
          </h2>
          <p className="text-base text-[#475b75] leading-relaxed mb-8">
            Book a doctor consultation, upload your scans or health records, or request hospital
            visit support from an approved Helper — all in one secure platform.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3.5">
            <a
              href="#book"
              onClick={handleBookAppointment}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0047ab] px-6 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-[0_10px_28px_rgba(0,71,171,0.2)] hover:bg-[#003a8c]"
            >
              Book Consultation <ArrowRight className="h-4 w-4" />
            </a>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-lg border border-[#c5daf4] bg-white px-6 py-3.5 text-xs font-bold uppercase tracking-[0.08em] text-[#07112e] hover:bg-[#f2f7ff]"
            >
              Create Account
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
