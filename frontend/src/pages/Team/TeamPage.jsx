import { useEffect, useRef } from 'react';
import Footer from '../../components/common/Footer';

const TEAM = [
  {
    group: 'Advisors',
    members: [
      {
        photo: '/assets/team/anjana-gupta.jpg',
        initials: 'AG',
        name: 'Prof. Anjana Gupta',
        subtitle: 'Professor, Department of Applied Mathematics,\nDelhi Technological University, Delhi',
        role: 'ADVISOR',
        desc: "Distinguished academician whose pioneering research spans intelligent systems and computational decision making. Her work in Multicriteria Group Decision Making and Fuzzy Logic continues to influence both academic theory and applied engineering, directly informing Oeja's AI driven health triage architecture.",
        gradient: 'linear-gradient(135deg, #0d9488, #14b8a8)',
      },
      {
        photo: '/assets/team/goonjan-jain.jpg',
        initials: 'GJ',
        name: 'Dr. Goonjan Jain',
        subtitle: 'Assistant Professor, Mathematics & Computing,\nDepartment of Applied Mathematics,\nDelhi Technological University, Delhi',
        role: 'ADVISOR',
        desc: "An accomplished researcher bridging language intelligence and mathematical precision. Dr. Jain's expertise in Natural Language Processing and Information Retrieval empowers Oeja to extract actionable clinical insights from unstructured health data, while her Mathematical Optimization background strengthens algorithmic decision systems across the platform.",
        gradient: 'linear-gradient(135deg, #7c3aed, #a78bfa)',
      },
    ],
  },
  {
    group: 'Leadership',
    members: [
      {
        photo: '/assets/team/rohit-raghav.jpg',
        initials: 'RR',
        name: 'Mr. Rohit Raghav',
        role: 'FOUNDER & CEO',
        desc: "Visionary leader with expertise in healthcare technology and research infrastructure. A Research Scholar at Delhi Technological University, driving Oeja's mission to create trust based, accessible healthcare solutions across India with a research focused strategy.",
        gradient: 'linear-gradient(135deg, #0047ab, #1b6ca8)',
      },
      {
        photo: '/assets/team/gopal-ram-arya.jpg',
        initials: 'GR',
        name: 'Mr. Gopal Ram Arya',
        role: 'DIRECTOR',
        desc: 'Strategic director overseeing operational excellence and organizational growth. Brings 35 years of Government Banking experience and ensures alignment of company vision with market execution.',
        gradient: 'linear-gradient(135deg, #4a7ab5, #5da0d0)',
      },
    ],
  },
  {
    group: 'Research & Innovation',
    members: [
      {
        photo: null,
        initials: 'AA',
        name: 'Ms. Anjali Aggrawal',
        role: 'CHIEF RESEARCH OFFICER',
        desc: "Leading all research initiatives in Screening & Triage System and health intelligence. PhD level expertise in medical research methodologies, ensuring Oeja's products are backed by rigorous scientific validation and evidence based protocols.",
        gradient: 'linear-gradient(135deg, #0d9488, #14b8a8)',
      },
      {
        photo: null,
        initials: 'AK',
        name: 'Mr. Awinish Kumar',
        role: 'CHIEF TECHNOLOGY OFFICER',
        desc: "Architect of Oeja's technical infrastructure and product roadmap. Expert in scalable systems, cloud architecture, and AI integration. Drives technological innovation while ensuring security, compliance, and seamless ABHA integration.",
        gradient: 'linear-gradient(135deg, #0047ab, #1a3a8f)',
      },
      {
        photo: null,
        initials: 'A',
        name: 'Ms. Aashna',
        role: 'RESEARCH OFFICER',
        desc: "Contributing to clinical research and protocol development. Specializes in data analysis and research methodologies, ensuring Oeja's diagnostics and health records meet international standards and ethical guidelines.",
        gradient: 'linear-gradient(135deg, #0047ab, #1a3a8f)',
      },
      {
        photo: '/assets/team/vikash-yadav.jpg',
        initials: 'VY',
        name: 'Mr. Vikash Yadav',
        role: 'RESEARCH OFFICER',
        desc: "Focused on health data science and epidemiological research. Contributes to understanding patient cohorts and disease patterns across India, enhancing Oeja's intelligence capabilities and personalized health interventions.",
        gradient: 'linear-gradient(135deg, #7a5c3a, #a67c52)',
      },
    ],
  },
  {
    group: 'Operations & Finance',
    members: [
      {
        photo: '/assets/team/saurabh-raghav.jpg',
        initials: 'SR',
        name: 'Mr. Saurabh Raghav',
        role: 'FINANCE & MANAGEMENT',
        desc: "Manages financial planning, resource allocation, and organizational operations. Ensures sustainable growth while maintaining fiscal responsibility. Oversees investor relations and strategic partnerships for scaling Oeja's impact across India.",
        gradient: 'linear-gradient(135deg, #c9a84c, #dfc06e)',
      },
    ],
  },
  {
    group: 'Engineering',
    members: [
      {
        photo: '/assets/team/prabhat-yadav.jpg',
        initials: 'PY',
        name: 'Mr. Prabhat Yadav',
        role: 'WEB DEVELOPER',
        desc: "Building responsive and intuitive web interfaces for Oeja's platforms. Expert in modern web technologies and user experience design. Ensures seamless patient and provider interactions across all digital touchpoints.",
        gradient: 'linear-gradient(135deg, #0ea5e9, #06b6d4)',
      },
      {
        photo: '/assets/team/anjali-yadav.jpg',
        initials: 'AY',
        name: 'Ms. Anjali Yadav',
        role: 'DATABASE ENGINEER',
        desc: 'Designing and maintaining robust database systems for health records and patient data. Ensures data integrity, security, and optimal performance with DPDP-aligned storage architecture for sensitive health information.',
        gradient: 'linear-gradient(135deg, #ec4899, #f472b6)',
      },
      {
        photo: '/assets/team/yogesh-kumar.jpg',
        initials: 'YK',
        name: 'Mr. Yogesh Kumar',
        role: 'FRONTEND DEVELOPER',
        desc: 'Creating engaging and accessible user interfaces for patients, healthcare providers, and administrators. Passionate about designing intuitive experiences that make healthcare more accessible to every Indian.',
        gradient: 'linear-gradient(135deg, #f59e0b, #f97316)',
      },
    ],
  },
];

