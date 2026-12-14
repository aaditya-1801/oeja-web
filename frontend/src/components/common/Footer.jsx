import { Link, useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const OejaLogo = () => (
  <img
    src="/logo.png"
    alt="Oeja Swasthsetu"
    width="40"
    height="40"
    style={{ objectFit: 'contain', filter: 'brightness(0) invert(1)' }}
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
    fontWeight: 300,
    color: 'rgba(200, 223, 244, 0.72)',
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
    color: 'rgba(200, 223, 244, 0.52)',
    marginBottom: 18,
    display: 'block',
    paddingBottom: 12,
    borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
  };

  const subLabelStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.62rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    color: 'rgba(200, 223, 244, 0.45)',
    marginBottom: 4,
    display: 'block',
  };

  return (
    <>
      <style>{`
        .ft-link:hover { color: #ffffff !important; }
        .ft-social:hover { background: rgba(255,255,255,0.1) !important; border-color: rgba(255,255,255,0.22) !important; color: #ffffff !important; }
        .ft-cta:hover { background: #1b6ca8 !important; }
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
          background: 'linear-gradient(160deg, #040d22 0%, #071830 50%, #081f3a 100%)',
          borderTop: '1px solid rgba(255, 255, 255, 0.06)',
          fontFamily: "'DM Sans', sans-serif",
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Subtle radial corner glows matching oejaswasthsetu.com */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'radial-gradient(ellipse 35% 50% at 92% 15%, rgba(13, 148, 136, 0.09), transparent 70%), radial-gradient(ellipse 40% 50% at 8% 85%, rgba(0, 71, 171, 0.12), transparent 70%)',
          }}
        />

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            maxWidth: 1400,
            margin: '0 auto',
            padding: '60px 6vw 0',
          }}
        >
          <div
            className="ft-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: '1.6fr 1fr 1fr 1fr',
              gap: 40,
              width: '100%',
              alignItems: 'start',
              paddingBottom: 48,
              borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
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
                    fontSize: '1.55rem',
                    fontWeight: 700,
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
                  fontWeight: 300,
                  color: 'rgba(200, 223, 244, 0.52)',
                  lineHeight: 1.75,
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
                  fontSize: '0.98rem',
                  fontWeight: 400,
                  color: 'rgba(200, 223, 244, 0.62)',
                  lineHeight: 1.7,
                  maxWidth: 280,
                  marginBottom: 22,
                }}
              >
                Rebuilding India&apos;s healthcare infrastructure, one verified layer at a time.
              </p>

              {/* R&D First Badge */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  border: '1px solid rgba(20, 184, 168, 0.35)',
                  background: 'rgba(13, 148, 136, 0.12)',
                  padding: '5px 14px',
                  borderRadius: 20,
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  letterSpacing: '0.13em',
                  textTransform: 'uppercase',
                  color: '#14b8a8',
                }}
              >
                <span
                  style={{ width: 6, height: 6, borderRadius: '50%', background: '#14b8a8' }}
                />
                R&amp;D First · HealthTech
              </div>
            </div>

            {/* Products Column */}
            <div>
              <span style={colLabelStyle}>Products</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                {['OejaVault', 'OejaScan', 'OejaRekha'].map((item) => (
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

            {/* Company Column */}
            <div>
              <span style={colLabelStyle}>Company</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                <Link to="/team" className="ft-link" style={linkStyle}>
                  Our Team
                </Link>
                <Link to="/about" className="ft-link" style={linkStyle}>
                  About Us
                </Link>
                <button
                  type="button"
                  className="ft-link"
                  style={linkStyle}
                  onClick={() => handleNavClick('mission')}
                >
                  Mission
                </button>
                <button
                  type="button"
                  className="ft-link"
                  style={linkStyle}
                  onClick={() => handleNavClick('founder')}
                >
                  Founder
                </button>
                <Link to="/careers" className="ft-link" style={linkStyle}>
                  Careers
                </Link>
                <Link to="/internship" className="ft-link" style={linkStyle}>
                  Internship
                </Link>
                <Link to="/research" className="ft-link" style={linkStyle}>
                  R&amp;D
                </Link>
              </div>
            </div>

            {/* Connect Column */}
            <div>
              <span style={colLabelStyle}>Connect</span>

              <div style={{ marginBottom: 20 }}>
                <span style={subLabelStyle}>Contact</span>
                <a
                  href="mailto:admin@oejaswasthsetu.com"
                  className="ft-link"
                  style={{ ...linkStyle, fontSize: '0.84rem' }}
                >
                  admin@oejaswasthsetu.com
                </a>
              </div>

              <div style={{ marginBottom: 22 }}>
                <span style={subLabelStyle}>Follow Us</span>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <a
                    href="https://www.instagram.com/oeja_swasthsetu"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Oeja Swasthsetu Instagram"
                    className="ft-social"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 6,
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'rgba(200, 223, 244, 0.65)',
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
                      width: 34,
                      height: 34,
                      borderRadius: 6,
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'rgba(200, 223, 244, 0.65)',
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
                  padding: '9px 16px',
                  background: '#0d3c7a',
                  border: '1px solid rgba(93, 160, 208, 0.28)',
                  color: '#ffffff',
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: '0.78rem',
                  fontWeight: 500,
                  textDecoration: 'none',
                  borderRadius: 5,
                  transition: 'background 0.2s',
                }}
              >
                Consult via AskDoc <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          {/* Bottom Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '22px 0 30px',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: 'rgba(200, 223, 244, 0.48)' }}>
                © 2026 Oeja Swasthsetu Pvt. Ltd. All rights reserved.
              </span>
              <Link
                to="/about"
                style={{
                  fontSize: '0.72rem',
                  color: 'rgba(200, 223, 244, 0.65)',
                  textDecoration: 'none',
                }}
              >
                About Us
              </Link>
              <Link
                to="/research"
                style={{
                  fontSize: '0.72rem',
                  color: 'rgba(200, 223, 244, 0.65)',
                  textDecoration: 'none',
                }}
              >
                Clinical Governance
              </Link>
            </div>
            <span
              style={{
                fontSize: '0.72rem',
                color: 'rgba(200, 223, 244, 0.45)',
              }}
            >
              Built with purpose · Uttarakhand, India
            </span>
          </div>
        </div>
      </footer>
    </>
  );
};

export default Footer;
