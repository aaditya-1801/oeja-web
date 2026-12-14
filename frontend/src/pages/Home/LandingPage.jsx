import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  ArrowRight,
  FileLock2,
  HeartHandshake,
  MessageCircle,
  ScanLine,
  Stethoscope,
} from 'lucide-react';
import Footer from '../../components/common/Footer';

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated, role } = useSelector((state) => state.auth);

  // Interactive draggable hero card stack (matching oejaswasthsetu.com)
  const [activeCard, setActiveCard] = useState(2);
  const [cardOffsets, setCardOffsets] = useState([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]);
  const [cardZIndices, setCardZIndices] = useState([1, 2, 3]);
  const [draggingCard, setDraggingCard] = useState(null);
  const dragStateRef = useRef({ index: null, startX: 0, startY: 0, origX: 0, origY: 0 });
  const [founderPhotoFailed, setFounderPhotoFailed] = useState(false);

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

  const handleCardPointerDown = (e, index) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);

    setActiveCard(index);
    setDraggingCard(index);
    setCardZIndices((prev) => {
      const nextZ = Math.max(...prev) + 1;
      return prev.map((z, idx) => (idx === index ? nextZ : z));
    });

    dragStateRef.current = {
      index,
      startX: e.clientX,
      startY: e.clientY,
      origX: cardOffsets[index].x,
      origY: cardOffsets[index].y,
    };
  };

  useEffect(() => {
    if (draggingCard === null) return;

    const handlePointerMove = (e) => {
      const { index, startX, startY, origX, origY } = dragStateRef.current;
      if (index === null) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      setCardOffsets((prev) =>
        prev.map((pos, idx) => (idx === index ? { x: origX + dx, y: origY + dy } : pos)),
      );
    };

    const handlePointerUp = () => {
      dragStateRef.current.index = null;
      setDraggingCard(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [draggingCard]);

  const heroCards = [
    {
      icon: ScanLine,
      tag: 'RADIOLOGY SERVICES',
      title: 'OejaScan Second Opinion',
      desc: 'DICOM imaging intake with blind partner radiologist review and digitally signed reports',
      bg: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)',
      rotate: -4,
      pos: { top: 24, right: 24 },
      iconBg: 'rgba(255, 255, 255, 0.12)',
    },
    {
      icon: HeartHandshake,
      tag: 'HUMAN NETWORK',
      title: 'Verified Rekha Helpers',
      desc: 'KYC & police-verified hospital companions guiding patients through every visit',
      bg: 'linear-gradient(135deg, #1b6ca8 0%, #4a7ab5 100%)',
      rotate: 2.5,
      pos: { top: 144, right: 98 },
      iconBg: 'rgba(255, 255, 255, 0.15)',
    },
    {
      icon: FileLock2,
      tag: 'HEALTHTECH PLATFORM',
      title: 'ABHA-Linked Records',
      desc: 'Patients, doctors, scans & OejaVault — one connected clinical system',
      bg: 'linear-gradient(135deg, #0d9488 0%, #1db3a4 100%)',
      rotate: -1.5,
      pos: { top: 262, right: 18 },
      iconBg: 'rgba(255, 255, 255, 0.16)',
    },
  ];

  const problemPoints = [
    'Patients pay to find the right hospital, with no guarantee of quality or outcome',
    'Queue jumping and report collection depend entirely on knowing the right people',
    'MRI and scan reports take days in cities with a critical shortage of radiologists',
    'No safe, verified channel exists for structured hospital navigation assistance',
    'Those with the least means pay the most to navigate a system built against them',
  ];

  const flagshipProducts = [
    {
      id: 'OejaVault',
      title: 'OejaVault',
      desc: 'An encrypted longitudinal health cabinet with ABHA/ABDM integration, family delegation, OTP-protected doctor sharing, and immutable audit logs.',
      icon: FileLock2,
      cta: 'Open OejaVault',
      onClick: () => handleServiceCta('/patient/vault', '/login'),
      style: {
        background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)',
        color: '#ffffff',
        border: 'none',
      },
      descColor: 'rgba(200, 223, 244, 0.84)',
      iconStyle: { background: 'rgba(255,255,255,0.12)', color: '#5eead4' },
      btnStyle: {
        background: 'rgba(255,255,255,0.1)',
        color: '#ffffff',
        border: '1px solid rgba(255,255,255,0.2)',
      },
      watermark: 'rgba(255,255,255,0.05)',
    },
    {
      id: 'OejaScan',
      title: 'OejaScan',
      desc: 'Structured DICOM imaging intake for X-Rays, CT scans, and MRIs with de-identified blind specialist reading and digitally signed clinical second opinions.',
      icon: ScanLine,
      cta: 'Launch OejaScan',
      onClick: () => handleServiceCta('/scan', '/login'),
      style: {
        background: 'linear-gradient(135deg, #0047ab 0%, #1b6ca8 100%)',
        color: '#ffffff',
        border: 'none',
      },
      descColor: 'rgba(230, 242, 255, 0.88)',
      iconStyle: { background: 'rgba(255,255,255,0.14)', color: '#ffffff' },
      btnStyle: {
        background: 'rgba(255,255,255,0.12)',
        color: '#ffffff',
        border: '1px solid rgba(255,255,255,0.24)',
      },
      watermark: 'rgba(255,255,255,0.06)',
    },
    {
      id: 'OejaRekha',
      title: 'OejaRekha',
      desc: 'Verified hospital companions for OPD queues, diagnostics coordination, and visit tracking — structured, auditable, and dignified for families everywhere.',
      icon: HeartHandshake,
      cta: 'Book Rekha Helper',
      onClick: () => handleServiceCta('/patient/rekha/book', '/login'),
      style: {
        background: 'linear-gradient(135deg, #ffffff 0%, #f0f6fc 100%)',
        color: '#071228',
        border: '1.5px solid #c2d6ec',
        borderLeft: '4px solid #0d9488',
      },
      descColor: '#3d5070',
      iconStyle: { background: 'rgba(13,148,136,0.12)', color: '#0d9488' },
      btnStyle: {
        background: '#eaf3fb',
        color: '#0047ab',
        border: '1px solid #c2d6ec',
      },
      watermark: 'rgba(13,148,136,0.07)',
    },
  ];

  const clinicalCareServices = [
    {
      id: 'DoctorConsultation',
      eyebrow: 'Scheduled Clinical Care',
      title: 'Doctor Consultation',
      desc: 'Book verified specialists with structured appointment schedules, longitudinal records access, and digital prescriptions.',
      icon: Stethoscope,
      cta: 'Book Consultation',
      to: isAuthenticated && role === 'Patient' ? '/patient/appointments/book' : '/login',
    },
    {
      id: 'AskDoc',
      eyebrow: 'Instant Medical Guidance',
      title: 'AskDoc Instant Consult',
      desc: 'Connect with an online doctor in minutes through our guided OTP verification, transparent checkout, and direct video room.',
      icon: MessageCircle,
      cta: 'Start AskDoc',
      to: '/askdoc',
    },
  ];

  const platformSteps = [
    {
      num: '1',
      bg: '#07112e',
      title: 'OejaVault & ABHA Health Records',
      desc: 'Connects patients and doctors with government-linked ABHA health records, family delegation, and OTP-gated sharing in one unified vault.',
    },
    {
      num: '2',
      bg: '#1a3a8f',
      title: 'OejaScan — Radiology Clinical Review',
      desc: 'Structured DICOM imaging intake, blind partner radiologist reading desk, and signed second-opinion reports with complete DPDP auditability.',
    },
    {
      num: '3',
      bg: '#0d9488',
      title: 'OejaRekha Hospital Companion Network',
      desc: 'Approved Helpers support hospital visits with upfront pricing, auditable in-app messaging, and live step-by-step tracking.',
    },
    {
      num: '4',
      bg: '#0047ab',
      title: 'Doctor Consultation & AskDoc Access',
      desc: 'Both scheduled specialist appointments and instant AskDoc consultations backed by verified medical registration and clinical governance.',
    },
  ];

  const platformArchitectureRows = [
    {
      name: 'OejaVault + ABHA Integration',
      bar: 92,
      dot: '#14b8a8',
      badge: 'Active',
      badgeBg: 'rgba(13, 148, 136, 0.2)',
      badgeColor: '#5eead4',
    },
    {
      name: 'OejaScan — Radiology Second Opinion',
      bar: 88,
      dot: '#14b8a8',
      badge: 'Active',
      badgeBg: 'rgba(13, 148, 136, 0.2)',
      badgeColor: '#5eead4',
    },
    {
      name: 'OejaRekha — Hospital Companion Network',
      bar: 86,
      dot: '#14b8a8',
      badge: 'Active',
      badgeBg: 'rgba(13, 148, 136, 0.2)',
      badgeColor: '#5eead4',
    },
    {
      name: 'Doctor Consultation & AskDoc Instant',
      bar: 90,
      dot: '#dfc06e',
      badge: 'Verified Care',
      badgeBg: 'rgba(201, 168, 76, 0.2)',
      badgeColor: '#dfc06e',
    },
    {
      name: 'DPDP 2023 & India Data Governance',
      bar: 95,
      dot: '#5da0d0',
      badge: 'Enforced',
      badgeBg: 'rgba(93, 160, 208, 0.18)',
      badgeColor: '#c8dff4',
    },
  ];

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", color: '#071228', overflowX: 'hidden' }}>
      <style>{`
        .lp-hero-grid {
          display: grid;
          grid-template-columns: 1.05fr 0.95fr;
          align-items: center;
          min-height: calc(100vh - 74px);
          max-width: 1400px;
          margin: 0 auto;
          padding: 40px 6vw 56px;
          gap: 32px;
        }
        .lp-card-scene {
          position: relative;
          width: 440px;
          height: 490px;
          margin: 0 auto;
        }
        .lp-hcard {
          position: absolute;
          width: 310px;
          border-radius: 18px;
          padding: 22px 24px 20px;
          color: #ffffff;
          box-shadow: 0 14px 44px rgba(7, 17, 46, 0.22);
          cursor: grab;
          user-select: none;
          -webkit-user-select: none;
          touch-action: none;
          will-change: transform;
        }
        .lp-product-card {
          position: relative;
          overflow: hidden;
          border-radius: 18px;
          padding: 34px 30px 28px;
          box-shadow: 0 8px 40px rgba(11, 26, 63, 0.1);
          transition: transform 0.25s ease, box-shadow 0.25s ease;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          min-height: 320px;
        }
        .lp-product-card:hover {
          transform: translateY(-5px);
          box-shadow: 0 16px 48px rgba(11, 26, 63, 0.16);
        }
        .lp-btn-white:hover {
          background: #eaf3fb !important;
          transform: translateY(-2px);
        }
        .lp-btn-ghost:hover {
          background: rgba(255, 255, 255, 0.12) !important;
          border-color: rgba(255, 255, 255, 0.55) !important;
        }
        @media (max-width: 1024px) {
          .lp-hero-grid { grid-template-columns: 1fr !important; min-height: auto !important; padding-top: 44px !important; }
          .lp-hero-visual { display: none !important; }
          .lp-statbar-grid { grid-template-columns: repeat(2, 1fr) !important; gap: 24px !important; }
          .lp-two-col { grid-template-columns: 1fr !important; gap: 36px !important; }
          .lp-products-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

      {/* ── 1. HERO (Exact oejaswasthsetu.com Grid & Floating Draggable Stack) ── */}
      <section className="oeja-grid-surface" style={{ position: 'relative', overflow: 'hidden' }}>
        <div className="lp-hero-grid">
          <div style={{ position: 'relative', zIndex: 2 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 14px',
                borderRadius: 20,
                border: '1px solid #c2d6ec',
                background: 'rgba(234, 243, 251, 0.85)',
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.13em',
                textTransform: 'uppercase',
                color: '#0047ab',
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: '#0d9488',
                  animation: 'oejaPulseRing 2.4s ease-in-out infinite',
                }}
              />
              HealthTech R&amp;D · India
            </div>

            <h1
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 'clamp(2.7rem, 4.6vw, 4.3rem)',
                fontWeight: 700,
                lineHeight: 1.12,
                letterSpacing: '-0.03em',
                color: '#071228',
                margin: '0 0 22px',
                maxWidth: 640,
              }}
            >
              Building the{' '}
              <em style={{ fontStyle: 'italic', color: '#0047ab' }}>infrastructure</em>
              <br />
              India&apos;s healthcare system
              <br />
              is missing
            </h1>

            <p
              style={{
                fontSize: '1.02rem',
                fontWeight: 400,
                lineHeight: 1.78,
                color: '#3d5070',
                maxWidth: 520,
                margin: '0 0 32px',
              }}
            >
              We are building the trust layer: radiology second opinions, verified hospital
              companions, ABHA-linked health records, and direct doctor consultations for every
              Indian patient.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <Link to="/research" className="oeja-btn-primary">
                Explore Our Work
              </Link>
              <Link
                to="/askdoc"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '13px 22px',
                  borderRadius: 5,
                  background: '#ffffff',
                  border: '1px solid #c2d6ec',
                  color: '#0047ab',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                <MessageCircle size={15} color="#0d9488" />
                AskDoc Instant Consult
              </Link>
              <a
                href="#book"
                onClick={handleBookAppointment}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '13px 16px',
                  color: '#12345f',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Book Consultation <ArrowRight size={14} />
              </a>
            </div>
          </div>

          {/* Right: Interactive Draggable 3-Card Stack */}
          <div className="lp-hero-visual" style={{ position: 'relative', zIndex: 2 }}>
            <div className="lp-card-scene">
              {heroCards.map((card, i) => {
                const Icon = card.icon;
                const isActive = i === activeCard;
                const isDragging = i === draggingCard;
                const offset = cardOffsets[i];
                return (
                  <div
                    key={card.tag}
                    className="lp-hcard"
                    onPointerDown={(e) => handleCardPointerDown(e, i)}
                    style={{
                      top: card.pos.top,
                      right: card.pos.right,
                      background: card.bg,
                      cursor: isDragging ? 'grabbing' : 'grab',
                      zIndex: cardZIndices[i],
                      transform: `translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${card.rotate}deg) scale(${
                        isDragging ? 1.03 : isActive ? 1.01 : 1
                      })`,
                      transition: isDragging
                        ? 'none'
                        : 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease',
                      boxShadow: isDragging
                        ? '0 28px 72px rgba(7, 17, 46, 0.34)'
                        : '0 14px 44px rgba(7, 17, 46, 0.22)',
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: card.iconBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 14,
                      }}
                    >
                      <Icon size={18} color="#ffffff" />
                    </div>
                    <div
                      style={{
                        fontSize: '0.62rem',
                        fontWeight: 700,
                        letterSpacing: '0.14em',
                        textTransform: 'uppercase',
                        color: 'rgba(255, 255, 255, 0.72)',
                        marginBottom: 8,
                      }}
                    >
                      {card.tag}
                    </div>
                    <div
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: '1.55rem',
                        fontWeight: 700,
                        lineHeight: 1.15,
                        marginBottom: 8,
                      }}
                    >
                      {card.title}
                    </div>
                    <p
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 300,
                        lineHeight: 1.6,
                        color: 'rgba(255, 255, 255, 0.84)',
                        margin: 0,
                      }}
                    >
                      {card.desc}
                    </p>
                  </div>
                );
              })}

              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 6,
                  textAlign: 'center',
                  fontSize: '0.72rem',
                  color: '#4a7ab5',
                  letterSpacing: '0.06em',
                  pointerEvents: 'none',
                }}
              >
                ✦ drag cards to explore
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. STATBAR (Exact navy → royal → cobalt gradient with gold numbers) ── */}
      <div
        id="statbar"
        style={{
          background: 'linear-gradient(90deg, #07112e 0%, #1a3a8f 50%, #0047ab 100%)',
          padding: '32px 6vw',
        }}
      >
        <div
          className="lp-statbar-grid"
          style={{
            maxWidth: 1360,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 24,
            textAlign: 'center',
          }}
        >
          {[
            { num: '5', label: 'Integrated Care Services' },
            { num: '10', label: 'Core Team Members' },
            { num: 'Pan India', label: 'Target Coverage' },
            { num: 'R&D First', label: 'Built to Last, Not to Exit' },
          ].map((s) => (
            <div key={s.label}>
              <div
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: '2.1rem',
                  fontWeight: 700,
                  color: '#dfc06e',
                  lineHeight: 1.1,
                  marginBottom: 6,
                }}
              >
                {s.num}
              </div>
              <div
                style={{
                  fontSize: '0.66rem',
                  fontWeight: 600,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'rgba(200, 223, 244, 0.72)',
                }}
              >
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── 3. PROBLEM SECTION (Dark Navy Gradient) ── */}
      <section
        style={{
          background: 'linear-gradient(135deg, #07112e 0%, #0e2255 60%, #162d6e 100%)',
          padding: '84px 6vw',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'radial-gradient(ellipse at 85% 20%, rgba(13, 148, 136, 0.14), transparent 55%)',
          }}
        />
        <div style={{ position: 'relative', zIndex: 1, maxWidth: 1360, margin: '0 auto' }}>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: 'rgba(200, 223, 244, 0.55)',
              display: 'block',
              marginBottom: 18,
            }}
          >
            The Problem We&apos;re Solving
          </span>

          <h2
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: 'clamp(2rem, 3.4vw, 3.3rem)',
              fontWeight: 700,
              color: '#ffffff',
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
              maxWidth: 680,
              margin: '0 0 54px',
            }}
          >
            Every day, patients pay to navigate a system that was never designed for them.
          </h2>

          <div
            className="lp-two-col"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '40px 7vw',
              alignItems: 'start',
            }}
          >
            <div style={{ borderLeft: '3px solid #0d9488', paddingLeft: 26 }}>
              <p
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontStyle: 'italic',
                  fontSize: '1.35rem',
                  fontWeight: 400,
                  color: 'rgba(200, 223, 244, 0.85)',
                  lineHeight: 1.75,
                  margin: 0,
                }}
              >
                &ldquo;This informal economy already exists — touts, middlemen, strangers helping
                strangers. We are making it safe, structured, and dignified.&rdquo;
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {problemPoints.map((point) => (
                <div key={point} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                  <span style={{ color: '#14b8a8', fontSize: '1rem', flexShrink: 0 }}>→</span>
                  <span
                    style={{
                      fontSize: '0.94rem',
                      fontWeight: 400,
                      lineHeight: 1.6,
                      color: 'rgba(200, 223, 244, 0.88)',
                    }}
                  >
                    {point}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── 4. PRODUCTS & CLINICAL CARE SECTION (#products, --mist background) ── */}
      <section
        id="products"
        style={{
          background: '#eaf3fb',
          borderTop: '2px solid #c2d6ec',
          padding: '88px 6vw',
        }}
      >
        <div style={{ maxWidth: 1360, margin: '0 auto' }}>
          <div
            className="lp-two-col"
            style={{
              display: 'grid',
              gridTemplateColumns: '1.1fr 0.9fr',
              gap: '24px 64px',
              alignItems: 'end',
              marginBottom: 52,
            }}
          >
            <div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: '#0d9488',
                  display: 'block',
                  marginBottom: 14,
                }}
              >
                Our Core Products &amp; Care
              </span>
              <h2
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: 'clamp(2rem, 3.2vw, 3rem)',
                  fontWeight: 700,
                  color: '#071228',
                  lineHeight: 1.12,
                  margin: 0,
                }}
              >
                One integrated platform. Three powerful layers.
              </h2>
            </div>

            <p
              style={{
                fontSize: '0.96rem',
                fontWeight: 400,
                color: '#3d5070',
                lineHeight: 1.75,
                margin: 0,
              }}
            >
              Research-first by design, DPDP-aligned, and built around five cohesive services —
              OejaVault, OejaScan, OejaRekha, Doctor Consultation, and AskDoc — prioritizing
              clinical infrastructure over quick growth.
            </p>
          </div>

          {/* 3 Flagship Product Cards matching oejaswasthsetu.com */}
          <div
            className="lp-products-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 24,
            }}
          >
            {flagshipProducts.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.id}
                  data-product={card.id}
                  className="lp-product-card"
                  style={card.style}
                >
                  <div
                    style={{
                      position: 'absolute',
                      width: 170,
                      height: 170,
                      borderRadius: '50%',
                      right: -45,
                      bottom: -55,
                      background: card.watermark,
                      pointerEvents: 'none',
                    }}
                  />

                  <div style={{ position: 'relative', zIndex: 1 }}>
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 24,
                        ...card.iconStyle,
                      }}
                    >
                      <Icon size={22} />
                    </div>

                    <h3
                      style={{
                        fontFamily: "'Cormorant Garamond', serif",
                        fontSize: '1.9rem',
                        fontWeight: 700,
                        margin: '0 0 14px',
                        color: card.style.color,
                      }}
                    >
                      {card.title}
                    </h3>

                    <p
                      style={{
                        fontSize: '0.9rem',
                        fontWeight: 300,
                        lineHeight: 1.75,
                        color: card.descColor,
                        margin: '0 0 28px',
                      }}
                    >
                      {card.desc}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={card.onClick}
                    style={{
                      position: 'relative',
                      zIndex: 1,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '11px 16px',
                      borderRadius: 6,
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                      ...card.btnStyle,
                    }}
                  >
                    <span>{card.cta}</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Direct Clinical Care Strip: Doctor Consultation & AskDoc */}
          <div
            className="lp-two-col"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 24,
              marginTop: 24,
            }}
          >
            {clinicalCareServices.map((service) => {
              const Icon = service.icon;
              return (
                <div
                  key={service.id}
                  style={{
                    background: '#ffffff',
                    borderRadius: 18,
                    border: '1px solid #c2d6ec',
                    padding: '28px 30px',
                    boxShadow: '0 8px 32px rgba(11, 26, 63, 0.06)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 20,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flex: '1 1 260px' }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(13, 148, 136, 0.1)',
                        border: '1px solid rgba(13, 148, 136, 0.25)',
                        color: '#0d9488',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={20} />
                    </div>
                    <div>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          letterSpacing: '0.13em',
                          textTransform: 'uppercase',
                          color: '#0d9488',
                          display: 'block',
                          marginBottom: 4,
                        }}
                      >
                        {service.eyebrow}
                      </span>
                      <h3
                        style={{
                          fontFamily: "'Cormorant Garamond', serif",
                          fontSize: '1.6rem',
                          fontWeight: 700,
                          color: '#071228',
                          margin: '0 0 6px',
                        }}
                      >
                        {service.title}
                      </h3>
                      <p style={{ fontSize: '0.88rem', color: '#3d5070', lineHeight: 1.65, margin: 0 }}>
                        {service.desc}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={service.to}
                    className="oeja-btn-primary"
                    style={{ padding: '11px 20px', fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}
                  >
                    {service.cta} <ArrowRight size={14} />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 5. PLATFORM SECTION (#platform, --white background) ── */}
      <section id="platform" style={{ background: '#ffffff', padding: '88px 6vw' }}>
        <div style={{ maxWidth: 1360, margin: '0 auto' }}>
          <div style={{ marginBottom: 52 }}>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: '#0d9488',
                display: 'block',
                marginBottom: 14,
              }}
            >
              The Platform
            </span>
            <h2
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 'clamp(2rem, 3.2vw, 3rem)',
                fontWeight: 700,
                color: '#071228',
                lineHeight: 1.15,
                margin: 0,
              }}
            >
              ABHA-linked. Clinical review. Human-delivered.
            </h2>
          </div>

          <div
            className="lp-two-col"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '48px 6vw',
              alignItems: 'center',
            }}
          >
            {/* Left — 4 numbered step rows matching oejaswasthsetu.com */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
              {platformSteps.map((step) => (
                <div key={step.num} style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: step.bg,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      marginTop: 2,
                    }}
                  >
                    {step.num}
                  </div>
                  <div>
                    <h3
                      style={{
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: '0.98rem',
                        fontWeight: 700,
                        color: '#071228',
                        margin: '0 0 6px',
                      }}
                    >
                      {step.title}
                    </h3>
                    <p
                      style={{
                        fontSize: '0.88rem',
                        fontWeight: 400,
                        color: '#3d5070',
                        lineHeight: 1.7,
                        margin: 0,
                      }}
                    >
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Right — Dark Navy Platform Status Card matching oejaswasthsetu.com */}
            <div
              style={{
                background: 'linear-gradient(155deg, #07112e 0%, #0e2152 100%)',
                borderRadius: 18,
                padding: '34px 30px',
                boxShadow: '0 16px 48px rgba(7, 17, 46, 0.2)',
              }}
            >
              <span
                style={{
                  fontSize: '0.64rem',
                  fontWeight: 700,
                  letterSpacing: '0.15em',
                  textTransform: 'uppercase',
                  color: 'rgba(200, 223, 244, 0.5)',
                  display: 'block',
                  marginBottom: 22,
                }}
              >
                Platform Status
              </span>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {platformArchitectureRows.map((row) => (
                  <div key={row.name}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        marginBottom: 8,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: row.dot,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: '0.86rem',
                            fontWeight: 400,
                            color: '#e5f0fb',
                          }}
                        >
                          {row.name}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: '0.6rem',
                          fontWeight: 700,
                          letterSpacing: '0.1em',
                          textTransform: 'uppercase',
                          padding: '4px 10px',
                          borderRadius: 20,
                          background: row.badgeBg,
                          color: row.badgeColor,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {row.badge}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 3,
                        borderRadius: 2,
                        background: 'rgba(255, 255, 255, 0.08)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${row.bar}%`,
                          background: row.dot,
                          borderRadius: 2,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. FOUNDER SECTION (#founder, exact oejaswasthsetu.com gold-accented card) ── */}
      <section id="founder" style={{ background: '#eaf3fb', padding: '88px 6vw' }}>
        <div
          className="lp-two-col"
          style={{
            maxWidth: 1360,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '48px 70px',
            alignItems: 'center',
          }}
        >
          <div>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: '#0d9488',
                display: 'block',
                marginBottom: 14,
              }}
            >
              From the Founder
            </span>
            <h2
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 'clamp(2rem, 3.2vw, 3rem)',
                fontWeight: 700,
                color: '#071228',
                lineHeight: 1.14,
                margin: '0 0 24px',
              }}
            >
              Research before revenue.
              <br />
              Infrastructure before growth.
            </h2>
            <p
              style={{
                fontSize: '0.96rem',
                color: '#3d5070',
                lineHeight: 1.8,
                margin: '0 0 18px',
              }}
            >
              Oeja Swasthsetu was founded by Rohit Raghav with the conviction that India&apos;s
              healthcare crisis is not a technology problem — it is a trust and access problem. The
              solution is not just an app. It is infrastructure.
            </p>
            <p
              style={{
                fontSize: '0.96rem',
                color: '#3d5070',
                lineHeight: 1.8,
                margin: 0,
              }}
            >
              Registered in Uttarakhand, backed by a research-first philosophy, and growing a team
              that believes in solving the problem completely, not quickly.
            </p>
          </div>

          <div
            style={{
              background: '#ffffff',
              borderRadius: 18,
              border: '1px solid #c2d6ec',
              borderLeft: '4px solid #c9a84c',
              boxShadow: '0 8px 40px rgba(11, 26, 63, 0.13)',
              padding: '44px 36px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 128,
                height: 128,
                borderRadius: '50%',
                border: '3px solid #d4af37',
                margin: '0 auto 22px',
                overflow: 'hidden',
                background: 'linear-gradient(135deg, #0047ab, #1b6ca8)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {!founderPhotoFailed ? (
                <img
                  src="/assets/team/rohit-raghav.jpg"
                  alt="Rohit Raghav"
                  onError={() => setFounderPhotoFailed(true)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <span
                  style={{
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: '2.2rem',
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  RR
                </span>
              )}
            </div>

            <div
              style={{
                fontFamily: "'DM Sans', sans-serif",
                fontSize: '1.45rem',
                fontWeight: 700,
                color: '#071228',
                marginBottom: 6,
              }}
            >
              Rohit Raghav
            </div>
            <div
              style={{
                fontSize: '0.88rem',
                fontWeight: 500,
                color: '#3d5070',
                marginBottom: 4,
              }}
            >
              Founder &amp; CEO
            </div>
            <div style={{ fontSize: '0.82rem', color: '#6b7f99' }}>
              Research Scholar, Delhi Technological University
            </div>
          </div>
        </div>
      </section>

      {/* ── 7. MISSION & CTA SECTION (#mission, navy → royal → cobalt gradient) ── */}
      <section
        id="mission"
        style={{
          background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 45%, #0047ab 100%)',
          padding: '104px 6vw',
          textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: 820, margin: '0 auto' }}>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.15em',
              textTransform: 'uppercase',
              color: 'rgba(200, 223, 244, 0.65)',
              display: 'block',
              marginBottom: 18,
            }}
          >
            Our Mission
          </span>

          <h2
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: 'clamp(2.1rem, 3.8vw, 3.4rem)',
              fontWeight: 700,
              color: '#ffffff',
              lineHeight: 1.15,
              margin: '0 0 28px',
            }}
          >
            Building the infrastructure layer India&apos;s broken healthcare system is missing.
          </h2>

          <p
            style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontStyle: 'italic',
              fontSize: 'clamp(1.3rem, 2.2vw, 1.8rem)',
              fontWeight: 400,
              color: 'rgba(200, 223, 244, 0.88)',
              lineHeight: 1.55,
              margin: '0 auto 40px',
              maxWidth: 660,
            }}
          >
            &ldquo;One verified companion, one signed scan, one protected health record at a
            time.&rdquo;
          </p>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <a
              href="#book"
              onClick={handleBookAppointment}
              className="lp-btn-white"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '13px 28px',
                borderRadius: 5,
                background: '#ffffff',
                color: '#07112e',
                fontSize: '0.84rem',
                fontWeight: 600,
                textDecoration: 'none',
                transition: 'all 0.2s',
              }}
            >
              Book Consultation <ArrowRight size={15} />
            </a>
            <Link
              to="/askdoc"
              className="lp-btn-ghost"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '13px 28px',
                borderRadius: 5,
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                color: '#ffffff',
                fontSize: '0.84rem',
                fontWeight: 500,
                textDecoration: 'none',
                transition: 'all 0.2s',
              }}
            >
              Consult via AskDoc
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
