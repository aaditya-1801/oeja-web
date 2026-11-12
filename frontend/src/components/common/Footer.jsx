import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';

const OejaLogo = () => (
    <img
        src="/footerlogo.png"
        alt="Logo"
        width="48"
        height="48"
        style={{
            objectFit: "contain"
        }}
    />
);

const Footer = () => {
    const { isAuthenticated, role } = useSelector((state) => state.auth);
    const navigate = useNavigate();
    const location = useLocation();
    const isHomePage = location.pathname === '/';

    const handleNavClick = (sectionId) => {
        if (!isHomePage) {
            navigate('/');
            setTimeout(() => {
                if (sectionId)
                    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
                else
                    window.scrollTo({ top: 0, behavior: 'smooth' });
            }, 100);
        } else {
            if (sectionId)
                document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
            else
                window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    // Shared link style matching draft exactly
    const linkStyle = {
        fontFamily: "'DM Sans', sans-serif",
        fontSize: '0.88rem',
        fontWeight: 300,
        color: 'rgba(200,222,244,0.6)',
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
        fontSize: '0.65rem',
        fontWeight: 700,
        letterSpacing: '0.15em',
        textTransform: 'uppercase',
        color: 'rgba(200,222,244,0.3)',
        marginBottom: 20,
        display: 'block',
        paddingBottom: 12,
        borderBottom: '1px solid rgba(255,255,255,0.06)',
    };

    const subLabelStyle = {
        fontFamily: "'DM Sans', sans-serif",
        fontSize: '0.62rem',
        fontWeight: 700,
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        color: 'rgba(200,222,244,0.28)',
        marginBottom: 4,
        display: 'block',
    };

    return (
        <>
            <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600&display=swap');
        .ft-link:hover { color: rgba(200,222,244,0.95) !important; }
        .ft-social:hover { background: rgba(255,255,255,0.1) !important; border-color: rgba(255,255,255,0.2) !important; }
        .ft-partner:hover { background: #1a5cb8 !important; }
        @media(max-width:860px) {
          .ft-grid { grid-template-columns: 1fr 1fr !important; }
          .ft-brand { grid-column: 1/-1 !important; }
        }
        @media(max-width:540px) {
          .ft-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

            <footer style={{
                background: '#041026',
                borderTop: '1px solid rgba(255,255,255,0.05)',
                fontFamily: "'DM Sans', sans-serif",
            }}>
                <div style={{ width: '100%', padding: '64px 5vw 0' }}>

                    {/* Main grid*/}
                    <div className="ft-grid" style={{
                        display: 'grid',
                        gridTemplateColumns: '2.6fr 1.2fr 1.2fr 1.2fr 1.5fr',
                        gap: '40px 50px',
                        width: '100%',
                        alignItems: 'start',
                        paddingBottom: 56,
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                    }}>

                        {/* ── Brand column ── */}
                        <div className="ft-brand">
                            {/* Logo */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, cursor: 'pointer' }} onClick={() => handleNavClick('')}>
                                <OejaLogo />
                                <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1.4rem', fontWeight: 400, color: '#fff', letterSpacing: '0.01em' }}>
                                    Oeja&nbsp;&nbsp;Swasthsetu
                                </span>
                            </div>

                            {/* Company info */}
                            <div style={{ fontSize: '0.82rem', fontWeight: 300, color: 'rgba(200,222,244,0.45)', lineHeight: 1.7, marginBottom: 14 }}>
                                Oeja Swasthsetu Pvt. Ltd.<br />
                                Registered · Uttarakhand, India
                            </div>

                            {/* Italic mission */}
                            <p style={{ fontFamily: "'Cormorant Garamond', serif", fontStyle: 'italic', fontSize: '0.92rem', fontWeight: 400, color: 'rgba(200,222,244,0.45)', lineHeight: 1.75, maxWidth: 280, marginBottom: 22 }}>
                                Rebuilding India's healthcare infrastructure, one verified layer at a time.
                            </p>

                            {/* R&D badge */}
                            <div style={{
                                display: 'inline-flex', alignItems: 'center', gap: 7,
                                border: '1px solid rgba(13,148,136,0.35)',
                                background: 'rgba(13,148,136,0.08)',
                                padding: '5px 13px', borderRadius: 20,
                                fontSize: '0.62rem', fontWeight: 700,
                                letterSpacing: '0.14em', textTransform: 'uppercase',
                                color: '#2dd4bf',
                            }}>
                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2dd4bf' }} />
                                R&D First · Healthtech
                            </div>
                        </div>

                        {/* ── Products column ── */}
                        <div>
                            <span style={colLabelStyle}>Products</span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                {['OejaSymp', 'OejaScan', 'OejaRekha', 'Platform'].map(item => (
                                    <button key={item} className="ft-link" style={linkStyle}
                                        onClick={() => handleNavClick('products')}>
                                        {item}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* ── Company column ── */}
                        <div>
                            <span style={colLabelStyle}>Company</span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                <Link to="/team" className="ft-link" style={linkStyle}>Our Team</Link>
                                <button className="ft-link" style={linkStyle} onClick={() => handleNavClick('about')}>Mission</button>
                                <Link to="/team" className="ft-link" style={linkStyle}>Founder</Link>
                                <Link to="/careers" className="ft-link" style={linkStyle}>Careers</Link>
                                <Link to="/research" className="ft-link" style={linkStyle}>R&D</Link>
                            </div>
                        </div>

                        {/* ── Services ── */}
                        <div>
                            <span style={colLabelStyle}>Services</span>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                <Link to="/consultation" className="ft-link" style={linkStyle}>General Consultation</Link>
                                <Link to="/diagnostics" className="ft-link" style={linkStyle}>Lab Diagnostics</Link>
                                <Link to="/emergency" className="ft-link" style={linkStyle}>Emergency Care</Link>
                                <Link to="/cardiology" className="ft-link" style={linkStyle}>Cardiology</Link>
                            </div>
                        </div>

                        {/* ── Connect column ── */}
                        <div>
                            <span style={colLabelStyle}>Connect</span>

                            {/* Email contacts */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 24 }}>
                                {[
                                    { label: 'General', email: 'admin@oejaswasthsetu.com' },
                                    { label: 'Investor', email: 'admin@oejaswasthsetu.com' },
                                    { label: 'Admin', email: 'admin@oejaswasthsetu.com' },
                                ].map(c => (
                                    <div key={c.label}>
                                        <span style={subLabelStyle}>{c.label}</span>
                                        <a href={`mailto:${c.email}`} className="ft-link"
                                            style={{ ...linkStyle, fontSize: '0.82rem' }}>
                                            {c.email}
                                        </a>
                                    </div>
                                ))}
                            </div>

                            {/* Follow us */}
                            <div style={{ marginBottom: 20 }}>
                                <span style={subLabelStyle}>Follow Us</span>
                                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                                    <a href="https://www.instagram.com/oeja_swasthsetu" target="_blank" rel="noopener noreferrer"
                                        className="ft-social"
                                        style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(200,222,244,0.5)', textDecoration: 'none', transition: 'all 0.2s' }}>
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                            <rect x="2" y="2" width="20" height="20" rx="5" />
                                            <circle cx="12" cy="12" r="4.5" />
                                            <circle cx="17.5" cy="6.5" r="0.9" fill="currentColor" stroke="none" />
                                        </svg>
                                    </a>
                                    <a href="https://www.linkedin.com/company/oeja-swasthsetu/" target="_blank" rel="noopener noreferrer"
                                        className="ft-social"
                                        style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(200,222,244,0.5)', textDecoration: 'none', transition: 'all 0.2s' }}>
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                            <rect x="2" y="2" width="20" height="20" rx="3" />
                                            <line x1="7" y1="10" x2="7" y2="17" />
                                            <line x1="7" y1="7" x2="7.01" y2="7" />
                                            <path d="M11 17v-3.5a2.5 2.5 0 015 0V17" />
                                            <line x1="11" y1="10" x2="11" y2="17" />
                                        </svg>
                                    </a>
                                </div>
                            </div>

                            {/* Partner button */}
                            <a href="https://docs.google.com/forms/d/1Gxcsm7VMdZ355W0LNOrhOsjNFHSWAJIkkO2PA9FSOGQ/viewform"
                                target="_blank" rel="noopener noreferrer"
                                className="ft-partner"
                                style={{
                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                                    width: '100%', padding: '10px 16px',
                                    background: '#0d438ead', color: '#ffffffdc',
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.78rem', fontWeight: 600,
                                    letterSpacing: '0.04em',
                                    textDecoration: 'none', borderRadius: 6,
                                    transition: 'background 0.2s',
                                }}>
                                Partner With Us →
                            </a>
                        </div>
                    </div>

                    {/* Bottom bar */}
                    <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '18px 0', flexWrap: 'wrap', gap: 10,
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.72rem', color: 'rgba(200,222,244,0.2)' }}>
                                © 2025 Oeja Swasthsetu Pvt. Ltd. All rights reserved.
                            </span>
                            <a href="#" style={{ fontSize: '0.72rem', color: 'rgba(200,222,244,0.2)', textDecoration: 'none' }}>Privacy Policy</a>
                            <a href="#" style={{ fontSize: '0.72rem', color: 'rgba(200,222,244,0.2)', textDecoration: 'none' }}>Terms of Use</a>
                        </div>
                        <span style={{ fontSize: '0.72rem', color: 'rgba(200,222,244,0.15)', fontStyle: 'italic' }}>
                            Built with purpose · Uttarakhand, India
                        </span>
                    </div>
                </div>
            </footer>
        </>
    );
};

export default Footer;