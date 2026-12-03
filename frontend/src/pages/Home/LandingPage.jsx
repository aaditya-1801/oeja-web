import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import Footer from '../../components/common/Footer';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';

export default function LandingPage() {
  const [activeCard, setActiveCard] = useState(0);
  const [cardOffsets, setCardOffsets] = useState([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ]);
  const [cardZIndices, setCardZIndices] = useState([1, 2, 3]);
  const [draggingCard, setDraggingCard] = useState(null);
  const dragStateRef = useRef({ index: null, startX: 0, startY: 0, origX: 0, origY: 0 });
  const navigate = useNavigate();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);

  const handleBookAppointment = (e) => {
    e.preventDefault();
    if (isAuthenticated) {
      navigate('/patient/appointments/book');
    } else {
      navigate('/login');
    }
  };

  useEffect(() => {
    const els = document.querySelectorAll('.sr');
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('sr-in'); io.unobserve(e.target); } });
    }, { threshold: 0.1 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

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
        prev.map((pos, idx) => (idx === index ? { x: origX + dx, y: origY + dy } : pos))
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
    { emoji: '🤖', tag: 'ARTIFICIAL INTELLIGENCE', title: 'Screening & Triage System & Routing', desc: 'AI-powered multi-disease detection and symptom routing', bg: 'linear-gradient(145deg,#081a52,#0d2d89)' },
    { emoji: '🤝', tag: 'HUMAN NETWORK', title: 'Verified Care Volunteers', desc: 'Police-verified, background-checked caregivers across India', bg: 'linear-gradient(145deg,#1565c0,#0d47a1)' },
    { emoji: '📋', tag: 'HEALTHTECH PLATFORM', title: 'ABHA-Linked Records', desc: 'Patients, doctors, hospitals — one connected system', bg: 'linear-gradient(145deg,#18a999,#0d9488)' },
  ];

  const products = [
    { num: '01', name: 'OejaSymp', sub: 'AI Screening & Triage', desc: 'Multi-language symptom analysis that routes patients to the right department using NLP trained on Indian healthcare data.', color: '#0047ab' },
    { num: '02', name: 'OejaScan', sub: 'Medical Imaging AI', desc: 'Deep learning models for brain tumour detection, chest X-ray analysis, and retinal screening with explainable Grad-CAM outputs.', color: '#0d9488' },
    { num: '03', name: 'OejaRekha', sub: 'Verified Volunteer Network', desc: 'Police-verified care volunteers matched to patients in need. Bridging the last mile between healthcare and underserved communities.', color: '#7c3aed' },
    { num: '04', name: 'OejaVault', sub: 'ABHA Health Records', desc: 'Patient-controlled, ABHA-linked health records accessible by any authorised provider. One record, lifetime continuity.', color: '#c9a84c' },
  ];

  const mission = [
    { title: 'The Problem', body: 'India has 0.7 doctors per 1,000 people. 65% of the population lives in rural areas with no reliable path to diagnosis, records, or verified care.' },
    { title: 'Our Approach', body: 'We are not building another health app. We are building the trust layer — AI triage, verified human networks, and seamless records for every Indian patient.' },
    { title: 'The Vision', body: 'A future where geography and income are no longer barriers to accurate diagnosis, timely care, and a lifetime of health continuity.' },
  ];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;400;500;600;700&family=DM+Sans:wght@300;400;500;700&display=swap');
        .lp { font-family:'DM Sans',sans-serif; background:#edf3f8; color:#0a1628; overflow-x:hidden; }
        .lp * { box-sizing:border-box; }
        .sr { opacity:1; transform:translateY(0); transition:opacity .65s ease, transform .65s ease; }
        .sr.sr-in { opacity:1; transform:translateY(0); }
        .sr.d1 { transition-delay:.1s; }
        .sr.d2 { transition-delay:.22s; }
        .sr.d3 { transition-delay:.34s; }
        .sr.d4 { transition-delay:.46s; }
        .oeja-hero {
          display: grid;
          grid-template-columns: 1.1fr 0.9fr;
          min-height: calc(100vh - 74px);
          position: relative;
          background: rgba(228, 237, 249, 0.94);
          padding-top: 40px;
        }
        .oeja-hero::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image: linear-gradient(rgba(0,71,171,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(0,71,171,0.03) 1px, transparent 1px);
          background-size: 52px 52px;
        }
        .oeja-copy {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          justify-content: center;
          padding: 0 4.8vw 80px 6vw;
        }
        .oeja-tag {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          align-self: flex-start;
          padding: 7px 14px;
          border-radius: 18px;
          border: 1px solid rgba(0,71,171,0.18);
          background: rgba(0,71,171,0.05);
          font-size: .68rem;
          font-weight: 700;
          letter-spacing: .12em;
          text-transform: uppercase;
          color: #0047ab;
          margin-bottom: 28px;
        }
        .oeja-tag-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #20c3aa;
          box-shadow: 0 0 0 6px rgba(32,195,170,0.12);
        }
        .oeja-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: clamp(4.2rem, 5.8vw, 8rem);
          font-weight: 700;
          line-height: 0.86;
          letter-spacing: -0.055em;
          color: #0a1628;
          margin: 0 0 22px;
          max-width: 760px;
        }
        .oeja-title .oeja-accent {
          font-style: italic;
          color: #1957c9;
        }
        .oeja-subtext {
          max-width: 560px;
          font-size: 1.08rem;
          font-weight: 300;
          line-height: 1.8;
          color: #5b6b82;
          margin: 0 0 36px;
        }
        .oeja-btn-solid {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 215px;
          padding: 16px 26px;
          border-radius: 13px;
          background: linear-gradient(135deg, #0057d9, #0047ab);
          color: #fff;
          text-decoration: none;
          font-size: .76rem;
          font-weight: 700;
          letter-spacing: .09em;
          text-transform: uppercase;
          box-shadow: 0 12px 32px rgba(0,71,171,0.16);
        }
        .oeja-btn-solid:hover {
          transform: translateY(-2px);
          box-shadow: 0 18px 42px rgba(0,71,171,0.22);
        }
        .lp-btn-solid {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 15px 26px;
          border-radius: 13px;
          background: linear-gradient(135deg, #0057d9, #0047ab);
          color: #fff;
          text-decoration: none;
          font-size: .76rem;
          font-weight: 700;
          letter-spacing: .09em;
          text-transform: uppercase;
          box-shadow: 0 12px 32px rgba(0,71,171,0.18);
          transition: transform .2s ease, box-shadow .2s ease, background .2s ease;
        }
        .lp-btn-solid:hover {
          transform: translateY(-2px);
          box-shadow: 0 18px 42px rgba(0,71,171,0.26);
        }
        .lp-btn-ghost {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 15px 26px;
          border-radius: 13px;
          background: #edf4ff;
          color: #0047ab;
          border: 1px solid rgba(0,71,171,0.18);
          text-decoration: none;
          font-size: .76rem;
          font-weight: 700;
          letter-spacing: .09em;
          text-transform: uppercase;
          transition: transform .2s ease, background .2s ease, border-color .2s ease;
        }
        .lp-btn-ghost:hover {
          transform: translateY(-2px);
          background: #e1edff;
          border-color: rgba(0,71,171,0.34);
        }
        .lp-btn-ghost-dark:hover {
          background: rgba(255,255,255,0.12) !important;
          border-color: rgba(125,211,252,0.55) !important;
        }
        .oeja-card-stack {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          padding-right: 5vw;
        }
        .oeja-card-scene {
          position: relative;
          width: 400px;
          height: 500px;
        }
        .lp-hero-card {
          position: absolute;
          width: 302px;
          min-height: 210px;
          border-radius: 20px 20px 22px 22px;
          padding: 22px 22px 20px;
          color: #fff;
          box-shadow: 0 16px 52px rgba(10,22,40,.2);
          cursor: grab;
          user-select: none;
          -webkit-user-select: none;
          touch-action: none;
          backdrop-filter: blur(8px);
          will-change: transform;
        }
        .lp-hero-card:nth-child(1) { top: 18px; right: 32px; }
        .lp-hero-card:nth-child(2) { top: 130px; right: 118px; }
        .lp-hero-card:nth-child(3) { top: 230px; right: 26px; }
        .lp-hero-card .card-emoji {
          font-size: 1.5rem;
          margin-bottom: 12px;
        }
        .lp-hero-card .card-label {
          font-size: .62rem;
          font-weight: 700;
          letter-spacing: .14em;
          text-transform: uppercase;
          color: rgba(255,255,255,.56);
          margin-bottom: 12px;
        }
        .lp-hero-card .card-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.8rem;
          line-height: 1;
          font-weight: 600;
          margin-bottom: 10px;
        }
        .lp-hero-card .card-copy {
          font-size: .76rem;
          font-weight: 300;
          line-height: 1.7;
          opacity: .78;
        }
        .lp-card-hint {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          font-size: .7rem;
          color: #687f96;
          letter-spacing: .06em;
          text-transform: lowercase;
          font-weight: 500;
          pointer-events: none;
        }
        .lp-product-card { background:#fff; padding:36px 32px; border-bottom:1px solid #d4e2ef; border-right:1px solid #d4e2ef; transition:background .2s; }
        .lp-product-card:hover { background:#f5f9fd; }
        @media(max-width:860px) {
          .lp-hero-side { display:none !important; }
          .oeja-hero { grid-template-columns: 1fr; min-height: auto; }
          .oeja-copy { padding: 90px 6vw 30px; }
          .lp-products-grid { grid-template-columns:1fr !important; }
          .lp-platform-grid { grid-template-columns:1fr !important; }
          .lp-stats-grid { grid-template-columns:repeat(2,1fr) !important; }
          .lp-mission-grid { grid-template-columns:1fr !important; }
        }
      `}</style>

      <div className="lp">
        <section className="oeja-hero">
          <div className="oeja-copy">
            <div className="oeja-tag">
              <span className="oeja-tag-dot" />
              Healthtech R&D · India
            </div>

            <h1 className="oeja-title">
              Building the <span className="oeja-accent">infrastructure</span>
              <br />
              India's healthcare system
              <br />
              is missing
            </h1>

            <p className="oeja-subtext">
              We are building the trust layer. Screening &amp; Triage System, verified human care networks, and seamless health records for every Indian patient.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/research" className="oeja-btn-solid">Explore Our Work</Link>
              <a href="#" onClick={handleBookAppointment} className="lp-btn-ghost" style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                padding: '16px 26px', borderRadius: 13,
                background: '#edf4ff', color: '#0047ab', textDecoration: 'none',
                border: '1px solid rgba(0,71,171,0.18)', fontSize: '.76rem', fontWeight: 700,
                letterSpacing: '.09em', textTransform: 'uppercase'
              }}>Book Appointment</a>
              <EmergencyTrigger showServiceDisclaimer />
            </div>
          </div>

          <div className="oeja-card-stack lp-hero-side">
            <div className="oeja-card-scene">
              {heroCards.map((card, i) => {
                const configs = [
                  { rotate: -4 },
                  { rotate: 3 },
                  { rotate: -2 },
                ];
                const isActive = i === activeCard;
                const isDragging = i === draggingCard;
                const offset = cardOffsets[i];
                return (
                  <div
                    key={i}
                    className="lp-hero-card"
                    onPointerDown={(e) => handleCardPointerDown(e, i)}
                    style={{
                      background: card.bg,
                      cursor: isDragging ? 'grabbing' : 'grab',
                      transform: `translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${configs[i].rotate}deg) scale(${isDragging ? 1.03 : isActive ? 1.01 : 1})`,
                      zIndex: cardZIndices[i],
                      transition: isDragging
                        ? 'none'
                        : 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease',
                      boxShadow: isDragging
                        ? '0 32px 84px rgba(10,22,40,.32)'
                        : isActive
                          ? '0 24px 64px rgba(10,22,40,.24)'
                          : '0 18px 42px rgba(10,22,40,.18)',
                    }}
                  >
                    <div className="card-emoji">{card.emoji}</div>
                    <div className="card-label">{card.tag}</div>
                    <div className="card-title">{card.title}</div>
                    <div className="card-copy">{card.desc}</div>
                  </div>
                );
              })}
              <div className="lp-card-hint">✦ drag cards to explore</div>
            </div>
          </div>
        </section>

        {/* ── STATS ── */}
        <div className="lp-stats-grid" style={{
          background: `
      linear-gradient(
        to right,
        #07112e 0%,
        #0b1f4d 35%,
        #123b8b 70%,
        #3f7de0 100%
      )
    `, padding: '36px 7vw', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 24
        }}>
          {[
            { num: '12K+', label: 'Patients Served' },
            { num: '2,400+', label: 'Verified Volunteers' },
            { num: '18', label: 'States Covered' },
            { num: '4', label: 'Products in Development' },
          ].map((s, i) => (
            <div key={i} className="sr" style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '2.0rem', fontWeight: 400, color: '#e4bf47', lineHeight: 1, marginBottom: 6 }}>{s.num}</div>
              <div style={{ fontSize: '.65rem', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'rgba(200,220,244,.45)' }}>{s.label}</div>
            </div>
          ))}
        </div>


        {/* ── PROBLEM SECTION ── */}
        <section style={{
          background: 'linear-gradient(160deg, #07112e 0%, #08153f 50%, #142b6b 100%)',
          padding: '60px 7vw',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {/* bg glow */}
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(ellipse at 30% 60%, rgba(0,71,171,.25) 0%, transparent 55%)' }} />

          <div style={{ position: 'relative', zIndex: 1 }}>
            {/* Label */}
            <span style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.13em', textTransform: 'uppercase', color: 'rgba(200,220,244,.4)', display: 'block', marginBottom: 24 }}>
              The Problem We're Solving
            </span>

            {/* Big heading */}
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 'clamp(2.2rem,3.5vw,3.8rem)', fontWeight: 500, color: '#ffffffeb', lineHeight: 1.1, letterSpacing: '-.03em', maxWidth: 700, marginBottom: 64 }}>
              Every day, patients pay to navigate a system that was never designed for them.
            </h2>

            {/* Two col layout */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 8vw', alignItems: 'start' }}>

              {/* Left — quote */}
              <div style={{ borderLeft: '3px solid #0d9488', paddingLeft: 28 }}>
                <p style={{ fontFamily: "'Cormorant Garamond',serif", fontStyle: 'italic', fontSize: '1.25rem', fontWeight: 500, color: 'rgba(200,220,244,.75)', lineHeight: 1.8 }}>
                  "This informal economy already exists — touts, middlemen, strangers helping strangers. We are making it safe, structured, and dignified."
                </p>
              </div>

              {/* Right — bullet points */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {[
                  'Patients pay to find the right hospital, with no guarantee of quality or outcome',
                  'Queue jumping and report collection depend entirely on knowing the right people',
                  'MRI reports take days in cities with a critical shortage of radiologists',
                  'No safe, verified channel exists for healthcare navigation assistance',
                  'Those with the least means pay the most to navigate a system built against them',
                ].map((point, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                    <span style={{ color: '#0d9488', fontSize: '1rem', marginTop: 2, flexShrink: 0 }}>→</span>
                    <span style={{ fontSize: '.92rem', fontWeight: 500, lineHeight: 1.3, color: 'rgba(200, 220, 244, 0.86)' }}>{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── PRODUCTS ── */}
        <section
          id="products"
          style={{
            padding: '80px 7vw',
            background: '#edf2f6'
          }}
        >
          {/* top heading */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.1fr 1fr',
              gap: '70px',
              marginBottom: 60,
              alignItems: 'center'
            }}
          >
            <div className="sr">
              <span
                style={{
                  fontSize: '.72rem',
                  fontWeight: 700,
                  letterSpacing: '.18em',
                  textTransform: 'uppercase',
                  color: '#0d9488',
                  display: 'block',
                  marginBottom: 24
                }}
              >
                Our Four Products
              </span>

              <h2
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontSize: 'clamp(3rem,3.5vw,4.8rem)',
                  lineHeight: 0.95,
                  fontWeight: 500,
                  letterSpacing: '-.04em',
                  color: '#08152e',
                  margin: 0,
                  maxWidth: 620
                }}
              >
                One integrated platform. Four powerful layers.
              </h2>
            </div>

            <div className="sr d2">
              <p
                style={{
                  fontSize: '1.05rem',
                  lineHeight: 1.5,
                  color: '#40506a',
                  fontWeight: 300,
                  maxWidth: 520
                }}
              >
                Research, first by design, patents filed before publishing,
                proprietary Indian health datasets, and a long term vision
                that prioritises infrastructure over quick growth.
              </p>
            </div>
          </div>

          {/* cards */}
          <div
            className="lp-products-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4,1fr)',
              gap: 25
            }}
          >
            {[
              {
                emoji: '🧠',
                title: 'OejaSymp',
                desc:
                  'An Screening & Triage System symptom router that understands what a patient is experiencing and connects them to the right specialist in their language, in their city.',
                bg: 'linear-gradient(145deg,#071a5a,#14286d)',
                text: '#ffffff',
                border: 'none'
              },
              {
                emoji: '🔬',
                title: 'OejaScan',
                desc:
                  'Reads DICOM MRI files in minutes, not days directly addressing India’s critical radiologist shortage through AI models trained on Indian datasets.',
                bg: 'linear-gradient(145deg,#0d4fb3,#1565c0)',
                text: '#ffffff',
                border: 'none'
              },
              {
                emoji: '🤝',
                title: 'OejaRekha',
                desc:
                  "India's first police verified freelance healthcare volunteer network. Structured, accountable, and accessible during emergencies.",
                bg: '#f7f7f8',
                text: '#1d2433',
                border: '1px solid #cfe0ec'
              },
              {
                emoji: '📁',
                title: 'OejaVault',
                desc:
                  'ABHA-linked health records platform enabling secure lifetime medical continuity between patients, doctors, diagnostics and hospitals.',
                bg: 'linear-gradient(145deg,#c49a7e,#e0b84f)',
                text: '#ffffff',
                border: 'none'
              }
            ].map((card, i) => (
              <div
                key={i}
                className="sr"
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  minHeight: 300,
                  borderRadius: 28,
                  padding: '35px 30px',
                  background: card.bg,
                  color: card.text,
                  border: card.border,
                  boxShadow:
                    i === 2
                      ? '0 10px 30px rgba(12,25,60,.04)'
                      : '0 20px 60px rgba(12,25,60,.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-start'
                }}
              >
                {/* floating circle */}
                <div
                  style={{
                    position: 'absolute',
                    width: 190,
                    height: 190,
                    borderRadius: '50%',
                    right: -45,
                    bottom: -60,
                    background:
                      i === 2
                        ? 'rgba(13,148,136,.10)'
                        : 'rgba(255,255,255,.08)'
                  }}
                />

                {/* top glow */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(to bottom right, rgba(255,255,255,.08), transparent 40%)',
                    pointerEvents: 'none'
                  }}
                />

                <div
                  style={{
                    fontSize: '2rem',
                    marginBottom: 30,
                    position: 'relative',
                    zIndex: 2
                  }}
                >
                  {card.emoji}
                </div>

                <div
                  style={{
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: '2.00rem',
                    fontWeight: 600,
                    marginBottom: 18,
                    position: 'relative',
                    zIndex: 2,
                    letterSpacing: '-0.03em'
                  }}
                >
                  {card.title}
                </div>

                <p
                  style={{
                    fontSize: '1rem',
                    lineHeight: 1.6,
                    fontWeight: 300,
                    color:
                      i === 2
                        ? '#445066'
                        : 'rgba(255,255,255,.84)',
                    position: 'relative',
                    zIndex: 2,
                    maxWidth: 420
                  }}
                >
                  {card.desc}
                </p>
              </div>
            ))}
          </div>
        </section>
        {/*- ABHA LINKED-*/}

        <section id="platform" style={{ background: '#f8fafc', padding: '80px 7vw', fontFamily: "'DM Sans', sans-serif" }}>

          {/* Heading */}
          <div style={{ marginBottom: 60 }}>
            <span style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase', color: '#0d9488', display: 'block', marginBottom: 18 }}>
              The Platform
            </span>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(2.2rem,3.5vw,3.2rem)', fontWeight: 700, color: '#040e2c', lineHeight: 1.05, letterSpacing: '-.03em', margin: 0 }}>
              ABHA-linked. Screening &amp; Triage System. Human-delivered.
            </h2>
          </div>

          <div className="lp-platform-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '56px 8vw', alignItems: 'start' }}>

            {/* Left — feature list */}
            <div className="sr" style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
              {[
                { emoji: '📊', title: 'Smart Health Dashboard', desc: 'Connects patients, doctors, and hospitals with intelligent booking, teleconsultation, and government-linked ABHA health records, all unified in one place.', bg: '#0d9488' },
                { emoji: '🧠', title: 'Intelligent Triage & Clinical Insights', desc: 'OejaSymp routes patients to the right specialist. OejaScan reads MRI files with precision. Both built on proprietary Indian health datasets.', bg: '#1565c0' },
                { emoji: '🤝', title: 'OejaRekha Volunteer Network', desc: 'Asset light, community powered, dignity first. A verified human network for healthcare assistance, structured, accountable, and human at its core.', bg: '#185FA5' },
                { emoji: '📋', title: 'Research-First Strategy', desc: 'Filing patents before publishing. Building proprietary datasets. Creating durable competitive moats that protect patients and the platform long term.', bg: '#07112e' },
              ].map((f, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
                  <div style={{ width: 38, height: 38, borderRadius: '50%', background: f.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: '1rem' }}>
                    {f.emoji}
                  </div>
                  <div>
                    <p style={{ fontSize: '.95rem', fontWeight: 700, color: '#07112e', margin: '0 0 5px' }}>{f.title}</p>
                    <p style={{ fontSize: '.84rem', fontWeight: 300, color: '#5b6b82', lineHeight: 1.75, margin: 0 }}>{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Right — status card */}
            <div className="sr d2" style={{ background: 'linear-gradient(160deg,#07112e,#0f2255)', borderRadius: 20, padding: '32px 28px' }}>
              <span style={{ fontSize: '.6rem', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase', color: 'rgba(200,220,244,.4)', display: 'block', marginBottom: 20 }}>
                Platform Status
              </span>
              {[
                { name: 'Health Dashboard + ABHA Integration', bar: 62, dot: '#0d9488', badge: 'In Development', badgeBg: 'rgba(13,148,136,.18)', badgeColor: '#5eead4' },
                { name: 'OejaSymp — Symptom Router', bar: 45, dot: '#c9a84c', badge: 'Research Phase', badgeBg: 'rgba(201,168,76,.18)', badgeColor: '#e3c778' },
                { name: 'OejaScan — Radiology AI', bar: 38, dot: '#c9a84c', badge: 'Research Phase', badgeBg: 'rgba(201,168,76,.18)', badgeColor: '#e3c778' },
                { name: 'OejaRekha — Volunteer Network', bar: 15, dot: 'rgba(200,220,244,.25)', badge: 'Planning', badgeBg: 'rgba(200,220,244,.08)', badgeColor: 'rgba(200,220,244,.4)' },
                { name: 'Pan India Rollout', bar: 5, dot: 'rgba(200,220,244,.15)', badge: 'Roadmap', badgeBg: 'rgba(200,220,244,.06)', badgeColor: 'rgba(200,220,244,.3)' },
              ].map((s, i, arr) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', borderBottom: i < arr.length - 1 ? '1px solid rgba(255,255,255,.06)' : 'none' }}>
                  <div style={{ width: 9, height: 9, borderRadius: '50%', background: s.dot, flexShrink: 0 }} />
                  <span style={{ fontSize: '.82rem', fontWeight: 400, color: 'rgba(200,220,244,.82)', flex: 1 }}>{s.name}</span>
                  <div style={{ width: 90, height: 3, background: 'rgba(255,255,255,.07)', borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}>
                    <div style={{ height: '100%', width: `${s.bar}%`, background: s.dot, borderRadius: 2 }} />
                  </div>
                  <span style={{ fontSize: '.58rem', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', padding: '4px 10px', borderRadius: 20, background: s.badgeBg, color: s.badgeColor, whiteSpace: 'nowrap' }}>
                    {s.badge}
                  </span>
                </div>
              ))}
            </div>

          </div>
        </section>

        {/* ── PLATFORM / SERVICES ── */}
        <section id="services" style={{ background: '#f0f5fb', padding: '88px 7vw' }}>
          <div className="lp-platform-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '60px 8vw', alignItems: 'center' }}>
            <div className="sr">
              <span style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: '#0047ab', display: 'block', marginBottom: 16 }}>Platform</span>
              <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 'clamp(1.8rem,3.2vw,2.8rem)', fontWeight: 400, lineHeight: 1.2, letterSpacing: '-.02em', color: '#0a1628', margin: '0 0 16px' }}>
                Built for <em style={{ fontStyle: 'italic', color: '#0047ab' }}>low-bandwidth</em> India
              </h2>
              <p style={{ fontSize: '.95rem', fontWeight: 300, lineHeight: 1.85, color: '#536274', marginBottom: 36 }}>
                Offline-first PWA, sub-200ms AI inference, 8 Indian language support. Designed for the 65% living outside urban centres.
              </p>
              <Link to="/research" className="lp-btn-solid">View R&D Progress →</Link>
            </div>
            <div className="sr d2">
              {[
                { label: 'AI Diagnostic Accuracy (Target)', val: 94, color: '#0047ab' },
                { label: 'Platform Development', val: 65, color: '#0d9488' },
                { label: 'Language Coverage (of 10)', val: 80, color: '#7c3aed' },
                { label: 'Volunteer Network Reach', val: 72, color: '#c9a84c' },
              ].map((b, i) => (
                <div key={i} style={{ marginBottom: 22 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 7 }}>
                    <span style={{ fontSize: '.78rem', fontWeight: 500, color: '#536274' }}>{b.label}</span>
                    <span style={{ fontSize: '.82rem', fontWeight: 700, color: b.color }}>{b.val}%</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 2.5, background: '#d4e2ef' }}>
                    <div style={{ height: '100%', width: `${b.val}%`, borderRadius: 2.5, background: b.color }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── ABOUT / MISSION ── */}
        <section id="about" style={{ background: '#07112e', padding: '86px 7vw', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(ellipse at 80% 50%, rgba(0,71,171,.22) 0%, transparent 60%)' }} />
          <div className="sr" style={{ marginBottom: 60, position: 'relative', zIndex: 1 }}>
            <span style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: 'rgba(200,220,244,.45)', display: 'block', marginBottom: 16 }}>Mission</span>
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 'clamp(2rem,3.5vw,3rem)', fontWeight: 400, color: '#fff', letterSpacing: '-.02em', lineHeight: 1.2 }}>
              We care <em style={{ fontStyle: 'italic', color: '#7dd3fc' }}>like mother.</em>
            </h2>
          </div>
          <div className="lp-mission-grid sr d2" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 40, position: 'relative', zIndex: 1 }}>
            {mission.map((m, i) => (
              <div key={i} style={{ borderTop: '2px solid rgba(255,255,255,.12)', paddingTop: 28 }}>
                <div style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.3rem', fontWeight: 400, color: '#fff', marginBottom: 14 }}>{m.title}</div>
                <div style={{ fontSize: '.88rem', fontWeight: 300, lineHeight: 1.85, color: 'rgba(200,220,244,.6)' }}>{m.body}</div>
              </div>
            ))}
          </div>
          <div className="sr d3" style={{ marginTop: 64, display: 'flex', gap: 14, flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
            <Link to="/careers" className="lp-btn-solid" style={{ background: '#ffffff', color: '#07112e', boxShadow: '0 12px 30px rgba(0,0,0,0.22)' }}>Join Our Team →</Link>
            <Link to="/team" className="lp-btn-ghost lp-btn-ghost-dark" style={{ background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.26)', color: '#ffffff' }}>Meet the Team</Link>
          </div>
        </section>

        {/* ── BOTTOM CTA ── */}
        <section style={{ background: '#eef3f8', padding: '56px 7vw', textAlign: 'center' }}>
          <div className="sr" style={{ maxWidth: 580, margin: '0 auto' }}>
            <span style={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: '#0047ab', display: 'block', marginBottom: 16 }}>Get Started</span>
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: 'clamp(2rem,3.5vw,3rem)', fontWeight: 400, color: '#0a1628', letterSpacing: '-.02em', lineHeight: 1.2, marginBottom: 16 }}>
              Your health, <em style={{ fontStyle: 'italic', color: '#0047ab' }}>your records,</em><br /> always with you.
            </h2>
            <p style={{ fontSize: '.95rem', fontWeight: 300, lineHeight: 1.85, color: '#536274', marginBottom: 36 }}>
              Book an appointment, upload your health records, or connect with a verified care volunteer — all in one place.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <a href="#" onClick={handleBookAppointment} className="lp-btn-solid">Book Appointment →</a>
              <Link to="/login" className="lp-btn-ghost">Sign In</Link>
            </div>
          </div>
        </section>

        <Footer />
      </div>

      <style>{`
        @keyframes pulseDot { 0%,100%{box-shadow:0 0 0 0 rgba(13,148,136,.6);}50%{box-shadow:0 0 0 6px rgba(13,148,136,0);} }
      `}</style>
    </>
  );
}