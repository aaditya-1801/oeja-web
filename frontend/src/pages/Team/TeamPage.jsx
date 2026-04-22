import { useEffect, useRef } from 'react';
import Footer from '../../components/common/Footer';

const TEAM = [
  {
    group: 'Leadership',
    members: [
      { initials: 'RR', name: 'Rohit Raghav', role: 'Founder & CEO', desc: "Visionary leader with expertise in healthcare technology and research infrastructure. A Research Scholar at Delhi Technological University, driving Oeja's mission to create trust-based, accessible healthcare solutions across India with a patent-focused strategy.", gradient: 'linear-gradient(135deg, #0047ab, #1b6ca8)' },
      { initials: 'GR', name: 'Gopal Ram Arya', role: 'Director', desc: 'Strategic director overseeing operational excellence and organizational growth. Brings deep experience in healthcare management and ensures alignment of company vision with market execution and stakeholder engagement.', gradient: 'linear-gradient(135deg, #4a7ab5, #5da0d0)' },
    ],
  },
  {
    group: 'Research & Innovation',
    members: [
      { initials: 'AA', name: 'Anjali Agrawal', role: 'Chief Research Officer', desc: "Leading all research initiatives in AI diagnostics and health intelligence. PhD-level expertise in medical research methodologies, ensuring Oeja's products are backed by rigorous scientific validation and evidence-based protocols.", gradient: 'linear-gradient(135deg, #0d9488, #14b8a8)' },
      { initials: 'AK', name: 'Awinish Kumar', role: 'Chief Technology Officer', desc: "Architect of Oeja's technical infrastructure and product roadmap. Expert in scalable systems, cloud architecture, and AI integration. Drives technological innovation while ensuring security, compliance, and seamless ABHA integration.", gradient: 'linear-gradient(135deg, #0047ab, #1a3a8f)' },
      { initials: 'AT', name: 'Aashna Tasawwur', role: 'Research Officer', desc: "Contributing to clinical research and protocol development. Specializes in data analysis and research methodologies, ensuring Oeja's diagnostics and health records meet international standards and ethical guidelines.", gradient: 'linear-gradient(135deg, #6b6b6b, #8b8b8b)' },
      { initials: 'VY', name: 'Vikash Yadav', role: 'Research Officer', desc: "Focused on health data science and epidemiological research. Contributes to understanding patient cohorts and disease patterns across India, enhancing Oeja's intelligence capabilities and personalized health interventions.", gradient: 'linear-gradient(135deg, #7a5c3a, #a67c52)' },
    ],
  },
  {
    group: 'Operations & Finance',
    members: [
      { initials: 'SR', name: 'Saurabh Raghav', role: 'Finance & Management Head', desc: "Manages financial planning, resource allocation, and organizational operations. Ensures sustainable growth while maintaining fiscal responsibility. Oversees investor relations and strategic partnerships for scaling Oeja's impact across India.", gradient: 'linear-gradient(135deg, #c9a84c, #dfc06e)' },
    ],
  },
  {
    group: 'Engineering',
    members: [
      { initials: 'PY', name: 'Prabhat Yadav', role: 'Web Developer', desc: "Building responsive and intuitive web interfaces for Oeja's platforms. Expert in modern web technologies and user experience design. Ensures seamless patient and provider interactions across all digital touchpoints.", gradient: 'linear-gradient(135deg, #0ea5e9, #06b6d4)' },
      { initials: 'AY', name: 'Anjali Yadav', role: 'Database Engineer', desc: 'Designing and maintaining robust database systems for health records and patient data. Ensures data integrity, security, and optimal performance. Implements HIPAA-compliant storage solutions for sensitive health information.', gradient: 'linear-gradient(135deg, #ec4899, #f472b6)' },
      { initials: 'YK', name: 'Yogesh Kumar', role: 'Frontend Developer', desc: 'Creating engaging and accessible user interfaces for patients, healthcare providers, and administrators. Passionate about designing intuitive experiences that make healthcare more accessible to every Indian.', gradient: 'linear-gradient(135deg, #f59e0b, #f97316)' },
    ],
  },
];

const TeamPage = () => {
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

      {/* Hero */}
      <section style={{
        minHeight: '50vh',
        display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
        padding: '130px 6vw 80px',
        background: '#07112e', textAlign: 'center',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(93,160,208,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(93,160,208,0.04) 1px,transparent 1px)', backgroundSize: '48px 48px' }} />
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(ellipse at 50% 50%, rgba(13,148,136,0.15) 0%, transparent 60%)' }} />

        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: 'rgba(13,148,136,0.14)', border: '1px solid rgba(13,148,136,0.3)',
            padding: '5px 14px', borderRadius: 20,
            fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em',
            textTransform: 'uppercase', color: '#14b8a8', marginBottom: 22,
            animation: 'fadeUp 0.6s 0.1s both',
          }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#14b8a8', flexShrink: 0, animation: 'pulseGlow 2.4s ease-in-out infinite' }} />
            The People Behind the Mission
          </div>
          <h1 style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 'clamp(2.4rem, 4.5vw, 3.8rem)',
            fontWeight: 700, lineHeight: 1.12,
            color: '#ffffff', letterSpacing: '-0.03em',
            animation: 'fadeUp 0.65s 0.2s both',
          }}>
            Meet Our Team
          </h1>
          <p style={{
            marginTop: 18, fontSize: '1rem', fontWeight: 300, lineHeight: 1.8,
            color: 'rgba(200,223,244,0.7)', maxWidth: 540,
            animation: 'fadeUp 0.65s 0.35s both',
          }}>
            A dedicated group of healthcare professionals, technologists, and innovators committed to rebuilding India's healthcare infrastructure with purpose and precision.
          </p>
        </div>
      </section>

      {/* Team groups */}
      <section style={{ padding: '80px 6vw 96px', background: '#f4f8fd' }}>
        {TEAM.map(({ group, members }) => (
          <div key={group} ref={reveal} style={{ marginBottom: 80 }}>
            <div style={{
              fontFamily: "'Cormorant Garamond', serif",
              fontSize: '1.8rem', fontWeight: 700,
              color: '#07112e', marginBottom: 40,
              paddingBottom: 16,
              borderBottom: '2px solid rgba(13,148,136,0.1)',
              display: 'inline-block',
            }}>{group}</div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 24 }}>
              {members.map(m => (
                <div key={m.name} style={{
                  background: '#ffffff', borderRadius: 18, padding: '32px 28px',
                  boxShadow: '0 4px 24px rgba(11,26,63,0.07)',
                  border: '1px solid #c2d6ec',
                  transition: 'transform 0.2s, box-shadow 0.2s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 8px 40px rgba(11,26,63,0.13)'; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '0 4px 24px rgba(11,26,63,0.07)'; }}
                >
                  <div style={{
                    width: 72, height: 72, borderRadius: '50%',
                    background: m.gradient,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: '2rem', fontWeight: 700, color: '#ffffff', marginBottom: 20,
                  }}>{m.initials}</div>
                  <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.4rem', fontWeight: 700, color: '#071228', marginBottom: 4 }}>{m.name}</div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#0047ab', marginBottom: 14 }}>{m.role}</div>
                  <p style={{ fontSize: '0.87rem', lineHeight: 1.65, color: '#3d5070' }}>{m.desc}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
        @keyframes fadeUp { from { opacity:0; transform:translateY(22px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 0 rgba(20,184,166,0.6); } 50% { box-shadow:0 0 0 6px rgba(20,184,166,0); } }
      `}</style>

      <Footer />
    </div>
  );
};

export default TeamPage;