const MemberCard = ({ m }) => {
  const hasSubtitle = !!m.subtitle;
  const avatarRef = useRef(null);
  const fallbackRef = useRef(null);

  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: 18,
        padding: '36px 28px 32px',
        boxShadow: '0 4px 24px rgba(11,26,63,0.07)',
        border: '1px solid #c2d6ec',
        transition: 'transform 0.2s, box-shadow 0.2s',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.transform = 'translateY(-4px)';
        e.currentTarget.style.boxShadow = '0 8px 40px rgba(11,26,63,0.13)';
        e.currentTarget.style.borderColor = '#14b8a8';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.transform = '';
        e.currentTarget.style.boxShadow = '0 4px 24px rgba(11,26,63,0.07)';
        e.currentTarget.style.borderColor = '#c2d6ec';
      }}
    >
      {/* Avatar */}
      <div style={{
        width: 96, height: 96, borderRadius: '50%',
        border: '3px solid #14b8a8',
        overflow: 'hidden',
        marginBottom: 20,
        flexShrink: 0,
        background: m.gradient,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {m.photo ? (
          <img
            ref={avatarRef}
            src={m.photo}
            alt={m.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            onError={() => {
              if (avatarRef.current) avatarRef.current.style.display = 'none';
              if (fallbackRef.current) fallbackRef.current.style.display = 'flex';
            }}
          />
        ) : null}
        <span
          ref={fallbackRef}
          style={{
            display: m.photo ? 'none' : 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: '1.8rem',
            fontWeight: 700,
            color: '#ffffff',
          }}
        >{m.initials}</span>
      </div>

      {/* Name */}
      <div style={{
        fontFamily: "'Cormorant Garamond', serif",
        fontSize: '1.35rem', fontWeight: 700, color: '#071228', marginBottom: 4,
      }}>{m.name}</div>

      {/* Subtitle for advisors */}
      {hasSubtitle && (
        <div style={{
          fontSize: '0.8rem', color: '#6b7f99', lineHeight: 1.65,
          marginBottom: 8, whiteSpace: 'pre-line',
        }}>{m.subtitle}</div>
      )}

      {/* Role badge — plain teal uppercase text, no pill */}
      <div style={{
        fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.1em',
        color: '#0047ab',
        marginBottom: 16,
        marginTop: hasSubtitle ? 0 : 4,
      }}>{m.role}</div>

      {/* Description */}
      <p style={{ fontSize: '0.875rem', lineHeight: 1.7, color: '#3d5070', margin: 0 }}>{m.desc}</p>
    </div>
  );
};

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
        minHeight: '38vh',
        display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center',
        padding: 'clamp(48px, 8vw, 88px) 6vw 64px',
        background: 'linear-gradient(135deg, #07112e 0%, #0e2255 60%, #162d6e 100%)', textAlign: 'center',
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
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        {TEAM.map(({ group, members }) => (
          <div key={group} ref={reveal} style={{ marginBottom: 80 }}>

            {/* Section heading */}
            <div style={{ marginBottom: 40 }}>
              <div style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: '1.9rem', fontWeight: 700,
                color: '#07112e',
                marginBottom: 12,
              }}>{group}</div>
              <div style={{ width: 60, height: 2, background: '#c2d6ec', borderRadius: 2 }} />
            </div>

            <div
              className={
                members.length === 1
                  ? 'team-grid-1'
                  : members.length === 2
                  ? 'team-grid-2'
                  : 'team-grid-3'
              }
              style={{
                display: 'grid',
                gap: 24,
              }}
            >
              {members.map(m => <MemberCard key={m.name} m={m} />)}
            </div>
          </div>
        ))}
      </div>
      </section>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
        .team-grid-1 { grid-template-columns: 1fr; }
        .team-grid-2 { grid-template-columns: 1fr; }
        .team-grid-3 { grid-template-columns: 1fr; }
        @media (min-width: 640px) {
          .team-grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .team-grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (min-width: 1024px) {
          .team-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @keyframes fadeUp { from { opacity:0; transform:translateY(22px); } to { opacity:1; transform:translateY(0); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 0 rgba(20,184,166,0.6); } 50% { box-shadow:0 0 0 6px rgba(20,184,166,0); } }
      `}</style>

      <Footer />
    </div>
  );
};

export default TeamPage;