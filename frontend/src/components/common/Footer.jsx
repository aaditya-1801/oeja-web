import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const OejaLogo = () => (
  <img
    src="/footerlogo.png"
    alt="Oeja Swasthsetu"
    width="42"
    height="42"
    style={{ objectFit: 'contain' }}
  />
);

const Footer = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isHomePage = location.pathname === '/';

  const handleNavClick = (sectionId) => {
    if (!isHomePage) {
      navigate('/');
      setTimeout(() => {
        if (sectionId) {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 100);
    } else if (sectionId) {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const linkStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.86rem',
    fontWeight: 400,
    color: 'rgba(200,222,244,0.82)',
    textDecoration: 'none',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: 0,
    textAlign: 'left',
    transition: 'color 0.2s',
    display: 'block',
  };

  const colLabelStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.68rem',
    fontWeight: 700,
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    color: 'rgba(200,222,244,0.74)',
    marginBottom: 18,
    display: 'block',
    paddingBottom: 10,
    borderBottom: '1px solid rgba(255,255,255,0.08)',
  };

  const subLabelStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.64rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: 'rgba(200,222,244,0.66)',
    marginBottom: 4,
    display: 'block',
  };

  return (
    <>
      <style>{`
        .ft-link:hover { color: #ffffff !important; }
        .ft-social:hover { background: rgba(255,255,255,0.12) !important; border-color: rgba(255,255,255,0.24) !important; color: #ffffff !important; }
        .ft-cta:hover { background: #1a5cb8 !important; }
        @media(max-width:860px) {
          .ft-grid { grid-template-columns: 1fr 1fr !important; gap: 36px 24px !important; }
          .ft-brand { grid-column: 1/-1 !important; }
        }
        @media(max-width:540px) {
          .ft-grid { grid-template-columns: 1fr !important; gap: 28px !important; }
        }
      `}</style>

      <footer
        style={{
          background: '#040e24',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        <div style={{ maxWidth: 1360, margin: '0 auto', padding: '64px clamp(20px, 5vw, 56px) 0' }}>
          <div
            className="ft-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: '2.4fr 1.3fr 1.1fr 1.5fr',
              gap: '40px 48px',
              width: '100%',
              alignItems: 'start',
              paddingBottom: 52,
              borderBottom: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            {/* Brand Column */}
            <div className="ft-brand">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  marginBottom: 16,
                  cursor: 'pointer',
                }}
                onClick={() => handleNavClick('')}
              >
                <OejaLogo />
                <span
                  style={{
                    fontFamily: "'Cormorant Garamond', serif",
                    fontSize: '1.5rem',
                    fontWeight: 600,
                    color: '#ffffff',
                    letterSpacing: '-0.01em',
                  }}
                >
                  Oeja Swasthsetu
                </span>
              </div>

              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 400,
                  color: 'rgba(200,222,244,0.62)',
                  lineHeight: 1.7,
                  marginBottom: 14,
                }}
              >
                Oeja Swasthsetu Pvt. Ltd.
                <br />
                Registered · Uttarakhand, India
              </div>

              <p
                style={{
                  fontFamily: "'Cormorant Garamond', serif",
                  fontStyle: 'italic',
                  fontSize: '1rem',
                  fontWeight: 400,
                  color: 'rgba(200,222,244,0.68)',
                  lineHeight: 1.65,
                  maxWidth: 300,
                  marginBottom: 22,
                }}
              >
                Building India&apos;s clinical trust infrastructure — one verified layer at a time.
              </p>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  border: '1px solid rgba(45,212,191,0.32)',
                  background: 'rgba(13,148,136,0.1)',
                  padding: '6px 14px',
                  borderRadius: 999,
                  fontSize: '0.64rem',
                  fontWeight: 700,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: '#5eead4',
                }}
              >
                <span
                  style={{ width: 6, height: 6, borderRadius: '50%', background: '#2dd4bf' }}
                />
                ABDM Ready · DPDP Aligned
              </div>
            </div>

            {/* Products & Clinical Services */}
            <div>
              <span style={colLabelStyle}>Products</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                {['OejaScan', 'OejaRekha', 'OejaVault'].map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="ft-link"
                    style={linkStyle}
                    onClick={() => handleNavClick('products')}
                  >
                    {item}
                  </button>
                ))}
                <Link to="/askdoc" className="ft-link" style={linkStyle}>
                  AskDoc Instant Consult
                </Link>
                <Link to="/login" className="ft-link" style={linkStyle}>
                  Doctor Consultation
                </Link>
              </div>
            </div>

            {/* Company */}
            <div>
              <span style={colLabelStyle}>Company</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <Link to="/team" className="ft-link" style={linkStyle}>
                  Leadership
                </Link>
                <button
                  type="button"
                  className="ft-link"
                  style={linkStyle}
                  onClick={() => handleNavClick('about')}
                >
                  Mission
                </button>
                <Link to="/research" className="ft-link" style={linkStyle}>
                  Research &amp; R&amp;D
                </Link>
                <Link to="/careers" className="ft-link" style={linkStyle}>
                  Careers
                </Link>
                <Link to="/register-doctor" className="ft-link" style={linkStyle}>
                  Join as Doctor
                </Link>
                <Link to="/register-helper" className="ft-link" style={linkStyle}>
                  Apply as Rekha Helper
                </Link>
              </div>
            </div>

            {/* Connect */}
            <div>
              <span style={colLabelStyle}>Connect</span>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 22 }}>
                {[
                  { label: 'General & Clinical Support', email: 'admin@oejaswasthsetu.com' },
                  { label: 'Institutional & Investor', email: 'admin@oejaswasthsetu.com' },
                ].map((c) => (
                  <div key={c.label}>
                    <span style={subLabelStyle}>{c.label}</span>
                    <a
                      href={`mailto:${c.email}`}
                      className="ft-link"
                      style={{ ...linkStyle, fontSize: '0.84rem' }}
                    >
                      {c.email}
                    </a>
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: 20 }}>
                <span style={subLabelStyle}>Follow Us</span>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <a
                    href="https://www.instagram.com/oeja_swasthsetu"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Oeja Swasthsetu Instagram"
                    className="ft-social"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.14)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'rgba(200,222,244,0.72)',
                      textDecoration: 'none',
                      transition: 'all 0.2s',
                    }}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="2" y="2" width="20" height="20" rx="5" />
                      <circle cx="12" cy="12" r="4.5" />
                      <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
                    </svg>
                  </a>
                  <a
                    href="https://www.linkedin.com/company/oeja-swasthsetu/"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Oeja Swasthsetu LinkedIn"
                    className="ft-social"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.14)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'rgba(200,222,244,0.72)',
                      textDecoration: 'none',
                      transition: 'all 0.2s',
                    }}
                  >
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="2" y="2" width="20" height="20" rx="3" />
                      <line x1="7" y1="10" x2="7" y2="17" />
                      <line x1="7" y1="7" x2="7.01" y2="7" />
                      <path d="M11 17v-3.5a2.5 2.5 0 015 0V17" />
                      <line x1="11" y1="10" x2="11" y2="17" />
                    </svg>
                  </a>
                </div>
              </div>

              <Link
                to="/askdoc"
                className="ft-cta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  width: '100%',
                  padding: '10px 16px',
                  background: '#0047ab',
                  color: '#ffffff',
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  letterSpacing: '0.03em',
                  textDecoration: 'none',
                  borderRadius: 8,
                  transition: 'background 0.2s',
                }}
              >
                Consult via AskDoc <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>

          {/* Bottom Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '20px 0',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.74rem', color: 'rgba(200,222,244,0.62)' }}>
                © 2026 Oeja Swasthsetu Pvt. Ltd. All rights reserved.
              </span>
              <Link
                to="/research"
                style={{
                  fontSize: '0.74rem',
                  color: 'rgba(200,222,244,0.78)',
                  textDecoration: 'none',
                }}
              >
                Clinical Governance
              </Link>
              <Link
                to="/careers"
                style={{
                  fontSize: '0.74rem',
                  color: 'rgba(200,222,244,0.78)',
                  textDecoration: 'none',
                }}
              >
                Contact
              </Link>
            </div>
            <span
              style={{
                fontSize: '0.74rem',
                color: 'rgba(200,222,244,0.56)',
                fontStyle: 'italic',
              }}
            >
              Built with clinical discipline · Uttarakhand, India
            </span>
          </div>
        </div>
      </footer>
    </>
  );
};

export default Footer;
