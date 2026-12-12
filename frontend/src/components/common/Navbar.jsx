import { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../../store/slices/authSlice';
import { Bell, LogOut, LayoutDashboard, MessageCircle } from 'lucide-react';
import api from '../../services/api';
import { endPhoneSession } from '../../services/phoneSession';

const HamburgerIcon = ({ isOpen }) => (
    <span
        aria-hidden="true"
        style={{
            position: 'relative',
            width: 18,
            height: 14,
            display: 'inline-block',
        }}
    >
        <span style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            height: 2,
            borderRadius: 2,
            background: 'currentColor',
            transformOrigin: 'center',
            transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
            transform: isOpen ? 'translateY(6px) rotate(45deg)' : 'translateY(0) rotate(0deg)',
        }} />
        <span style={{
            position: 'absolute',
            left: 0,
            top: 6,
            width: '100%',
            height: 2,
            borderRadius: 2,
            background: 'currentColor',
            transformOrigin: 'center',
            transition: 'opacity 0.2s ease, transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)',
            opacity: isOpen ? 0 : 1,
            transform: isOpen ? 'scaleX(0)' : 'scaleX(1)',
        }} />
        <span style={{
            position: 'absolute',
            left: 0,
            top: 12,
            width: '100%',
            height: 2,
            borderRadius: 2,
            background: 'currentColor',
            transformOrigin: 'center',
            transition: 'transform 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
            transform: isOpen ? 'translateY(-6px) rotate(-45deg)' : 'translateY(0) rotate(0deg)',
        }} />
    </span>
);

const OejaLogo = () => (
    <img
        src="/logo.png"
        alt="Logo"
        width="43"
        height="43"
        style={{ objectFit: "contain" }}
    />
);

