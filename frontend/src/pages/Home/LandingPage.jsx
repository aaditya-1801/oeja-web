import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import Footer from '../../components/common/Footer';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';

export default function LandingPage() {
  const [activeCard, setActiveCard] = useState(0);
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

  useEffect(() => {
    const t = setInterval(() => setActiveCard(c => (c + 1) % 3), 3400);
    return () => clearInterval(t);
  }, []);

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
        .lp { font-family:'DM Sans',sans-serif; background:#f3f6f6; color:#0a1628; overflow-x:hidden; }
        .lp * { box-sizing:border-box; }
        .sr { opacity:1; transform:translateY(0); transition:opacity .65s ease, transform .65s ease; }
        .sr.sr-in { opacity:1; transform:translateY(0); }
        .sr.d1 { transition-delay:.1s; }
        .sr.d2 { transition-delay:.22s; }
        .sr.d3 { transition-delay:.34s; }
        .sr.d4 { transition-delay:.46s; }
        .lp-btn-solid {
            display:inline-flex;
            align-items:center;
            gap:7px;
            padding:14px 30px;
            background:linear-gradient(135deg,#0057d9,#0047ab);
            color:#fff;
            font-family:'DM Sans',sans-serif;
            font-size:.76rem;
            font-weight:700;
            letter-spacing:.09em;
            text-transform:uppercase;
            text-decoration:none;
            border:none;
            border-radius:14px;
            cursor:pointer;
            transition:all .25s ease;
            box-shadow:0 10px 30px rgba(0,71,171,.18);
          }
                  .lp-btn-solid:hover {
            transform:translateY(-2px);
            box-shadow:0 16px 40px rgba(16, 86, 184, 0.24);
                              }
                            .lp-btn-ghost {
                      display:inline-flex;
                      align-items:center;
                      gap:7px;
                      padding:14px 28px;
                      background:#edf4ff;
                      color:#0047ab;
                      font-family:'DM Sans',sans-serif;
                      font-size:.76rem;
                      font-weight:700;
                      letter-spacing:.09em;
                      text-transform:uppercase;
                      text-decoration:none;
                      border:1px solid #a7a9aa56;
                      border-radius:14px;
                      transition:all .25s ease;
                    }
        .lp-btn-ghost:hover {background:#e5efff, transform:translateY(-2px)}
        
        .lp-hero-card {
  position:absolute;
  height:230px;
  width:290px;
  border-radius:26px;
  padding:26px 24px;
  color:#fff;
  box-shadow:0 16px 60px rgba(10,22,40,.22);
  transition:all .65s cubic-bezier(.4,0,.2,1);
  cursor:pointer;
  backdrop-filter:blur(8px);
}
        .lp-product-card { background:#fff; padding:36px 32px; border-bottom:1px solid #d4e2ef; border-right:1px solid #d4e2ef; transition:background .2s; }
        .lp-product-card:hover { background:#f5f9fd; }
        @media(max-width:860px) {
          .lp-hero-side { display:none !important; }
          .lp-hero-main { padding: 100px 6vw 60px !important; }
          .lp-products-grid { grid-template-columns:1fr !important; }
          .lp-platform-grid { grid-template-columns:1fr !important; }
          .lp-stats-grid { grid-template-columns:repeat(2,1fr) !important; }
          .lp-mission-grid { grid-template-columns:1fr !important; }
        }
      `}</style>

      <div className="lp">

        {/* ── HERO ── */}
        <section style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr', minHeight: '110vh', position: 'relative', background: 'rgba(228, 237, 249, 0.92)', paddingTop: 64
        }}>
          {/* Grid pattern */}
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,.028) 1px,transparent 1px)', backgroundSize: '52px 52px' }} />

          {/* Left text */}
          <div
            className="lp-hero-main"
            style={{
              padding: '0px 7vw 80px',
              marginTop: '-2px',
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 14px', borderRadius: 20, border: '1px solid rgba(0,71,171,.2)', background: 'rgba(0,71,171,.06)', fontSize: '.68rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#0047ab', marginBottom: 28, alignSelf: 'flex-start' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#0d9488', animation: 'pulseDot 2.4s ease-in-out infinite', flexShrink: 0 }} />
              Healthtech R&D · India
            </div>

            <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(3.6rem,5vw,1.2rem)', fontWeight: 700, lineHeight: 0.98, letterSpacing: '-.045em', color: '#0a1628', margin: '0 0 22px' }}>
              Building the <em style={{
                fontStyle: 'italic', color: '#0f49ac',
                fontWeight: 600
              }}>infrastructure</em><br />
              India's healthcare system is missing
            </h1>

            <p style={{
              fontSize: '1.05rem',
              fontWeight: 300,
              lineHeight: 1.95,
              color: '#5b6b82',
              maxWidth: 540,
              margin: '0 0 40px'
            }}>
              We are not building another health app. We are building the trust layer, Screening & Triage, verified human care networks and seamless health records for every Indian patient.
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/research" className="lp-btn-solid">Explore Our Work →</Link>
              <a href="#" onClick={handleBookAppointment} className="lp-btn-ghost">Book Appointment</a>
              <EmergencyTrigger showServiceDisclaimer />
            </div>
          </div>

          {/* Right cards */}
          <div className="lp-hero-side" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingRight: '7vw' }}>
            <div style={{ position: 'relative', width: 360, height: 440 }}>
              {heroCards.map((card, i) => {
                const configs = [
                  { top: 10, right: -20, rotate: -4 },
                  { top: 90, right: 90, rotate: 3 },
                  { top: 180, right: 0, rotate: -2 },
                ];
                const cfg = configs[i];
                const isActive = i === activeCard;
                return (
                  <div key={i} className="lp-hero-card"
                    onClick={() => setActiveCard(i)}
                    style={{ background: card.bg, top: cfg.top, right: cfg.right, transform: `rotate(${cfg.rotate}deg) scale(${isActive ? 1.04 : 0.95 - i * 0.03})`, zIndex: isActive ? 10 : 3 - i, boxShadow: isActive ? '0 24px 80px rgba(10,22,40,.3)' : '0 8px 32px rgba(10,22,40,.12)' }}>
                    <div style={{ fontSize: '1.8rem', marginBottom: 12 }}>{card.emoji}</div>
                    <div style={{ fontSize: '.62rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: 'rgba(255,255,255,.55)', marginBottom: 10 }}>{card.tag}</div>
                    <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.45rem', fontWeight: 400, marginBottom: 10 }}>{card.title}</div>
                    <div style={{ fontSize: '.8rem', fontWeight: 300, lineHeight: 1.7, opacity: .7 }}>{card.desc}</div>
                  </div>
                );
              })}
              <div style={{ position: 'absolute', bottom: 0, right: 0, fontSize: '.68rem', color: '#7a8fa3', display: 'flex', alignItems: 'center', gap: 5 }}>
                ✦ drag cards to explore
              </div>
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
            <Link to="/careers" className="lp-btn-solid" style={{ background: '#fff', color: '#07112e' }}>Join Our Team →</Link>
            <Link to="/team" className="lp-btn-ghost" style={{ borderColor: 'rgba(255,255,255,.22)', background: '#fff', color: 'black' }}>Meet the Team</Link>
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