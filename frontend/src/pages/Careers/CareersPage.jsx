import { useState } from 'react';
import { FlaskConical, Globe, Rocket } from 'lucide-react';
import Footer from '../../components/common/Footer';

const ROLES = ['AI / ML Research', 'Medical Imaging', 'Full-Stack Dev', 'Clinical Operations', 'Health Policy', 'Healthcare Infrastructure'];
const WHY = [
  { icon: FlaskConical, title: 'Research-First Culture', desc: 'Work on rigorous clinical validation, medical imaging workflows, and applied health intelligence built for Indian healthcare.' },
  { icon: Globe, title: 'Real-World Clinical Impact', desc: 'Every system engineered directly improves access to trusted diagnostics, health records, and dignified hospital care.' },
  { icon: Rocket, title: 'Foundational Ownership', desc: 'Join early and shape the product, engineering discipline, and clinical standards of a company built for the long term.' },
];

const CareersPage = () => {
  const [iframeLoaded, setIframeLoaded] = useState(false);

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", background: '#f4f8fd', color: '#071228', overflowX: 'hidden', minHeight: '100vh' }}>

      {/* Hero */}
      <div style={{
        padding: 'clamp(44px, 8vw, 96px) 6vw 56px',
        background: 'linear-gradient(135deg, #07112e 0%, #0e2255 55%, #162d6e 100%)',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(93,160,208,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(93,160,208,0.04) 1px,transparent 1px)', backgroundSize: '48px 48px' }} />
        <div style={{ position: 'absolute', top: -80, right: -80, width: 380, height: 380, borderRadius: '50%', background: 'radial-gradient(circle, rgba(13,148,136,0.14) 0%, transparent 70%)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1, maxWidth: 680 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: 'rgba(13,148,136,0.14)', border: '1px solid rgba(13,148,136,0.3)',
            padding: '5px 14px', borderRadius: 20,
            fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: '#14b8a8', marginBottom: 22,
            animation: 'fadeUp 0.6s 0.1s both',
          }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#14b8a8', flexShrink: 0, animation: 'pulseGlow 2.4s ease-in-out infinite' }} />
            Now Hiring · Oeja Swasthsetu
          </div>

          <h1 style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 'clamp(2.4rem, 4.5vw, 3.8rem)',
            fontWeight: 700, lineHeight: 1.12,
            color: '#ffffff', letterSpacing: '-0.03em',
            animation: 'fadeUp 0.65s 0.2s both',
          }}>
            Build something that <em style={{ fontStyle: 'italic', color: '#dfc06e' }}>matters.</em>
          </h1>

          <p style={{
            marginTop: 18, fontSize: '1rem', fontWeight: 300, lineHeight: 1.8,
            color: 'rgba(200,223,244,0.7)', maxWidth: 520,
            animation: 'fadeUp 0.65s 0.35s both',
          }}>
            We're assembling a team of researchers, engineers, and operators to rebuild India's healthcare infrastructure from the ground up. If you believe in research-first, mission-driven work — we want to hear from you.
          </p>

          <div style={{ marginTop: 30, animation: 'fadeUp 0.65s 0.48s both', fontSize: '0.75rem', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(200,223,244,0.65)', lineHeight: 1.8, maxWidth: 600 }}>
            {ROLES.join('\u00A0\u00A0·\u00A0\u00A0')}
          </div>
        </div>
      </div>

      {/* Why Join */}
      <div style={{ maxWidth: 820, margin: '0 auto', padding: '52px 6vw 0' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#0d9488', marginBottom: 22, display: 'block' }}>
          Why Join Oeja
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 18 }}>
          {WHY.map((w) => {
            const Icon = w.icon;
            return (
            <div key={w.title} style={{
              background: '#ffffff', borderRadius: 16,
              padding: '26px 22px', border: '1px solid #d5e2f0',
              boxShadow: '0 8px 24px rgba(7,17,46,0.04)',
              transition: 'transform 0.2s, box-shadow 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = '0 14px 36px rgba(7,17,46,0.09)'; }}
              onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '0 8px 24px rgba(7,17,46,0.04)'; }}
            >
              <div style={{ width: 42, height: 42, borderRadius: 10, background: '#edf4ff', border: '1px solid #d5e5fa', color: '#0047ab', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Icon size={20} />
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.94rem', color: '#07112e', marginBottom: 7 }}>{w.title}</div>
              <div style={{ fontSize: '0.84rem', color: '#475b75', lineHeight: 1.65 }}>{w.desc}</div>
            </div>
            );
          })}
        </div>
      </div>

      {/* Application Form */}
      <div style={{ maxWidth: 820, margin: '48px auto 80px', padding: '0 6vw' }}>
        <div style={{
          background: '#ffffff', borderRadius: 20,
          border: '1.5px solid #c2d6ec', borderTop: '4px solid #0d9488',
          boxShadow: '0 12px 50px rgba(11,26,63,0.10)', overflow: 'hidden',
        }}>
          <div style={{
            padding: 'clamp(18px, 4vw, 28px) clamp(16px, 4vw, 32px) 20px', borderBottom: '1px solid #c2d6ec',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
          }}>
            <div>
              <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.55rem', fontWeight: 700, color: '#071228', letterSpacing: '-0.02em' }}>
                Apply to Join Our Team
              </h2>
              <p style={{ fontSize: '0.83rem', color: '#3d5070', marginTop: 4, lineHeight: 1.5 }}>
                Fill out the form below and our team will get back to you shortly.
              </p>
            </div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              background: '#eaf3fb', border: '1px solid #c2d6ec',
              padding: '5px 13px', borderRadius: 20,
              fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.1em',
              textTransform: 'uppercase', color: '#3d5070', whiteSpace: 'nowrap',
            }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#0d9488', display: 'inline-block' }} />
              Applications Open
            </div>
          </div>

          <div style={{ position: 'relative', width: '100%', background: '#ffffff' }}>
            {!iframeLoaded && (
              <div style={{
                position: 'absolute', inset: 0, background: '#ffffff',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, zIndex: 10, minHeight: 200,
              }}>
                <div style={{ width: 38, height: 38, borderRadius: '50%', border: '3px solid #c2d6ec', borderTopColor: '#0d9488', animation: 'spin 0.8s linear infinite' }} />
                <div style={{ fontSize: '0.82rem', color: '#3d5070', letterSpacing: '0.04em' }}>Loading application form…</div>
              </div>
            )}
            <iframe
              src="https://docs.google.com/forms/d/e/1FAIpQLSe0GZGlfyYv6zx6B_Q-rM3RkJ-CJUmPnR67SPCx-SuWTQhRLw/viewform?embedded=true"
              title="Oeja Swasthsetu Career Application Form"
              loading="lazy"
              onLoad={() => setIframeLoaded(true)}
              style={{ display: 'block', width: '100%', height: 'clamp(520px, 75vh, 820px)', border: 'none' }}
            />
          </div>

          <div style={{
            padding: '16px clamp(16px, 4vw, 32px)', borderTop: '1px solid #c2d6ec',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
            background: '#eaf3fb',
          }}>
            <span style={{ fontSize: '0.8rem', color: '#3d5070' }}>Prefer to open the form in a new tab?</span>
            <a href="https://docs.google.com/forms/d/e/1FAIpQLSe0GZGlfyYv6zx6B_Q-rM3RkJ-CJUmPnR67SPCx-SuWTQhRLw/viewform?usp=publish-editor"
              target="_blank" rel="noopener noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: '#0047ab', color: '#ffffff', padding: '9px 20px', borderRadius: 5, fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.05em', textDecoration: 'none', textTransform: 'uppercase' }}>
              Open in New Tab ↗
            </a>
          </div>
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
        @keyframes fadeUp { from { opacity:0; transform:translateY(22px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 0 rgba(20,184,166,0.6); } 50% { box-shadow:0 0 0 6px rgba(20,184,166,0); } }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      <Footer />
    </div>
  );
};

export default CareersPage;