import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Footer from '../../components/common/Footer';

const INTERNS = [
  {
    name: 'Virat Gupta',
    initials: 'VG',
    photo: '/assets/interns/virat-gupta.jpg',
    status: 'B.Tech from Delhi Technological University',
    section: 'Research & Development',
    certId: 'INTAM09',
    batch: 'Oct 2026',
    startDate: '01 Jul 2026',
    endDate: '31 Oct 2026',
    project:
      'Contributed to developing a machine learning algorithm for medical diagnosis triage, supporting accurate, data-driven patient prioritization.',
    expandable: false,
  },
  {
    name: 'Kanishka Garg',
    initials: 'KG',
    photo: '/assets/interns/kanishka-garg.jpg',
    status: 'B.Tech from Delhi Technological University',
    section: 'Software Development',
    certId: 'INTWEB05',
    batch: 'Aug 2026',
    startDate: '22 May 2026',
    endDate: '22 Aug 2026',
    project:
      'Built responsive, accessible frontend interfaces for a healthcare platform using React, Vite, and Tailwind CSS. Focused on developing and optimizing core patient-facing screens for seamless functionality and consistent UI, alongside supporting backend contributions.',
    expandable: true,
  },
  {
    name: 'Aaditya',
    initials: 'A',
    photo: '/assets/interns/aaditya.jpg',
    status: 'B.Tech from Delhi Technological University',
    section: 'Software Development',
    certId: 'INTWEB10',
    batch: 'Nov 2026',
    startDate: '24 Jun 2026',
    endDate: '10 Nov 2026',
    project:
      'Built the initial mobile application using React Native, implementing core registration and onboarding screens. Translated internal prototypes and existing web workflows into a responsive, mobile-first experience with structured UI and smooth navigation.',
    expandable: false,
  },
  {
    name: 'Tarlana Vikas',
    initials: 'TV',
    photo: '/assets/interns/tarlana-vikas.jpg',
    status: 'B.Tech from Delhi Technological University',
    section: 'Website and Development',
    certId: 'INTWEB06',
    batch: 'Mar 2026',
    startDate: '01 Feb 2026',
    endDate: '31 Mar 2026',
    project:
      'Engineered a role-based healthcare web application using React, Node.js, and MongoDB, deploying unified dashboards for Doctors, Patients, Partners, and Admins.',
    expandable: false,
  },
  {
    name: 'Omar Saine',
    initials: 'OS',
    photo: '/assets/interns/omar-saine.jpg',
    status: 'Business Development Manager at The Hub Limited, The Gambia',
    section: 'Business Research & Strategy Growth',
    certId: 'INTMR01',
    batch: 'Aug 2026',
    startDate: '13 Jun 2026',
    endDate: '13 Aug 2026',
    project:
      'Conducted HealthTech market research and competitive analysis, evaluating industry trends, rival business models, and product positioning. Applied strategic frameworks to uncover market gaps and shape actionable recommendations for business development and long-term growth.',
    expandable: true,
  },
];

const InternCard = ({ intern }) => {
  const [expanded, setExpanded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article className="intern-card">
      <div className="intern-top">
        <div className="intern-avatar-wrap">
          {!imgFailed && intern.photo ? (
            <img
              src={intern.photo}
              alt={`Photo of ${intern.name}`}
              className="intern-avatar"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="intern-avatar" aria-hidden="true">
              {intern.initials}
            </div>
          )}
        </div>
        <div>
          <h3 className="intern-name">{intern.name}</h3>
          <p className="intern-status">{intern.status}</p>
        </div>
      </div>

      <div className="intern-chips">
        <span className="intern-chip team">{intern.section}</span>
        <span className="intern-chip">Cert: {intern.certId}</span>
      </div>

      <div>
        <p className="intern-label">Worked on</p>
        <p className={`intern-proj${intern.expandable && !expanded ? ' clamped' : ''}`}>
          {intern.project}
        </p>
        {intern.expandable && (
          <button
            type="button"
            className="intern-read-more"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? 'Show less' : 'Read more'}
          </button>
        )}
      </div>

      <div className="intern-foot">
        <span>
          {intern.startDate} – {intern.endDate}
        </span>
      </div>
    </article>
  );
};

