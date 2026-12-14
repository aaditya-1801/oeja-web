import { useEffect, useRef } from 'react';
import Footer from '../../components/common/Footer';

const phaseColors = {
  completed:    { bg: 'rgba(5,150,105,0.1)',   border: 'rgba(5,150,105,0.25)',   dot: '#059669', text: '#059669' },
  'in-progress':{ bg: 'rgba(217,119,6,0.08)',  border: 'rgba(217,119,6,0.25)',   dot: '#d97706', text: '#d97706' },
  pending:      { bg: 'rgba(148,163,184,0.08)', border: 'rgba(148,163,184,0.2)', dot: '#94a3b8', text: '#94a3b8' },
};
const phaseLabel = { completed: 'Completed', 'in-progress': 'In Progress', pending: 'Pending' };

const PROJECTS_AI = [
  {
    initials: 'AA', name: 'Ms. Anjali Aggarwal', role: 'Chief Research Officer',
    avatarGrad: 'linear-gradient(135deg,#1b6ca8,#4a7ab5)',
    title: 'Symptom-to-Department Classification Model',
    subtitle: 'Intelligent symptom analysis for accurate department routing in healthcare facilities',
    desc: 'Developing a natural language processing model that analyzes patient symptom descriptions in multiple Indian languages and predicts the appropriate medical department for consultation. Uses a custom-trained transformer architecture with domain-specific fine-tuning on Indian healthcare data.',
    progress: 70, updated: '29 March 2026',
    phases: [
      { name: 'Data Collection', state: 'completed' }, { name: 'Model Training', state: 'completed' },
      { name: 'Initial Build', state: 'completed' }, { name: 'Testing Phase', state: 'in-progress' },
      { name: 'Fine-Tuning', state: 'pending' }, { name: 'Validation', state: 'pending' },
    ],
    objectives: ['Complete validation testing across 1,000+ real patient symptom cases', 'Achieve 92%+ classification accuracy across all major department categories', 'Optimize model for multilingual support with Hindi, Bengali, Tamil, Telugu', 'Reduce inference latency to under 200ms for real-time clinical use'],
    tags: ['NLP', 'Transformers', 'Multi-Lingual', 'Classification'],
  },
  {
    initials: 'AT', name: 'Ms. Aashna', role: 'Research Officer (Lead)',
    avatarGrad: 'linear-gradient(135deg,#2d4a7c,#4a7ab5)',
    title: 'Brain Tumor Detection Model',
    subtitle: 'Deep learning model for automated MRI-based brain tumor identification and classification',
    desc: 'Building a convolutional neural network for detecting and classifying brain tumors from MRI scans. Employs advanced image processing techniques including data augmentation, attention mechanisms, and ensemble learning to achieve clinical-grade accuracy.',
    progress: 55, updated: '27 March 2026',
    phases: [
      { name: 'Dataset Prep', state: 'completed' }, { name: 'Architecture Design', state: 'completed' },
      { name: 'Model Training', state: 'completed' }, { name: 'Performance Testing', state: 'in-progress' },
      { name: 'Fine-Tuning', state: 'pending' }, { name: 'Clinical Validation', state: 'pending' },
    ],
    objectives: ['Achieve 94%+ sensitivity in tumor detection on validation dataset', 'Reduce false positive rate below 5% for clinical deployment readiness', 'Implement tumor size estimation and boundary segmentation features', 'Optimize model for edge deployment with <50MB model size'],
    tags: ['Computer Vision', 'CNN', 'MRI Analysis', 'Medical Imaging'],
  },
  {
    initials: 'VY', name: 'Mr. Vikash Yadav', role: 'Research Officer',
    avatarGrad: 'linear-gradient(135deg,#7a5c3a,#a67c52)',
    title: 'Chest X-Ray Analysis with Explainable AI',
    subtitle: 'Multi-disease detection in chest X-rays with interpretable heat-map visualizations',
    desc: 'Developing a multi-label classification system for chest X-ray analysis that detects 14+ thoracic conditions with explainable AI outputs. Uses Grad-CAM visualization to highlight regions of interest, making AI predictions interpretable for clinical review.',
    progress: 48, updated: '28 March 2026',
    phases: [
      { name: 'Literature Review', state: 'completed' }, { name: 'Dataset Curation', state: 'completed' },
      { name: 'Model Development', state: 'in-progress' }, { name: 'X-AI Integration', state: 'in-progress' },
      { name: 'Testing', state: 'pending' }, { name: 'Clinical Trials', state: 'pending' },
    ],
    objectives: ['Build multi-disease classifier for 14 common thoracic conditions', 'Implement Grad-CAM heat mapping with anatomical region detection', 'Develop pain point localization system with pixel-level precision', 'Create explainability dashboard for clinical interpretation workflow'],
    tags: ['Explainable AI', 'Grad-CAM', 'Multi-Label', 'Radiology'],
  },
];

