import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import Footer from '../../components/common/Footer';

const LandingPage = () => {
  const revealRefs = useRef([]);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          entry.target.style.transform = 'translateY(0)';
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });
    revealRefs.current.forEach(el => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const reveal = (el) => {
    if (!el || revealRefs.current.includes(el)) return;
    el.style.opacity = '0';
    el.style.transform = 'translateY(28px)';
    el.style.transition = 'opacity 0.65s ease, transform 0.65s ease';
    revealRefs.current.push(el);
  };

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", background: '#ffffff', color: '#071228', overflowX: 'hidden' }}>

      {/* ── HERO ── */}
      <section style={{
        minHeight: '100vh',
        display: 'grid', gridTemplateColumns: '1fr 1fr',
        alignItems: 'center', gap: 0,
        padding: '130px 6vw 80px',
        position: 'relative', overflow: 'hidden',
        background: '#f4f8fd',
      }}>
        {/* Grid overlay */}
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(0,71,171,0.025) 1px,transparent 1px),linear-gradient(90deg,rgba(0,71,171,0.025) 1px,transparent 1px)', backgroundSize: '48px 48px', zIndex: 0 }} />
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1, background: 'radial-gradient(ellipse at 80% 20%,rgba(93,160,208,0.20) 0%,transparent 50%),radial-gradient(ellipse at 20% 80%,rgba(26,58,143,0.12) 0%,transparent 55%)' }} />

        {/* Left: Text */}
        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: 'rgba(0,71,171,0.08)', border: '1px solid rgba(0,71,171,0.2)',
            padding: '5px 14px', borderRadius: 20,
            fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: '#0047ab', marginBottom: 26,
            animation: 'fadeUp 0.7s 0.1s both',
          }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#0d9488', flexShrink: 0, boxShadow: '0 0 0 0 rgba(13,148,136,0.6)', animation: 'pulseGlow 2.4s ease-in-out infinite' }} />
            India's Health Infrastructure · Est. 2024
          </div>

          <h1 style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 'clamp(2.6rem, 4.5vw, 4.2rem)',
            fontWeight: 700, lineHeight: 1.15,
            letterSpacing: '-0.03em', color: '#071228',
            animation: 'fadeUp 0.7s 0.3s both',
          }}>
            Rebuilding India's<br />
            <em style={{ fontStyle: 'italic', color: '#0047ab' }}>Healthcare</em> from<br />
            the Ground Up
          </h1>

          <p style={{
            marginTop: 20, fontSize: '1rem', fontWeight: 300, lineHeight: 1.8,
            color: '#3d5070', maxWidth: 480,
            animation: 'fadeUp 0.7s 0.9s both',
          }}>
            AI diagnostics, ABHA-linked health records, and OejaRekha — a verified volunteer care network bridging the gap between patients and caregivers across India.
          </p>

          <div style={{ marginTop: 38, display: 'flex', gap: 14, flexWrap: 'wrap', animation: 'fadeUp 0.7s 1.1s both' }}>
            <Link to="/register" style={{
              background: 'linear-gradient(135deg, #0047ab, #1b6ca8)',
              color: '#ffffff', padding: '13px 28px', borderRadius: 5,
              fontWeight: 600, fontSize: '0.88rem', letterSpacing: '0.04em',
              textDecoration: 'none', boxShadow: '0 4px 20px rgba(0,71,171,0.35)',
              transition: 'transform 0.15s, box-shadow 0.15s',
            }}>
              Book Appointment
            </Link>
            <Link to="/research" style={{
              background: 'transparent', color: '#071228',
              padding: '13px 28px', borderRadius: 5,
              fontWeight: 500, fontSize: '0.88rem', letterSpacing: '0.04em',
              textDecoration: 'none', border: '1.5px solid #c2d6ec',
              transition: 'border-color 0.2s, color 0.2s',
            }}>
              Explore Platform
            </Link>
          </div>
        </div>

        {/* Right: Floating Cards */}
        <div style={{ position: 'relative', zIndex: 3, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 460 }}>
          <div style={{ position: 'relative', width: 380, height: 440 }}>
            <div style={{
              position: 'absolute', width: 295, borderRadius: 18,
              padding: '22px 24px', boxShadow: '0 8px 40px rgba(11,26,63,0.13)',
              background: 'linear-gradient(145deg, #07112e, #1a3a8f)',
              color: '#ffffff', top: 10, left: 40,
              animation: 'fadeUp 0.7s 0.65s both, float1 4.5s ease-in-out 1.5s infinite',
            }}>
              <div style={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.55, marginBottom: 12 }}>AI Health Score</div>
              <div style={{ fontSize: '2.4rem', fontWeight: 700, fontFamily: "'Cormorant Garamond', serif", lineHeight: 1 }}>87<span style={{ fontSize: '1rem', opacity: 0.6 }}>/100</span></div>
              <div style={{ marginTop: 14, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.1)' }}>
                <div style={{ height: '100%', width: '87%', borderRadius: 2, background: 'linear-gradient(90deg, #0d9488, #14b8a8)' }} />
              </div>
              <div style={{ marginTop: 10, fontSize: '0.72rem', opacity: 0.6 }}>Updated today · ABHA linked</div>
            </div>

            <div style={{
              position: 'absolute', width: 270, borderRadius: 18,
              padding: '18px 22px', boxShadow: '0 8px 40px rgba(11,26,63,0.13)',
              background: 'linear-gradient(145deg, #1b6ca8, #4a7ab5)',
              color: '#ffffff', top: 160, left: 80,
              animation: 'fadeUp 0.7s 0.85s both, float2 5s ease-in-out 1.8s infinite',
            }}>
              <div style={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.55, marginBottom: 10 }}>OejaRekha Volunteers</div>
              <div style={{ fontSize: '2rem', fontWeight: 700, fontFamily: "'Cormorant Garamond', serif" }}>2,400+</div>
              <div style={{ marginTop: 8, fontSize: '0.72rem', opacity: 0.65 }}>Verified across 18 states</div>
            </div>

            <div style={{
              position: 'absolute', width: 250, borderRadius: 16,
              padding: '16px 20px', boxShadow: '0 8px 40px rgba(11,26,63,0.13)',
              background: '#ffffff', border: '1px solid #c2d6ec',
              color: '#071228', top: 300, left: 20,
              animation: 'fadeUp 0.7s 1.05s both, float3 5.5s ease-in-out 2s infinite',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#0d9488' }} />
                <span style={{ fontSize: '0.65rem', fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#3d5070' }}>Active Diagnostics</span>
              </div>
              <div style={{ fontSize: '1.6rem', fontWeight: 700, fontFamily: "'Cormorant Garamond', serif", color: '#0047ab' }}>12,000+</div>
              <div style={{ fontSize: '0.72rem', color: '#3d5070', marginTop: 4 }}>Scans processed this month</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── STAT BAR ── */}
      <div ref={reveal} style={{
        background: '#07112e', padding: '36px 6vw',
        display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 24,
      }}>
        {[
          { num: '12K+', label: 'Patients Served' },
          { num: '2,400+', label: 'Verified Volunteers' },
          { num: '18', label: 'States Covered' },
          { num: '4', label: 'Core Products' },
        ].map(s => (
          <div key={s.label} style={{ textAlign: 'center' }}>
            <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '2.2rem', fontWeight: 700, color: '#ffffff' }}>{s.num}</div>
            <div style={{ fontSize: '0.75rem', fontWeight: 500, color: 'rgba(200,223,244,0.55)', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* ── PLATFORM SECTION ── */}
      <section ref={reveal} style={{ padding: '96px 6vw', background: '#ffffff' }}>
        <div style={{ textAlign: 'center', marginBottom: 60 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: 'rgba(13,148,136,0.10)', border: '1px solid rgba(13,148,136,0.25)',
            padding: '5px 14px', borderRadius: 20,
            fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: '#0d9488', marginBottom: 20,
          }}>Our Platform</div>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(2rem, 3.5vw, 3rem)', fontWeight: 700, color: '#071228', letterSpacing: '-0.02em' }}>
            Four pillars of <em style={{ fontStyle: 'italic', color: '#0047ab' }}>integrated care</em>
          </h2>
          <p style={{ marginTop: 14, fontSize: '0.95rem', color: '#3d5070', maxWidth: 500, margin: '14px auto 0' }}>
            A unified ecosystem connecting patients, volunteers, diagnostics, and health records.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 24, maxWidth: 900, margin: '0 auto' }}>
          {[
            { title: 'AI Diagnostics', desc: 'Deep-learning models for early disease detection from imaging, labs, and vitals.', color: '#0047ab', bg: 'rgba(0,71,171,0.05)' },
            { title: 'ABHA Health Records', desc: 'Unified, patient-controlled health records linked to the national ABHA system.', color: '#0d9488', bg: 'rgba(13,148,136,0.08)' },
            { title: 'OejaRekha', desc: 'A verified volunteer care network connecting trained caregivers to patients in need.', color: '#c9a84c', bg: 'rgba(201,168,76,0.10)' },
            { title: 'Platform Engineering', desc: 'Scalable infrastructure built for low-bandwidth environments across rural India.', color: '#1b6ca8', bg: 'rgba(27,108,168,0.07)' },
          ].map(p => (
            <div key={p.title} style={{
              background: p.bg, borderRadius: 16, padding: '32px 28px',
              border: `1px solid ${p.color}22`,
              transition: 'transform 0.2s, box-shadow 0.2s', cursor: 'default',
            }}
              onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 8px 40px rgba(11,26,63,0.13)'; }}
              onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = ''; }}
            >
              <h3 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.4rem', fontWeight: 700, color: p.color, marginBottom: 10 }}>{p.title}</h3>
              <p style={{ fontSize: '0.88rem', color: '#3d5070', lineHeight: 1.7 }}>{p.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── MISSION CTA ── */}
      <section ref={reveal} style={{
        margin: '0 6vw 96px',
        background: 'linear-gradient(135deg, #07112e 0%, #1a3a8f 100%)',
        borderRadius: 24, padding: '64px 6vw', textAlign: 'center',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 0%, rgba(13,148,136,0.15) 0%, transparent 60%)', pointerEvents: 'none' }} />
        <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(1.8rem, 3vw, 2.6rem)', fontWeight: 700, color: '#ffffff', letterSpacing: '-0.02em', position: 'relative', zIndex: 1 }}>
          We care <em style={{ fontStyle: 'italic', color: '#dfc06e' }}>like mother</em>
        </h2>
        <p style={{ marginTop: 14, fontSize: '0.95rem', color: 'rgba(200,223,244,0.65)', maxWidth: 480, margin: '14px auto 0', position: 'relative', zIndex: 1 }}>
          Join our mission to make quality healthcare accessible to every Indian, regardless of geography or income.
        </p>
        <div style={{ marginTop: 32, display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
          <Link to="/careers" style={{ background: '#0d9488', color: '#ffffff', padding: '12px 28px', borderRadius: 5, fontWeight: 600, fontSize: '0.88rem', letterSpacing: '0.04em', textDecoration: 'none' }}>
            Join the Team
          </Link>
          <Link to="/research" style={{ background: 'transparent', color: '#ffffff', padding: '12px 28px', borderRadius: 5, fontWeight: 500, fontSize: '0.88rem', letterSpacing: '0.04em', textDecoration: 'none', border: '1.5px solid rgba(255,255,255,0.25)' }}>
            View Research
          </Link>
        </div>
      </section>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
        @keyframes fadeUp { from { opacity:0; transform:translateY(22px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 0 rgba(20,184,166,0.6); } 50% { box-shadow:0 0 0 6px rgba(20,184,166,0); } }
        @keyframes float1 { 0%,100% { transform:translateY(0px) rotate(-2deg); } 50% { transform:translateY(-12px) rotate(-2deg); } }
        @keyframes float2 { 0%,100% { transform:translateY(0px) rotate(2deg); } 50% { transform:translateY(-8px) rotate(2deg); } }
        @keyframes float3 { 0%,100% { transform:translateY(0px) rotate(-1deg); } 50% { transform:translateY(-15px) rotate(-1deg); } }
      `}</style>

      <Footer />
    </div>
  );
};

export default LandingPage;