const InternshipPage = () => {
  const [query, setQuery] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [certInput, setCertInput] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);

  const sections = useMemo(
    () => [...new Set(INTERNS.map((i) => i.section))].sort((a, b) => a.localeCompare(b)),
    [],
  );

  const batches = useMemo(
    () => [...new Set(INTERNS.map((i) => i.batch))].sort((a, b) => a.localeCompare(b)),
    [],
  );

  const filteredInterns = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INTERNS.filter((intern) => {
      if (selectedSection && intern.section !== selectedSection) return false;
      if (selectedBatch && intern.batch !== selectedBatch) return false;
      if (!q) return true;
      return [intern.name, intern.section, intern.project, intern.certId, intern.status, intern.batch]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [query, selectedSection, selectedBatch]);

  const handleVerify = (e) => {
    e.preventDefault();
    const cleaned = certInput.trim().toUpperCase();
    if (!cleaned) {
      setVerifyResult({
        ok: false,
        message: 'Enter the certificate ID printed on the certificate.',
      });
      return;
    }

    const match = INTERNS.find((i) => i.certId.toUpperCase() === cleaned);
    if (!match) {
      setVerifyResult({
        ok: false,
        message: 'No certificate found with this ID. Check the ID, or write to admin@oejaswasthsetu.com.',
      });
      return;
    }

    setVerifyResult({
      ok: true,
      intern: match,
    });
  };

  return (
    <div className="intern-page">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');

        .intern-page {
          --in-navy: #16265d;
          --in-blue: #2c5fa8;
          --in-sky: #3f76b5;
          --in-teal: #2a8c88;
          --in-bg: #f3f6fa;
          --in-surface: #ffffff;
          --in-tint: #e9f0fa;
          --in-line: #d5dce6;
          --in-ink: #16265d;
          --in-text: #33405c;
          --in-muted: #66728c;
          --in-ok: #1f7a5c;
          --in-bad: #b33a3a;
          --in-display: "Newsreader", "Cormorant Garamond", Georgia, serif;
          --in-body: "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif;
          background: var(--in-bg);
          color: var(--in-text);
          font-family: var(--in-body);
          min-height: 100vh;
          display: flex;
          flex-direction: column;
        }
        .intern-wrap {
          max-width: 1180px;
          margin: 0 auto;
          padding: 0 20px;
          width: 100%;
        }
        .intern-hero {
          background: var(--in-navy);
          color: #ffffff;
          padding: 44px 0 60px;
        }
        .intern-back-link {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #dbe6f6;
          text-decoration: none;
          font-size: 0.88rem;
          font-weight: 600;
          margin-bottom: 24px;
          padding: 6px 12px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.22);
          transition: background 0.2s, color 0.2s;
        }
        .intern-back-link:hover {
          background: rgba(255, 255, 255, 0.12);
          color: #ffffff;
        }
        .intern-eyebrow {
          font-size: 0.78rem;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: #a9c4ea;
          font-weight: 600;
          margin: 0 0 12px;
        }
        .intern-hero h1 {
          font-family: var(--in-display);
          font-weight: 600;
          font-size: clamp(2.2rem, 5vw, 3.6rem);
          line-height: 1.08;
          margin: 0 0 16px;
          color: #ffffff;
          max-width: 20ch;
        }
        .intern-hero-sub {
          max-width: 62ch;
          margin: 0;
          color: #dbe6f6;
          font-size: 1.05rem;
          line-height: 1.65;
        }
        .intern-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
          gap: 1px;
          background: var(--in-line);
          border: 1px solid var(--in-line);
          border-radius: 12px;
          overflow: hidden;
          margin-top: -28px;
          position: relative;
        }
        .intern-stat {
          background: var(--in-surface);
          padding: 18px 20px;
        }
        .intern-stat b {
          display: block;
          font-family: var(--in-display);
          font-size: 2rem;
          font-weight: 600;
          color: var(--in-navy);
          font-variant-numeric: tabular-nums;
          line-height: 1.1;
        }
        .intern-stat span {
          font-size: 0.85rem;
          color: var(--in-muted);
        }
        .intern-section {
          padding: 40px 0;
        }
        .intern-section h2 {
          font-family: var(--in-display);
          font-weight: 600;
          color: var(--in-ink);
          font-size: clamp(1.6rem, 3vw, 2.1rem);
          margin: 0 0 6px;
        }
        .intern-lead {
          color: var(--in-muted);
          margin: 0 0 22px;
          max-width: 62ch;
          font-size: 0.96rem;
        }
        .intern-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          margin-bottom: 22px;
        }
        .intern-filters input,
        .intern-filters select {
          font: inherit;
          font-size: 0.94rem;
          padding: 10px 12px;
          border: 1px solid var(--in-line);
          border-radius: 8px;
          background: var(--in-surface);
          color: var(--in-text);
          min-width: 0;
        }
        .intern-filters input {
          flex: 1 1 240px;
        }
        .intern-filters select {
          flex: 0 1 220px;
        }
        .intern-count {
          font-size: 0.9rem;
          color: var(--in-muted);
          margin-left: auto;
        }
        .intern-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
          gap: 18px;
          align-items: start;
        }
        .intern-card {
          background: var(--in-surface);
          border: 1px solid var(--in-line);
          border-radius: 12px;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
          transition: box-shadow 0.2s, transform 0.2s;
        }
        .intern-card:hover {
          box-shadow: 0 8px 24px rgba(22, 38, 93, 0.08);
          transform: translateY(-2px);
        }
        .intern-top {
          display: flex;
          gap: 14px;
          align-items: center;
        }
        .intern-avatar-wrap {
          position: relative;
          width: 64px;
          height: 64px;
          flex: none;
        }
        .intern-avatar {
          width: 64px;
          height: 64px;
          border-radius: 50%;
          flex: none;
          object-fit: cover;
          background: var(--in-tint);
          color: var(--in-blue);
          display: grid;
          place-items: center;
          font-weight: 700;
          font-size: 1.25rem;
        }
        .intern-name {
          font-family: var(--in-body);
          font-weight: 700;
          color: var(--in-ink);
          margin: 0;
          font-size: 1.05rem;
          line-height: 1.3;
        }
        .intern-status {
          margin: 2px 0 0;
          font-size: 0.86rem;
          color: var(--in-muted);
          line-height: 1.45;
        }
        .intern-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .intern-chip {
          font-size: 0.76rem;
          font-weight: 600;
          padding: 3px 10px;
          border-radius: 999px;
          background: var(--in-tint);
          color: var(--in-blue);
        }
        .intern-chip.team {
          background: #e3f2ef;
          color: var(--in-teal);
        }
        .intern-label {
          font-size: 0.72rem;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--in-muted);
          font-weight: 600;
          margin: 0;
        }
        .intern-proj {
          margin: 4px 0 0;
          font-size: 0.92rem;
          line-height: 1.6;
          color: var(--in-text);
          white-space: pre-line;
        }
        .intern-proj.clamped {
          display: -webkit-box;
          -webkit-line-clamp: 5;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .intern-read-more {
          background: none;
          border: 0;
          padding: 4px 0 0;
          font: inherit;
          font-size: 0.84rem;
          font-weight: 600;
          color: var(--in-blue);
          cursor: pointer;
        }
        .intern-read-more:hover {
          text-decoration: underline;
        }
        .intern-foot {
          margin-top: auto;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          padding-top: 10px;
          border-top: 1px solid var(--in-line);
          font-size: 0.82rem;
          color: var(--in-muted);
        }
        .intern-empty {
          grid-column: 1 / -1;
          text-align: center;
          color: var(--in-muted);
          padding: 40px 0;
        }
        .intern-verify {
          background: var(--in-surface);
          border: 1px solid var(--in-line);
          border-radius: 14px;
          padding: 28px;
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 28px;
          align-items: start;
        }
        .intern-verify form {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }
        .intern-verify input {
          flex: 1 1 220px;
          font: inherit;
          padding: 11px 12px;
          border: 1px solid var(--in-line);
          border-radius: 8px;
          min-width: 0;
          background: #ffffff;
          color: var(--in-text);
        }
        .intern-btn {
          font: inherit;
          font-weight: 600;
          background: var(--in-blue);
          color: #ffffff;
          border: 0;
          border-radius: 8px;
          padding: 11px 18px;
          cursor: pointer;
          text-decoration: none;
          display: inline-block;
        }
        .intern-btn:hover {
          background: var(--in-navy);
        }
        .intern-result {
          margin-top: 14px;
          font-size: 0.95rem;
          padding: 12px 14px;
          border-radius: 8px;
          line-height: 1.55;
        }
        .intern-result.ok {
          background: #e4f3ec;
          color: var(--in-ok);
        }
        .intern-result.no {
          background: #f8e7e7;
          color: var(--in-bad);
        }
        .intern-cta {
          background: var(--in-tint);
          border-radius: 14px;
          padding: 32px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 20px;
          flex-wrap: wrap;
          margin-bottom: 56px;
        }
        .intern-cta h3 {
          font-family: var(--in-display);
          font-size: 1.65rem;
          font-weight: 600;
          color: var(--in-ink);
          margin: 0 0 4px;
        }
        .intern-cta p {
          margin: 0;
          color: var(--in-muted);
        }
        @media (max-width: 760px) {
          .intern-verify {
            grid-template-columns: 1fr;
          }
          .intern-count {
            margin-left: 0;
          }
          .intern-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      {/* Header Band */}
      <header className="intern-hero">
        <div className="intern-wrap">
          <Link to="/" className="intern-back-link">
            ← Back to Home
          </Link>
          <p className="intern-eyebrow">Oeja Swasthsetu · Internship Programme</p>
          <h1>Our Intern Alumni</h1>
          <p className="intern-hero-sub">
            Students who completed an internship with us and helped rebuild India&apos;s healthcare
            infrastructure: through field research in hospitals, product building, outreach and
            design.
          </p>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {/* Stats Strip */}
        <div className="intern-wrap">
          <div className="intern-stats" aria-label="Programme numbers">
            <div className="intern-stat">
              <b>{INTERNS.length}</b>
              <span>Interns completed</span>
            </div>
            <div className="intern-stat">
              <b>{sections.length}</b>
              <span>Sections</span>
            </div>
            <div className="intern-stat">
              <b>{INTERNS.length}</b>
              <span>Certificates issued</span>
            </div>
            <div className="intern-stat">
              <b>{batches.length}</b>
              <span>Batches</span>
            </div>
          </div>
        </div>

        {/* Meet the Interns */}
        <section className="intern-section">
          <div className="intern-wrap">
            <h2>Meet the interns</h2>
            <p className="intern-lead">
              Search by name, section, work, or status, or filter by section and batch.
            </p>

            <div className="intern-filters">
              <input
                type="search"
                aria-label="Search interns"
                placeholder="Search name, project, certificate ID or status"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select
                aria-label="Filter by section"
                value={selectedSection}
                onChange={(e) => setSelectedSection(e.target.value)}
              >
                <option value="">All sections</option>
                {sections.map((section) => (
                  <option key={section} value={section}>
                    {section}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by batch"
                value={selectedBatch}
                onChange={(e) => setSelectedBatch(e.target.value)}
              >
                <option value="">All batches</option>
                {batches.map((batch) => (
                  <option key={batch} value={batch}>
                    {batch}
                  </option>
                ))}
              </select>
              <span className="intern-count" aria-live="polite">
                {filteredInterns.length} of {INTERNS.length} interns
              </span>
            </div>

            <div className="intern-grid">
              {filteredInterns.length === 0 ? (
                <p className="intern-empty">No interns match your search.</p>
              ) : (
                filteredInterns.map((intern) => (
                  <InternCard key={intern.certId} intern={intern} />
                ))
              )}
            </div>
          </div>
        </section>

        {/* Verify a Certificate */}
        <section className="intern-section" id="verify">
          <div className="intern-wrap">
            <div className="intern-verify">
              <div>
                <h2>Verify a certificate</h2>
                <p className="intern-lead" style={{ marginBottom: 0 }}>
                  Employers and colleges can check an Oeja Swasthsetu internship certificate. Enter
                  the certificate ID printed on it.
                </p>
              </div>
              <div>
                <form onSubmit={handleVerify} noValidate>
                  <input
                    placeholder="e.g. INTAM09"
                    aria-label="Certificate ID"
                    autoComplete="off"
                    value={certInput}
                    onChange={(e) => setCertInput(e.target.value)}
                  />
                  <button type="submit" className="intern-btn">
                    Verify
                  </button>
                </form>

                {verifyResult && (
                  <div
                    role="status"
                    className={`intern-result ${verifyResult.ok ? 'ok' : 'no'}`}
                  >
                    {verifyResult.ok ? (
                      <>
                        Valid certificate. <b>{verifyResult.intern.name}</b> completed the{' '}
                        <b>{verifyResult.intern.section}</b> internship from{' '}
                        {verifyResult.intern.startDate} to {verifyResult.intern.endDate}.
                      </>
                    ) : (
                      verifyResult.message
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <div className="intern-wrap">
          <div className="intern-cta">
            <div>
              <h3>Want to intern with us?</h3>
              <p>We take students for research, outreach, tech and design roles.</p>
            </div>
            <Link to="/careers" className="intern-btn">
              See open roles
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default InternshipPage;