const PROJECTS_ENG = [
  {
    initials: 'PY', name: 'Mr. Prabhat Yadav', role: 'Web Application Head',
    avatarGrad: 'linear-gradient(135deg,#1a3a8f,#07112e)',
    title: 'Unified Healthcare Platform Development',
    subtitle: 'Full-stack web application integrating AI models, patient records, and care coordination',
    desc: 'Engineering the core web application that serves as the central interface for patients, healthcare providers, and administrators. Integrates radiology review workflows, manages ABHA-linked health records, and orchestrates the OejaRekha verified hospital companion network.',
    progress: 65, updated: '29 March 2026',
    phases: [
      { name: 'Architecture Design', state: 'completed' }, { name: 'Frontend Framework', state: 'completed' },
      { name: 'Backend APIs', state: 'completed' }, { name: 'AI Model Integration', state: 'in-progress' },
      { name: 'ABHA Integration', state: 'in-progress' }, { name: 'Security Audit', state: 'pending' },
    ],
    objectives: ['Complete integration of all AI diagnostic models via RESTful APIs', 'Implement ABHA authentication and health record synchronization', 'Build Progressive Web App (PWA) for offline functionality in rural areas', 'Deploy multi-language support system with regional language coverage'],
    tags: ['React.js', 'Node.js', 'PostgreSQL', 'REST APIs', 'PWA'],
    isEng: true,
  },
];