const Navbar = () => {
    const { isAuthenticated, role, user, token } = useSelector((state) => state.auth);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();

    const [notifications, setNotifications] = useState([]);
    const [logoutError, setLogoutError] = useState('');
    const [showNotifications, setShowNotifications] = useState(false);
    const [menuOpenPath, setMenuOpenPath] = useState(null);
    const [scrolled, setScrolled] = useState(false);
    const notificationRef = useRef(null);
    const navRef = useRef(null);
    const greetingName = typeof user?.firstName === 'string'
        ? user.firstName.trim().replace(/\s+Demo$/i, '').trim() || 'there'
        : 'there';

    const isMobileMenuOpen = menuOpenPath === location.pathname;
    const setIsMobileMenuOpen = useCallback((valueOrUpdater) => {
        setMenuOpenPath((prevPath) => {
            const prevOpen = prevPath === location.pathname;
            const nextOpen = typeof valueOrUpdater === 'function'
                ? valueOrUpdater(prevOpen)
                : valueOrUpdater;
            return nextOpen ? location.pathname : null;
        });
    }, [location.pathname]);

    const isAuthPage = location.pathname === '/login' || location.pathname === '/register';
    const isHomePage = location.pathname === '/';
    const isPatientDashboardRoute = isAuthenticated && role === 'Patient' && location.pathname.startsWith('/patient');
    const showAskDocCta = isHomePage || isPatientDashboardRoute;

    // NEW: detect any dashboard route so we can hide the center nav links there
    const isDashboardRoute =
        location.pathname.startsWith('/patient') ||
        location.pathname.startsWith('/doctor') ||
        location.pathname.startsWith('/admin') ||
        location.pathname.startsWith('/partner') ||
        location.pathname.startsWith('/volunteer') ||
        location.pathname.startsWith('/rekha') ||
        location.pathname.startsWith('/scan') ||
        location.pathname.startsWith('/radiology') ||
        location.pathname.startsWith('/research/datasets');

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 10);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const handleMarkAsRead = useCallback(async (id, isRead) => {
        if (isRead) return;
        try {
            await api.put(`/notifications/${id}/read`);
            setNotifications(prev => prev.map(n => n._id === id ? { ...n, isRead: true } : n));
        } catch (e) { console.error(e); }
    }, []);

    useEffect(() => {
        let mounted = true;
        const fetchNotifs = async () => {
            try {
                const res = await api.get('/notifications');
                if (mounted) setNotifications(res.data || []);
            } catch (e) { console.error(e); }
        };
        if (isAuthenticated && token && !isAuthPage) fetchNotifs();
        return () => { mounted = false; };
    }, [isAuthenticated, token, isAuthPage]);

    useEffect(() => {
        const handler = (e) => {
            if (notificationRef.current && !notificationRef.current.contains(e.target))
                setShowNotifications(false);
            if (isMobileMenuOpen && navRef.current && !navRef.current.contains(e.target))
                setIsMobileMenuOpen(false);
        };
        document.addEventListener('mousedown', handler);
        document.addEventListener('touchstart', handler);
        return () => {
            document.removeEventListener('mousedown', handler);
            document.removeEventListener('touchstart', handler);
        };
    }, [isMobileMenuOpen, setIsMobileMenuOpen]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setIsMobileMenuOpen(false);
                setShowNotifications(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [setIsMobileMenuOpen]);

    const handleLogout = async () => {
        try { await endPhoneSession(); }
        catch { setLogoutError('Could not sign out. Please check your connection and try again.'); return; }
        setLogoutError('');
        dispatch(logout());
        setNotifications([]);
        navigate('/login');
    };

    const getDashboardLink = () => {
        switch (role) {
            case 'Patient': return '/patient/dashboard';
            case 'Doctor': return '/doctor/dashboard';
            case 'Admin': return '/admin/dashboard';
            case 'Partner': return '/partner/dashboard';
            case 'Volunteer': return '/volunteer/dashboard';
            case 'Helper': return '/rekha/helper';
            case 'Researcher': return '/research/datasets';
            default: return '/';
        }
    };

    // The navbar is fixed at 64px tall, so a plain scrollIntoView() tucks the
    // section heading underneath it. This computes the section's position and
    // subtracts the navbar height (plus a small breathing-room gap), so the
    // heading lands just below the navbar instead of hidden behind it.
    // NAV_SCROLL_OFFSETS lets each section have its own fine-tuning nudge
    // (e.g. "About" needs a little extra downward scroll vs. "Services").
    const NAVBAR_HEIGHT = 64;
    const SCROLL_GAP = 16;
    const NAV_SCROLL_OFFSETS = {
        products: 38,
        platform: 0,
        about: -20, // extra px scrolled past the section top, per feedback that About should land "a little lower"
    };

    const scrollToSection = (sectionId) => {
        const el = document.getElementById(sectionId);
        if (!el) return;
        const extra = NAV_SCROLL_OFFSETS[sectionId] || 0;
        const top = el.getBoundingClientRect().top + window.scrollY - NAVBAR_HEIGHT - SCROLL_GAP + extra;
        window.scrollTo({ top, behavior: 'smooth' });
    };

    const handleNavClick = (sectionId) => {
        setIsMobileMenuOpen(false);
        if (!isHomePage) {
            navigate('/');
            setTimeout(() => {
                if (sectionId) scrollToSection(sectionId);
                else window.scrollTo({ top: 0, behavior: 'smooth' });
            }, 100);
        } else {
            if (sectionId) scrollToSection(sectionId);
            else window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const unreadCount = notifications.filter(n => !n.isRead).length;

    if (isAuthPage) return null;

    // Nav link
    const navLinkStyle = {
        fontFamily: "'DM Sans', sans-serif",
        // Mirrors the compact editorial navigation used on oejaswasthsetu.com.
        fontSize: '0.8rem',
        fontWeight: 500,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: '#12345f',
        textDecoration: 'none',
        padding: '2px 0',
        border: 'none',
        background: 'none',
        cursor: 'pointer',
        transition: 'color 0.2s',
        borderBottom: '2px solid transparent',
        lineHeight: 1.2,
        whiteSpace: 'nowrap',
    };

    const activeNavLinkStyle = {
        ...navLinkStyle,
        color: '#0047ab',
        borderBottom: '2px solid #0047ab',
    };

    return (
        <>
            {logoutError && <div role="alert" style={{ position: 'fixed', top: 84, right: 16, zIndex: 250, maxWidth: 340, padding: 16, background: '#fff1f2', color: '#9f1239', border: '1px solid #fecdd3', borderRadius: 12 }}>{logoutError}</div>}
            <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&display=swap');
        .oeja-nav-link:hover { color: #0047ab !important; }
        .oeja-notif-item:hover { background: #f0f6ff !important; }
        .oeja-mobile-link:hover { color: #0047ab !important; background: #f4f8fd !important; }
        @media (max-width: 1279px) {
          .oeja-primary-links { display: none !important; }
        }
        @media (max-width: 1023px) {
          .oeja-desktop-actions { display: none !important; }
        }
        .oeja-connect-cta { display: none !important; }
        @media (min-width: 640px) {
          .oeja-connect-cta { display: inline-flex !important; }
        }
        .oeja-compact-only { display: none; }
        @media (max-width: 1023px) {
          .oeja-compact-only { display: block; }
        }
        .oeja-nav-inner {
          height: var(--oeja-nav-h, 64px);
          padding: 0 12px;
          gap: 8px;
        }
        @media (min-width: 768px) {
          .oeja-nav-inner {
            padding: 0 20px;
            gap: 14px;
          }
        }
        @keyframes oejaDropdownIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

            <nav ref={navRef} style={{
                position: 'fixed', top: 0, left: 0, right: 0, zIndex: 200,
                background: '#ffffff',
                borderBottom: scrolled ? '1px solid #dce8f5' : '1px solid #e8f0f8',
                boxShadow: scrolled ? '0 2px 20px rgba(0,71,171,0.07)' : 'none',
                transition: 'box-shadow 0.3s, border-color 0.3s',
            }}>
                <div
                    className="oeja-nav-inner"
                    style={{
                        position: 'relative',
                        maxWidth: 1850, margin: '0 auto',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}>

                    <div
                        className="oeja-brand min-w-0"
                        style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textDecoration: 'none', flexShrink: 1 }}
                        onClick={() => handleNavClick('')}
                    >
                        <OejaLogo />
                        <span style={{
                            fontFamily: "'Cormorant Garamond', serif",
                            fontSize: 'clamp(1.2rem, 3.6vw, 2rem)',
                            fontWeight: 800,
                            color: '#0047ab',
                            letterSpacing: '-0.03em',
                            lineHeight: 1,
                            transform: 'translateY(-1px)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                        }}>
                            Oeja Swasthsetu
                        </span>
                    </div>

                    {!isDashboardRoute && (
                        <div className="oeja-primary-links hidden md:flex" style={{ alignItems: 'center', gap: 28, justifyContent: 'center', flex: 1, whiteSpace: 'nowrap' }}>
                            <button type="button" onClick={() => handleNavClick('products')} className="oeja-nav-link" style={navLinkStyle}>Products</button>
                            <button type="button" onClick={() => handleNavClick('platform')} className="oeja-nav-link" style={navLinkStyle}>Platform</button>
                            <Link to="/team" className="oeja-nav-link" style={location.pathname === '/team' ? activeNavLinkStyle : navLinkStyle}>Team</Link>
                            <Link to="/research" className="oeja-nav-link" style={location.pathname === '/research' ? activeNavLinkStyle : navLinkStyle}>Mission</Link>
                            <Link to="/careers" className="oeja-nav-link" style={location.pathname === '/careers' ? activeNavLinkStyle : navLinkStyle}>Career</Link>
                            <Link to="/about" className="oeja-nav-link" style={location.pathname === '/about' ? activeNavLinkStyle : navLinkStyle}>About us</Link>
                        </div>
                    )}

                    <div className="oeja-desktop-actions hidden md:flex" style={{ alignItems: 'center', gap: 12, minWidth: 0, justifyContent: 'flex-end' }}>
                        {isAuthenticated ? (
                            <>
                                <span
                                    className="oeja-user-greeting"
                                    title={`Hello, ${greetingName}`}
                                    style={{
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.82rem', fontWeight: 500, color: '#3d5070',
                                    flex: '0 1 150px', minWidth: 0, maxWidth: 150,
                                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                }}>
                                    Hello, {greetingName}
                                </span>

                                {role === 'Patient' && (
                                    <Link to="/scan" style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6,
                                        fontFamily: "'DM Sans', sans-serif",
                                        fontSize: '0.72rem', fontWeight: 600,
                                        letterSpacing: '0.08em', textTransform: 'uppercase',
                                        color: '#0047ab', textDecoration: 'none',
                                        padding: '7px 14px', border: '1.5px solid rgba(0,71,171,0.25)',
                                        borderRadius: 4, background: 'rgba(0,71,171,0.04)',
                                        transition: 'all 0.2s',
                                    }}>
                                        OejaScan
                                    </Link>
                                )}

                                {(role === 'Doctor' || role === 'Admin') && (
                                    <Link to="/radiology" style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6,
                                        fontFamily: "'DM Sans', sans-serif",
                                        fontSize: '0.72rem', fontWeight: 600,
                                        letterSpacing: '0.08em', textTransform: 'uppercase',
                                        color: '#0d9488', textDecoration: 'none',
                                        padding: '7px 14px', border: '1.5px solid rgba(13,148,136,0.25)',
                                        borderRadius: 4, background: 'rgba(13,148,136,0.04)',
                                        transition: 'all 0.2s',
                                    }}>
                                        Scan Doctor
                                    </Link>
                                )}

                                {showAskDocCta && (
                                    <Link to="/askdoc" style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6,
                                        fontFamily: "'DM Sans', sans-serif",
                                        fontSize: '0.72rem', fontWeight: 600,
                                        letterSpacing: '0.08em', textTransform: 'uppercase',
                                        color: '#0d9488', textDecoration: 'none',
                                        padding: '7px 14px', border: '1.5px solid rgba(13,148,136,0.3)',
                                        borderRadius: 4, background: 'rgba(13,148,136,0.05)',
                                        transition: 'all 0.2s',
                                    }}>

                                        <MessageCircle size={13} /> AskDoc
                                    </Link>
                                )}

                                {/* Notification bell */}
                                <div style={{ position: 'relative' }} ref={notificationRef}>
                                    <button
                                        onClick={() => setShowNotifications(v => !v)}
                                        style={{
                                            width: 36, height: 36, borderRadius: 4,
                                            border: '1.5px solid #dce8f5', background: '#f4f8fd',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            cursor: 'pointer', position: 'relative', transition: 'all 0.2s',
                                        }}
                                    >
                                        <Bell size={15} color="#3d5070" />
                                        {unreadCount > 0 && (
                                            <span style={{
                                                position: 'absolute', top: 5, right: 5,
                                                width: 8, height: 8, borderRadius: '50%',
                                                background: '#e11d48', border: '2px solid #fff',
                                            }} />
                                        )}
                                    </button>

                                    {showNotifications && (
                                        <div style={{
                                            position: 'absolute', right: 0, top: 'calc(100% + 8px)',
                                            width: 'min(310px, calc(100vw - 24px))', background: '#fff', borderRadius: 8,
                                            boxShadow: '0 8px 32px rgba(0,71,171,0.12)', border: '1px solid #dce8f5',
                                            overflow: 'hidden', zIndex: 300,
                                        }}>
                                            <div style={{ padding: '12px 16px', borderBottom: '1px solid #eef3f8', background: '#f8fafd' }}>
                                                <span style={{ fontFamily: "'DM Sans',sans-serif", fontWeight: 700, fontSize: '0.78rem', color: '#07112e', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                                                    Notifications
                                                </span>
                                            </div>
                                            <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                                                {notifications.length === 0 ? (
                                                    <div style={{ padding: 24, textAlign: 'center', fontFamily: "'DM Sans',sans-serif", fontSize: '0.83rem', color: '#94a3b8' }}>
                                                        No notifications yet.
                                                    </div>
                                                ) : notifications.map(n => (
                                                    <div
                                                        key={n._id}
                                                        className="oeja-notif-item"
                                                        onClick={() => handleMarkAsRead(n._id, n.isRead)}
                                                        style={{
                                                            padding: '12px 16px', borderBottom: '1px solid #eef3f8',
                                                            cursor: 'pointer', background: !n.isRead ? 'rgba(0,71,171,0.04)' : '#fff',
                                                            transition: 'background 0.15s',
                                                        }}
                                                    >
                                                        <p style={{ fontFamily: "'DM Sans',sans-serif", fontSize: '0.82rem', fontWeight: n.isRead ? 400 : 600, color: '#07112e', marginBottom: 3 }}>
                                                            {n.message}
                                                        </p>
                                                        <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: '0.68rem', color: '#94a3b8' }}>
                                                            {new Date(n.createdAt).toLocaleDateString()} · {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Dashboard */}
                                <Link to={getDashboardLink()} style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 6,
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.72rem', fontWeight: 600,
                                    letterSpacing: '0.08em', textTransform: 'uppercase',
                                    color: '#0047ab', textDecoration: 'none',
                                    padding: '7px 14px', border: '1.5px solid rgba(0,71,171,0.25)',
                                    borderRadius: 4, background: 'rgba(0,71,171,0.04)',
                                    transition: 'all 0.2s',
                                }}>
                                    <LayoutDashboard size={13} /> Dashboard
                                </Link>

                                {/* Logout — matching "CONNECT WITH US" solid button style */}
                                <button onClick={handleLogout} style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 6,
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.72rem', fontWeight: 700,
                                    letterSpacing: '0.1em', textTransform: 'uppercase',
                                    color: '#fff', background: '#e11d48',
                                    padding: '9px 18px', border: 'none', borderRadius: 4,
                                    cursor: 'pointer', transition: 'background 0.2s',
                                }}>
                                    <LogOut size={13} /> Logout
                                </button>
                            </>
                        ) : (
                            <>
                                {showAskDocCta && (
                                    <Link to="/askdoc" style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6,
                                        fontFamily: "'DM Sans', sans-serif",
                                        fontSize: '0.72rem', fontWeight: 600,
                                        letterSpacing: '0.08em', textTransform: 'uppercase',
                                        color: '#0d9488', textDecoration: 'none',
                                        padding: '7px 14px', border: '1.5px solid rgba(13,148,136,0.3)',
                                        borderRadius: 4, background: 'rgba(13,148,136,0.05)',
                                    }}>
                                        <MessageCircle size={13} /> AskDoc
                                    </Link>
                                )}

                                {/* Sign In */}
                                <Link to="/login" style={{
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.72rem', fontWeight: 600,
                                    letterSpacing: '0.1em', textTransform: 'uppercase',
                                    color: '#1a2e4a', textDecoration: 'none',
                                    padding: '9px 18px', border: '1.5px solid #dce8f5',
                                    borderRadius: 4, background: '#fff',
                                    transition: 'all 0.2s',
                                }}>
                                    Sign In
                                </Link>

                                {/* Register — solid cobalt blue matching "CONNECT WITH US" */}
                                <Link to="/register" style={{
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.72rem', fontWeight: 700,
                                    letterSpacing: '0.1em', textTransform: 'uppercase',
                                    color: '#fff', textDecoration: 'none',
                                    padding: '14px 24px', background: '#0047ab',
                                    border: 'none', borderRadius: 10,
                                    transition: 'background 0.2s',
                                    display: 'inline-block',
                                    boxShadow: '0 8px 18px rgba(0,71,171,0.18)',
                                }}>
                                    Register
                                </Link>
                            </>
                        )}
                    </div>

                    {!isDashboardRoute && !isAuthenticated && (
                        <div className="oeja-public-menu-controls" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <Link
                                to="/careers"
                                className="oeja-connect-cta"
                                style={{
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    height: '42px',
                                    padding: '0 16px',
                                    background: '#0047ab',
                                    color: '#fff',
                                    borderRadius: 10,
                                    textDecoration: 'none',
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    letterSpacing: '0.1em',
                                    textTransform: 'uppercase',
                                    whiteSpace: 'nowrap',
                                    boxShadow: '0 8px 18px rgba(0,71,171,0.18)',
                                    transition: 'background 0.2s',
                                }}
                            >
                                Connect with us
                            </Link>

                            <button
                                type="button"
                                className="oeja-nav-toggle"
                                aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                                aria-expanded={isMobileMenuOpen}
                                onClick={() => setIsMobileMenuOpen(v => !v)}
                                style={{
                                    width: '46px',
                                    height: '44px',
                                    background: '#fff',
                                    border: '1px solid rgba(16,38,95,0.2)',
                                    borderRadius: 10,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                    color: '#12345f',
                                    padding: 0,
                                    flexShrink: 0,
                                    transition: 'border-color 0.2s, box-shadow 0.2s',
                                }}
                            >
                                <HamburgerIcon isOpen={isMobileMenuOpen} />
                            </button>
                        </div>
                    )}

                    {(isDashboardRoute || isAuthenticated) && (
                        <button
                            type="button"
                            className="oeja-nav-toggle"
                            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                            aria-expanded={isMobileMenuOpen}
                            onClick={() => setIsMobileMenuOpen(v => !v)}
                            style={{
                                width: '46px',
                                height: '44px',
                                background: '#fff',
                                border: '1px solid rgba(16,38,95,0.2)',
                                borderRadius: 10,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                color: '#12345f',
                                padding: 0,
                                flexShrink: 0,
                                transition: 'border-color 0.2s, box-shadow 0.2s',
                            }}
                        >
                            <HamburgerIcon isOpen={isMobileMenuOpen} />
                        </button>
                    )}

                    {/* ── FLOATING DROPDOWN MENU ── */}
                    {isMobileMenuOpen && (
                        <div
                            role="menu"
                            style={{
                                position: 'absolute',
                                top: 'calc(100% + 8px)',
                                right: 20,
                                width: 240,
                                maxWidth: 'calc(100vw - 32px)',
                                maxHeight: 'calc(100vh - 100px)',
                                overflowY: 'auto',
                                background: '#ffffff',
                                border: '1px solid #e2eaf3',
                                borderRadius: 12,
                                boxShadow: '0 14px 36px rgba(7, 17, 46, 0.12)',
                                padding: '10px 8px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 2,
                                zIndex: 250,
                                animation: 'oejaDropdownIn 0.2s ease-out forwards',
                            }}
                        >
                            {(() => {
                                const dropdownItemStyle = {
                                    fontFamily: "'DM Sans', sans-serif",
                                    fontSize: '0.86rem',
                                    fontWeight: 500,
                                    color: '#12345f',
                                    textDecoration: 'none',
                                    padding: '9px 14px',
                                    borderRadius: 8,
                                    border: 'none',
                                    background: 'none',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    transition: 'color 0.15s, background 0.15s',
                                    display: 'block',
                                    width: '100%',
                                };

                                return !isAuthenticated ? (
                                    <>
                                        <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('')} style={dropdownItemStyle}>Home</button>
                                        <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('products')} style={dropdownItemStyle}>Products</button>
                                        <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('platform')} style={dropdownItemStyle}>Platform</button>
                                        <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('about')} style={dropdownItemStyle}>About section</button>
                                        <Link className="oeja-mobile-link" to="/about" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>About us</Link>
                                        <Link className="oeja-mobile-link" to="/team" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Team</Link>
                                        <Link className="oeja-mobile-link" to="/research" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Vision & Mission</Link>
                                        <Link className="oeja-mobile-link" to="/careers" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Career</Link>
                                        <div style={{ height: 1, background: '#eef3f8', margin: '6px 8px' }} />
                                        {showAskDocCta && (
                                            <Link className="oeja-mobile-link" to="/askdoc" onClick={() => setIsMobileMenuOpen(false)} style={{ ...dropdownItemStyle, color: '#0d9488' }}>AskDoc</Link>
                                        )}
                                        <Link className="oeja-mobile-link" to="/login" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Sign In</Link>
                                        <Link className="oeja-mobile-link" to="/register" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Register</Link>
                                        <Link
                                            to="/careers"
                                            onClick={() => setIsMobileMenuOpen(false)}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                marginTop: 6,
                                                height: '38px',
                                                padding: '0 14px',
                                                background: '#0047ab',
                                                color: '#fff',
                                                borderRadius: 8,
                                                textDecoration: 'none',
                                                fontFamily: "'DM Sans', sans-serif",
                                                fontSize: '0.74rem',
                                                fontWeight: 700,
                                                letterSpacing: '0.1em',
                                                textTransform: 'uppercase',
                                            }}
                                        >
                                            Connect with us
                                        </Link>
                                    </>
                                ) : (
                                    <>
                                        <div
                                            title={`Hello, ${greetingName}`}
                                            style={{
                                                padding: '9px 14px',
                                                color: '#536274',
                                                fontFamily: "'DM Sans', sans-serif",
                                                fontSize: '0.84rem',
                                                fontWeight: 600,
                                                whiteSpace: 'nowrap',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                            }}
                                        >
                                            Hello, {greetingName}
                                        </div>
                                        {!isDashboardRoute && (
                                            <>
                                                <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('products')} style={dropdownItemStyle}>Products</button>
                                                <button type="button" className="oeja-mobile-link" onClick={() => handleNavClick('platform')} style={dropdownItemStyle}>Platform</button>
                                                <Link className="oeja-mobile-link" to="/team" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Team</Link>
                                                <Link className="oeja-mobile-link" to="/research" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Vision & Mission</Link>
                                                <Link className="oeja-mobile-link" to="/careers" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Career</Link>
                                                <Link className="oeja-mobile-link" to="/about" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>About us</Link>
                                                <div style={{ height: 1, background: '#eef3f8', margin: '6px 8px' }} />
                                            </>
                                        )}
                                        {role === 'Patient' && (
                                            <Link className="oeja-mobile-link" to="/scan" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>OejaScan</Link>
                                        )}
                                        {(role === 'Doctor' || role === 'Admin') && (
                                            <Link className="oeja-mobile-link" to="/radiology" onClick={() => setIsMobileMenuOpen(false)} style={dropdownItemStyle}>Scan Doctor</Link>
                                        )}
                                        {showAskDocCta && (
                                            <Link className="oeja-mobile-link" to="/askdoc" onClick={() => setIsMobileMenuOpen(false)} style={{ ...dropdownItemStyle, color: '#0d9488', display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <MessageCircle size={14} /> AskDoc
                                            </Link>
                                        )}
                                        <div className="oeja-compact-only">
                                            <button
                                                type="button"
                                                className="oeja-mobile-link"
                                                aria-expanded={showNotifications}
                                                onClick={() => setShowNotifications((value) => !value)}
                                                style={{ ...dropdownItemStyle, display: 'flex', alignItems: 'center', gap: 8 }}
                                            >
                                                <Bell size={14} /> Notifications{unreadCount > 0 ? ` (${unreadCount} unread)` : ''}
                                            </button>
                                            {showNotifications && (
                                                <div style={{ maxHeight: 190, overflowY: 'auto', padding: '0 8px 8px' }}>
                                                    {notifications.length === 0 ? (
                                                        <p style={{ margin: 0, padding: 8, color: '#64748b', fontSize: '0.8rem' }}>No notifications yet.</p>
                                                    ) : notifications.map((notification) => (
                                                        <button
                                                            key={notification._id}
                                                            type="button"
                                                            onClick={() => handleMarkAsRead(notification._id, notification.isRead)}
                                                            style={{
                                                                display: 'block', width: '100%', padding: 8, border: 0, borderBottom: '1px solid #eef3f8',
                                                                background: notification.isRead ? '#fff' : '#f4f8fd', color: '#12345f', textAlign: 'left',
                                                                fontSize: '0.78rem', cursor: 'pointer',
                                                            }}
                                                        >
                                                            {notification.message}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <Link className="oeja-mobile-link" to={getDashboardLink()} onClick={() => setIsMobileMenuOpen(false)} style={{ ...dropdownItemStyle, color: '#0047ab', display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <LayoutDashboard size={14} /> Dashboard
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            style={{
                                                marginTop: 6,
                                                fontFamily: "'DM Sans', sans-serif",
                                                fontSize: '0.74rem',
                                                fontWeight: 700,
                                                letterSpacing: '0.1em',
                                                textTransform: 'uppercase',
                                                color: '#fff',
                                                background: '#e11d48',
                                                padding: '9px 14px',
                                                borderRadius: 8,
                                                border: 'none',
                                                cursor: 'pointer',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: 6,
                                            }}
                                        >
                                            <LogOut size={14} /> Logout
                                        </button>
                                    </>
                                );
                            })()}
                        </div>
                    )}
                </div>
            </nav>
        </>
    );
};

export default Navbar;