function ProjectCard({ p }) {
  const c = p.isEng ? '#0047ab' : '#0d9488';
  return (
    <article style={{
      background: '#ffffff', borderRadius: 20,
      border: '1px solid #c2d6ec', borderTop: `3px solid ${c}`,
      boxShadow: '0 4px 28px rgba(11,26,63,0.07)',
      overflow: 'hidden', marginBottom: 28,
    }}>
      <div style={{ padding: 'clamp(18px, 4vw, 28px) clamp(16px, 4vw, 32px) 22px', borderBottom: '1px solid #c2d6ec' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ width: 44, height: 44, borderRadius: '50%', background: p.avatarGrad, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Cormorant Garamond', serif", fontSize: '1.1rem', fontWeight: 700, color: '#fff', flexShrink: 0 }}>{p.initials}</div>
          <div>
            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#071228' }}>{p.name}</div>
            <div style={{ fontSize: '0.75rem', color: '#3d5070' }}>{p.role}</div>
          </div>
        </div>
        <h3 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.35rem', fontWeight: 700, color: '#071228', marginBottom: 6 }}>{p.title}</h3>
        <p style={{ fontSize: '0.83rem', color: '#3d5070', lineHeight: 1.5 }}>{p.subtitle}</p>
      </div>

      <div style={{ padding: 'clamp(18px, 4vw, 24px) clamp(16px, 4vw, 32px) clamp(20px, 4vw, 32px)' }}>
        <p style={{ fontSize: '0.88rem', color: '#3d5070', lineHeight: 1.75, marginBottom: 24 }}>{p.desc}</p>

        {/* Progress bar */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#3d5070' }}>Overall Development Progress</span>
            <span style={{ fontSize: '0.88rem', fontWeight: 700, color: c }}>{p.progress}%</span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: '#c2d6ec' }}>
            <div style={{ height: '100%', width: `${p.progress}%`, borderRadius: 4, background: `linear-gradient(90deg, ${c}, ${c}99)` }} />
          </div>
          <div style={{ fontSize: '0.72rem', color: '#3d5070', marginTop: 6 }}>Last updated: {p.updated}</div>
        </div>

        {/* Phases */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8, marginBottom: 24 }}>
          {p.phases.map(ph => {
            const s = phaseColors[ph.state];
            return (
              <div key={ph.name} style={{ background: s.bg, border: `1px solid ${s.border}`, borderRadius: 8, padding: '10px 12px' }}>
                {ph.state === 'completed' && <span style={{ fontSize: '0.7rem', color: s.dot }}>✓ </span>}
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#071228', marginBottom: 2 }}>{ph.name}</div>
                <div style={{ fontSize: '0.68rem', color: s.text, fontWeight: 600 }}>{phaseLabel[ph.state]}</div>
              </div>
            );
          })}
        </div>

        {/* Objectives */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#3d5070', marginBottom: 12 }}>Current Objectives & Targets</div>
          {p.objectives.map((obj, i) => (
            <div key={i} style={{ display: 'flex', gap: 12, marginBottom: 10, alignItems: 'flex-start' }}>
              <div style={{ width: 24, height: 24, borderRadius: '50%', flexShrink: 0, background: `${c}15`, border: `1px solid ${c}30`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.7rem', fontWeight: 700, color: c }}>{i + 1}</div>
              <span style={{ fontSize: '0.85rem', color: '#3d5070', lineHeight: 1.6 }}>{obj}</span>
            </div>
          ))}
        </div>

        {/* Tags — plain text, no badges */}
        <p style={{ fontSize: '0.82rem', color: '#3d5070' }}>
          {p.tags.join(' · ')}
        </p>
      </div>
    </article>
  );
}

const ResearchPage = () => {
  const revealRefs = useRef([]);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.style.opacity = '1'; entry.target.style.transform = 'translateY(0)'; observer.unobserve(entry.target); }
      });
    }, { threshold: 0.08 });
    revealRefs.current.forEach(el => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const reveal = (el) => {
    if (!el || revealRefs.current.includes(el)) return;
    el.style.opacity = '0'; el.style.transform = 'translateY(28px)';
    el.style.transition = 'opacity 0.65s ease, transform 0.65s ease';
    revealRefs.current.push(el);
  };

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif", background: '#f4f8fd', color: '#071228', overflowX: 'hidden' }}>

      {/* Hero */}
      <header style={{ padding: 'clamp(48px, 8vw, 96px) 6vw 56px', background: 'linear-gradient(135deg, #07112e 0%, #0a1f50 60%, #1a3a8f 100%)', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(93,160,208,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(93,160,208,0.04) 1px,transparent 1px)', backgroundSize: '48px 48px' }} />
        <div style={{ position: 'absolute', top: -80, right: -80, width: 400, height: 400, borderRadius: '50%', background: 'radial-gradient(circle, rgba(13,148,136,0.12) 0%, transparent 70%)', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', zIndex: 1, maxWidth: 1120, margin: '0 auto' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(13,148,136,0.14)', border: '1px solid rgba(13,148,136,0.3)', padding: '5px 14px', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', color: '#14b8a8', marginBottom: 22, animation: 'fadeUp 0.6s 0.1s both' }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#14b8a8', flexShrink: 0, animation: 'pulseGlow 2.4s ease-in-out infinite' }} />
            Research &amp; Development Portfolio
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(2.4rem, 4.5vw, 3.8rem)', fontWeight: 700, lineHeight: 1.12, color: '#ffffff', letterSpacing: '-0.03em', maxWidth: 760, animation: 'fadeUp 0.65s 0.2s both' }}>
            Building India&apos;s Healthcare Infrastructure Through Research
          </h1>
          <p style={{ marginTop: 18, fontSize: '1rem', fontWeight: 300, lineHeight: 1.8, color: 'rgba(200,223,244,0.78)', maxWidth: 620, animation: 'fadeUp 0.65s 0.35s both' }}>
            A transparent view into our research pipeline, development progress, and team structure across AI Clinical Intelligence, Medical Imaging, and Platform Engineering.
          </p>
          <div style={{ display: 'flex', gap: 36, marginTop: 40, paddingTop: 28, borderTop: '1px solid rgba(255,255,255,0.1)', flexWrap: 'wrap', animation: 'fadeUp 0.65s 0.5s both' }}>
            {[{ num: '4', label: 'Active Projects' }, { num: '7', label: 'Research Team' }, { num: '59%', label: 'Avg. Progress' }, { num: "Aug '26", label: 'Last Updated' }].map(s => (
              <div key={s.label}>
                <div style={{ fontSize: '0.66rem', fontFamily: "'JetBrains Mono', monospace", color: 'rgba(200,223,244,0.55)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>{s.label}</div>
                <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '2rem', fontWeight: 700, color: '#dfc06e', lineHeight: 1 }}>{s.num}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* AI Research */}
      <section ref={reveal} style={{ padding: '72px 6vw', background: '#f7f9fc' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ marginBottom: 44, borderLeft: '3px solid #c9a84c', paddingLeft: 20 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#0047ab', padding: '5px 14px', borderRadius: 20, fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#ffffff', marginBottom: 14 }}>Research &amp; Development</span>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(1.8rem, 3vw, 2.6rem)', fontWeight: 700, color: '#07112e', marginBottom: 12 }}>AI Research &amp; Model Development</h2>
          <p style={{ fontSize: '0.94rem', color: '#3d5070', lineHeight: 1.7, maxWidth: 640 }}>Our research division is developing foundational AI models for symptom analysis, medical imaging, and diagnostic support. Each project follows rigorous research methodology with transparent progress tracking and measurable objectives.</p>
        </div>
        {PROJECTS_AI.map(p => <ProjectCard key={p.title} p={p} />)}
        </div>
      </section>

      {/* Divider */}
      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 16, padding: '0 6vw' }}>
        <div style={{ flex: 1, height: 1, background: '#d5e2f0' }} />
        <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#3d5070', padding: '10px 18px', background: '#ffffff', borderRadius: 20, border: '1px solid #d5e2f0', whiteSpace: 'nowrap' }}>Platform Engineering</div>
        <div style={{ flex: 1, height: 1, background: '#d5e2f0' }} />
      </div>

      {/* Engineering */}
      <section ref={reveal} style={{ padding: '72px 6vw 96px', background: '#ffffff' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        <div style={{ marginBottom: 44 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(0,71,171,0.07)', border: '1px solid rgba(0,71,171,0.2)', padding: '4px 12px', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#0047ab', marginBottom: 16 }}>Platform Engineering</span>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(1.8rem, 3vw, 2.6rem)', fontWeight: 700, color: '#07112e', marginBottom: 12 }}>Web Application &amp; Integration Development</h2>
          <p style={{ fontSize: '0.94rem', color: '#475b75', lineHeight: 1.7, maxWidth: 640 }}>Building the unified healthcare platform that connects radiology review, patient records, doctor consultations, and hospital companion networks into a seamless, ABHA-integrated experience.</p>
        </div>
        {PROJECTS_ENG.map(p => <ProjectCard key={p.title} p={p} />)}
        </div>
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

export default ResearchPage;