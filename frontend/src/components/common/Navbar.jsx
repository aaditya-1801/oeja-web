import { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { io } from 'socket.io-client';
import { logout } from '../../store/slices/authSlice';
import { Bell, LogOut, LayoutDashboard, MessageCircle, ScanLine, Stethoscope, X } from 'lucide-react';
import api from '../../services/api';
import { endPhoneSession } from '../../services/phoneSession';
import ServiceTooltip from './ServiceTooltip';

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
    <span
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        height: 2,
        borderRadius: 2,
        background: 'currentColor',
        transformOrigin: 'center',
        transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
        transform: isOpen ? 'translateY(6px) rotate(45deg)' : 'translateY(0) rotate(0deg)',
      }}
    />
    <span
      style={{
        position: 'absolute',
        left: 0,
        top: 6,
        width: '100%',
        height: 2,
        borderRadius: 2,
        background: 'currentColor',
        transformOrigin: 'center',
        transition: 'opacity 0.2s ease, transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        opacity: isOpen ? 0 : 1,
        transform: isOpen ? 'scaleX(0)' : 'scaleX(1)',
      }}
    />
    <span
      style={{
        position: 'absolute',
        left: 0,
        top: 12,
        width: '100%',
        height: 2,
        borderRadius: 2,
        background: 'currentColor',
        transformOrigin: 'center',
        transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
        transform: isOpen ? 'translateY(-6px) rotate(-45deg)' : 'translateY(0) rotate(0deg)',
      }}
    />
  </span>
);

const OejaLogo = () => (
  <img
    src="/logo.png"
    alt="Oeja Swasthsetu"
    width="40"
    height="40"
    style={{ objectFit: 'contain' }}
  />
);

const Navbar = () => {
  const { isAuthenticated, role, user, token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const [notifications, setNotifications] = useState([]);
  const [liveToast, setLiveToast] = useState(null);
  const [logoutError, setLogoutError] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [menuOpenPath, setMenuOpenPath] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const notificationRef = useRef(null);
  const navRef = useRef(null);

  const greetingName =
    typeof user?.firstName === 'string'
      ? user.firstName.trim().replace(/\s+Demo$/i, '').trim() || 'there'
      : 'there';

  const isMobileMenuOpen = menuOpenPath === location.pathname;
  const setIsMobileMenuOpen = useCallback(
    (valueOrUpdater) => {
      setMenuOpenPath((prevPath) => {
        const prevOpen = prevPath === location.pathname;
        const nextOpen =
          typeof valueOrUpdater === 'function' ? valueOrUpdater(prevOpen) : valueOrUpdater;
        return nextOpen ? location.pathname : null;
      });
    },
    [location.pathname],
  );

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';
  const isHomePage = location.pathname === '/';
  const isPatientDashboardRoute =
    isAuthenticated && role === 'Patient' && location.pathname.startsWith('/patient');
  const isOnPatientDashboard =
    role === 'Patient' &&
    (location.pathname === '/patient/dashboard' || location.pathname === '/patient/dashboard/');
  const showAskDocCta = !isAuthenticated || isHomePage || isPatientDashboardRoute;

  const isDashboardRoute =
    location.pathname.startsWith('/patient') ||
    location.pathname.startsWith('/doctor') ||
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/rekha') ||
    location.pathname.startsWith('/scan') ||
    location.pathname.startsWith('/radiology') ||
    location.pathname.startsWith('/research/datasets');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleMarkAsRead = useCallback(async (id, isRead, actionUrl = '') => {
    if (!isRead && id && !String(id).startsWith('live-')) {
      try {
        await api.put(`/notifications/${id}/read`);
        setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      } catch (e) {
        console.error(e);
      }
    } else if (!isRead && id) {
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    }
    if (actionUrl && typeof actionUrl === 'string' && actionUrl.startsWith('/')) {
      setShowNotifications(false);
      navigate(actionUrl);
    }
  }, [navigate]);

  const handleMarkAllAsRead = useCallback(async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const fetchNotifs = async () => {
      try {
        const res = await api.get('/notifications');
        if (mounted) setNotifications(res.data || []);
      } catch (e) {
        console.error(e);
      }
    };
    if (isAuthenticated && token && !isAuthPage) fetchNotifs();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, token, isAuthPage]);

  // Global real-time notification listener (Socket.io) so users receive instant alerts everywhere
  useEffect(() => {
    if (!isAuthenticated || !token || !user?._id || isAuthPage || import.meta.env.MODE === 'test') {
      return undefined;
    }
    let socket;
    let dismissTimer;
    try {
      const socketUrl = (import.meta.env.VITE_API_URL || '/api').replace(/\/api\/?$/, '');
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        auth: { token },
      });
      socket.on('connect', () => {
        socket.emit('join', String(user._id));
      });
      socket.on('notification', (payload) => {
        if (!payload?.message) return;
        const normalized = {
          _id: payload._id || `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: payload.title || 'Oeja Notification',
          message: payload.message,
          type: payload.type || 'System',
          priority: payload.priority || 'normal',
          actionUrl: payload.actionUrl || '',
          isRead: false,
          createdAt: payload.createdAt || payload.timestamp || new Date().toISOString(),
        };
        setNotifications((prev) => [
          normalized,
          ...prev.filter((item) => item._id !== normalized._id),
        ].slice(0, 30));
        setLiveToast(normalized);
        window.clearTimeout(dismissTimer);
        if (normalized.priority !== 'critical') {
          dismissTimer = window.setTimeout(() => setLiveToast(null), 8000);
        }
        if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted' && document.hidden) {
          try {
            new window.Notification(normalized.title, { body: normalized.message });
          } catch {
            // Browser notifications optional
          }
        }
      });
    } catch {
      // Socket optional in restricted environments
    }
    return () => {
      window.clearTimeout(dismissTimer);
      if (socket) socket.disconnect();
    };
  }, [isAuthenticated, token, user?._id, isAuthPage]);

  useEffect(() => {
    const handler = (e) => {
      if (notificationRef.current && !notificationRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
      if (isMobileMenuOpen && navRef.current && !navRef.current.contains(e.target)) {
        setIsMobileMenuOpen(false);
      }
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
    try {
      await endPhoneSession();
    } catch {
      setLogoutError('Could not sign out. Please check your connection and try again.');
      return;
    }
    setLogoutError('');
    dispatch(logout());
    setNotifications([]);
    navigate('/login');
  };

  const getDashboardLink = () => {
    switch (role) {
      case 'Patient':
        return '/patient/dashboard';
      case 'Doctor':
        return '/doctor/dashboard';
      case 'Admin':
        return '/admin/dashboard';
      case 'Helper':
        return '/rekha/helper';
      case 'Researcher':
        return '/research/datasets';
      default:
        return '/';
    }
  };

  const NAVBAR_HEIGHT = 74;
  const SCROLL_GAP = 10;

  const scrollToSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - NAVBAR_HEIGHT - SCROLL_GAP;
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
    } else if (sectionId) {
      scrollToSection(sectionId);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  if (isAuthPage) return null;

  const navLinkStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.78rem',
    fontWeight: 500,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#12345f',
    textDecoration: 'none',
    padding: '4px 0',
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
    fontWeight: 600,
    borderBottom: '2px solid #0047ab',
  };

  const dropdownItemStyle = {
    fontFamily: "'DM Sans', sans-serif",
    fontSize: '0.86rem',
    fontWeight: 500,
    color: '#12345f',
    textDecoration: 'none',
    padding: '9px 14px',
    borderRadius: 6,
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'color 0.15s, background 0.15s',
    display: 'block',
    width: '100%',
  };

  return (
    <>
      {logoutError && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 82,
            right: 16,
            zIndex: 250,
            maxWidth: 340,
            padding: '12px 16px',
            background: '#fff1f2',
            color: '#9f1239',
            border: '1px solid #fecdd3',
            borderRadius: 8,
            fontSize: '0.84rem',
          }}
        >
          {logoutError}
        </div>
      )}

      <style>{`
        .oeja-nav-link:hover { color: #0047ab !important; }
        .oeja-notif-item:hover { background: #eaf3fb !important; }
        .oeja-mobile-link:hover { color: #0047ab !important; background: #eaf3fb !important; }
        @media (max-width: 1120px) {
          .oeja-primary-links { display: none !important; }
        }
        @media (max-width: 900px) {
          .oeja-desktop-actions { display: none !important; }
        }
        .oeja-compact-only { display: none; }
        @media (max-width: 900px) {
          .oeja-compact-only { display: block; }
        }
        .oeja-nav-inner {
          height: var(--oeja-nav-h, 64px);
          padding: 0 16px;
          gap: 12px;
        }
        @media (min-width: 768px) {
          .oeja-nav-inner {
            padding: 0 clamp(24px, 3vw, 56px);
            gap: 20px;
          }
        }
        @keyframes oejaDropdownIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      <nav
        ref={navRef}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 200,
          background: 'rgba(255, 255, 255, 0.97)',
          backdropFilter: 'blur(16px)',
          borderBottom: '1px solid #c2d6ec',
          boxShadow: scrolled ? '0 2px 24px rgba(11, 26, 63, 0.09)' : 'none',
          transition: 'box-shadow 0.25s',
        }}
      >
        <div
          className="oeja-nav-inner"
          style={{
            position: 'relative',
            maxWidth: 1600,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {/* Brand — matching oejaswasthsetu.com */}
          <div
            className="oeja-brand min-w-0"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              cursor: 'pointer',
              flexShrink: 1,
            }}
            onClick={() => handleNavClick('')}
          >
            <OejaLogo />
            <span
              style={{
                fontFamily: "'Cormorant Garamond', serif",
                fontSize: 'clamp(1.25rem, 2.5vw, 1.95rem)',
                fontWeight: 800,
                color: '#0047ab',
                letterSpacing: '-0.02em',
                lineHeight: 1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Oeja Swasthsetu
            </span>
          </div>

          {/* Center Links — exact oejaswasthsetu.com order */}
          {!isDashboardRoute && (
            <div
              className="oeja-primary-links hidden md:flex"
              style={{
                alignItems: 'center',
                gap: 32,
                justifyContent: 'center',
                flex: 1,
                whiteSpace: 'nowrap',
              }}
            >
              <button
                type="button"
                onClick={() => handleNavClick('products')}
                className="oeja-nav-link"
                style={navLinkStyle}
              >
                Products
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('platform')}
                className="oeja-nav-link"
                style={navLinkStyle}
              >
                Platform
              </button>
              <Link
                to="/team"
                className="oeja-nav-link"
                style={location.pathname === '/team' ? activeNavLinkStyle : navLinkStyle}
              >
                Team
              </Link>
              <button
                type="button"
                onClick={() => handleNavClick('mission')}
                className="oeja-nav-link"
                style={navLinkStyle}
              >
                Mission
              </button>
              <Link
                to="/careers"
                className="oeja-nav-link"
                style={location.pathname === '/careers' ? activeNavLinkStyle : navLinkStyle}
              >
                Career
              </Link>
            </div>
          )}

          {/* Right Action Cluster */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <div
              className="oeja-desktop-actions hidden md:flex"
              style={{ alignItems: 'center', gap: 10, minWidth: 0, justifyContent: 'flex-end' }}
            >
              {isAuthenticated ? (
                <>
                  <span
                    className="oeja-user-greeting"
                    title={`Hello, ${greetingName}`}
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.84rem',
                      fontWeight: 500,
                      color: '#3d5070',
                      flex: '0 1 150px',
                      minWidth: 0,
                      maxWidth: 150,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginRight: 2,
                    }}
                  >
                    Hello, {greetingName}
                  </span>

                  {role === 'Patient' && (
                    <ServiceTooltip content="A second opinion for your scans." placement="bottom" className="inline-flex">
                      <Link
                        to="/scan"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          color: '#0047ab',
                          textDecoration: 'none',
                          padding: '8px 13px',
                          border: '1px solid #c2d6ec',
                          borderRadius: 4,
                          background: '#f4f8fd',
                        }}
                      >
                        <ScanLine size={14} /> OejaScan
                      </Link>
                    </ServiceTooltip>
                  )}

                  {(role === 'Doctor' || role === 'Admin') && (
                    <Link
                      to="/radiology"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: '#0d9488',
                        textDecoration: 'none',
                        padding: '8px 13px',
                        border: '1px solid rgba(13,148,136,0.3)',
                        borderRadius: 4,
                        background: 'rgba(13,148,136,0.06)',
                      }}
                    >
                      <Stethoscope size={14} /> Scan Doctor
                    </Link>
                  )}

                  {showAskDocCta && (
                    <ServiceTooltip content="Consult a doctor for better treatment, guidance and medication." placement="bottom" className="inline-flex">
                      <Link
                        to="/askdoc"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          color: '#0d9488',
                          textDecoration: 'none',
                          padding: '8px 13px',
                          border: '1px solid rgba(13,148,136,0.3)',
                          borderRadius: 4,
                          background: 'rgba(13,148,136,0.06)',
                        }}
                      >
                        <MessageCircle size={14} /> AskDoc
                      </Link>
                    </ServiceTooltip>
                  )}

                  {/* Notification Bell */}
                  <div style={{ position: 'relative' }} ref={notificationRef}>
                    <button
                      type="button"
                      aria-label="Notifications"
                      onClick={() => setShowNotifications((v) => !v)}
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 6,
                        border: '1px solid #c2d6ec',
                        background: '#f4f8fd',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        position: 'relative',
                      }}
                    >
                      <Bell size={16} color="#3d5070" />
                      {unreadCount > 0 && (
                        <span
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: '#e11d48',
                            border: '2px solid #fff',
                          }}
                        />
                      )}
                    </button>

                    {showNotifications && (
                      <div
                        style={{
                          position: 'absolute',
                          right: 0,
                          top: 'calc(100% + 8px)',
                          width: 'min(320px, calc(100vw - 24px))',
                          background: '#fff',
                          borderRadius: 10,
                          boxShadow: '0 8px 40px rgba(11, 26, 63, 0.14)',
                          border: '1px solid #c2d6ec',
                          overflow: 'hidden',
                          zIndex: 300,
                        }}
                      >
                        <div
                          style={{
                            padding: '12px 16px',
                            borderBottom: '1px solid #eaf3fb',
                            background: '#f4f8fd',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span
                            style={{
                              fontFamily: "'DM Sans',sans-serif",
                              fontWeight: 700,
                              fontSize: '0.72rem',
                              color: '#07112e',
                              letterSpacing: '0.1em',
                              textTransform: 'uppercase',
                            }}
                          >
                            Notifications
                          </span>
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={handleMarkAllAsRead}
                              style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                fontFamily: "'DM Sans',sans-serif",
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                color: '#0047ab',
                              }}
                            >
                              Mark all read
                            </button>
                          )}
                        </div>
                        <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                          {notifications.length === 0 ? (
                            <div
                              style={{
                                padding: 24,
                                textAlign: 'center',
                                fontFamily: "'DM Sans',sans-serif",
                                fontSize: '0.83rem',
                                color: '#6b7f99',
                              }}
                            >
                              No notifications yet.
                            </div>
                          ) : (
                            notifications.map((n) => (
                              <div
                                key={n._id}
                                className="oeja-notif-item"
                                onClick={() => handleMarkAsRead(n._id, n.isRead, n.actionUrl)}
                                style={{
                                  padding: '12px 16px',
                                  borderBottom: '1px solid #eaf3fb',
                                  cursor: 'pointer',
                                  background: !n.isRead ? 'rgba(0,71,171,0.05)' : '#fff',
                                  transition: 'background 0.15s',
                                }}
                              >
                                {n.title && (
                                  <p
                                    style={{
                                      fontFamily: "'DM Sans',sans-serif",
                                      fontSize: '0.75rem',
                                      fontWeight: 700,
                                      color: n.priority === 'critical' ? '#b91c1c' : n.priority === 'high' ? '#92400e' : '#0047ab',
                                      marginBottom: 2,
                                    }}
                                  >
                                    {n.title}
                                  </p>
                                )}
                                <p
                                  style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: '0.82rem',
                                    fontWeight: n.isRead ? 400 : 600,
                                    color: '#071228',
                                    marginBottom: 3,
                                  }}
                                >
                                  {n.message}
                                </p>
                                <span
                                  style={{
                                    fontFamily: "'DM Sans',sans-serif",
                                    fontSize: '0.7rem',
                                    color: '#6b7f99',
                                  }}
                                >
                                  {new Date(n.createdAt).toLocaleDateString()} ·{' '}
                                  {new Date(n.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Dashboard */}
                  {!isOnPatientDashboard && (
                    <Link
                      to={getDashboardLink()}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontFamily: "'DM Sans', sans-serif",
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: '#07112e',
                        textDecoration: 'none',
                        padding: '8px 14px',
                        border: '1px solid #c2d6ec',
                        borderRadius: 4,
                        background: '#ffffff',
                      }}
                    >
                      <LayoutDashboard size={14} /> Dashboard
                    </Link>
                  )}

                  {/* Logout */}
                  <button
                    type="button"
                    onClick={handleLogout}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#fff',
                      background: '#be123c',
                      padding: '9px 16px',
                      border: 'none',
                      borderRadius: 4,
                      cursor: 'pointer',
                    }}
                  >
                    <LogOut size={14} /> Logout
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/askdoc"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#0d9488',
                      textDecoration: 'none',
                      padding: '9px 14px',
                      border: '1px solid rgba(13,148,136,0.32)',
                      borderRadius: 4,
                      background: 'rgba(13,148,136,0.06)',
                    }}
                  >
                    <MessageCircle size={14} /> AskDoc
                  </Link>

                  <Link
                    to="/login"
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#ffffff',
                      textDecoration: 'none',
                      padding: '10px 20px',
                      background: '#0047ab',
                      border: '1px solid #0047ab',
                      borderRadius: 4,
                      boxShadow: '0 2px 10px rgba(0, 71, 171, 0.22)',
                    }}
                  >
                    Sign In
                  </Link>

                  <Link
                    to="/register"
                    style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#12345f',
                      textDecoration: 'none',
                      padding: '9px 16px',
                      border: '1px solid #c2d6ec',
                      borderRadius: 4,
                      background: '#ffffff',
                    }}
                  >
                    Register
                  </Link>
                </>
              )}
            </div>

            {/* Hamburger Toggle — matches oejaswasthsetu.com 42x38 bordered button */}
            <button
              type="button"
              className="oeja-nav-toggle"
              aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen((v) => !v)}
              style={{
                width: 42,
                height: 38,
                background: '#ffffff',
                border: '1px solid #c2d6ec',
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#0047ab',
                padding: 0,
                flexShrink: 0,
              }}
            >
              <HamburgerIcon isOpen={isMobileMenuOpen} />
            </button>
          </div>

          {/* Floating Dropdown Menu — matches oejaswasthsetu.com hamburger menu */}
          {isMobileMenuOpen && (
            <div
              role="menu"
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 16,
                width: 248,
                maxWidth: 'calc(100vw - 32px)',
                maxHeight: 'calc(100vh - 96px)',
                overflowY: 'auto',
                background: '#ffffff',
                border: '1px solid #c2d6ec',
                borderRadius: 8,
                boxShadow: '0 8px 40px rgba(11, 26, 63, 0.14)',
                padding: '10px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                zIndex: 250,
                animation: 'oejaDropdownIn 0.18s ease-out forwards',
              }}
            >
              {!isAuthenticated ? (
                <>
                  <Link
                    className="oeja-mobile-link"
                    to="/about"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    About Us
                  </Link>
                  <button
                    type="button"
                    className="oeja-mobile-link"
                    onClick={() => handleNavClick('products')}
                    style={dropdownItemStyle}
                  >
                    Products
                  </button>
                  <button
                    type="button"
                    className="oeja-mobile-link"
                    onClick={() => handleNavClick('platform')}
                    style={dropdownItemStyle}
                  >
                    Platform
                  </button>
                  <Link
                    className="oeja-mobile-link"
                    to="/research"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    Explore Our Work
                  </Link>
                  <Link
                    className="oeja-mobile-link"
                    to="/team"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    Team
                  </Link>
                  <button
                    type="button"
                    className="oeja-mobile-link"
                    onClick={() => handleNavClick('mission')}
                    style={dropdownItemStyle}
                  >
                    Vision &amp; Mission
                  </button>
                  <Link
                    className="oeja-mobile-link"
                    to="/careers"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    Careers
                  </Link>
                  <Link
                    className="oeja-mobile-link"
                    to="/internship"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    Internship
                  </Link>
                  <div style={{ height: 1, background: '#eaf3fb', margin: '6px 8px' }} />
                  <Link
                    className="oeja-mobile-link"
                    to="/askdoc"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={{ ...dropdownItemStyle, color: '#0d9488', fontWeight: 600 }}
                  >
                    AskDoc Instant Consult
                  </Link>
                  <Link
                    className="oeja-mobile-link"
                    to="/login"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={dropdownItemStyle}
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setIsMobileMenuOpen(false)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 6,
                      height: 38,
                      padding: '0 14px',
                      background: '#0047ab',
                      color: '#ffffff',
                      borderRadius: 4,
                      textDecoration: 'none',
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Register
                  </Link>
                </>
              ) : (
                <>
                  <div
                    title={`Hello, ${greetingName}`}
                    style={{
                      padding: '9px 14px',
                      color: '#3d5070',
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
                      <Link
                        className="oeja-mobile-link"
                        to="/about"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        About Us
                      </Link>
                      <button
                        type="button"
                        className="oeja-mobile-link"
                        onClick={() => handleNavClick('products')}
                        style={dropdownItemStyle}
                      >
                        Products
                      </button>
                      <button
                        type="button"
                        className="oeja-mobile-link"
                        onClick={() => handleNavClick('platform')}
                        style={dropdownItemStyle}
                      >
                        Platform
                      </button>
                      <Link
                        className="oeja-mobile-link"
                        to="/research"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        Explore Our Work
                      </Link>
                      <Link
                        className="oeja-mobile-link"
                        to="/team"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        Team
                      </Link>
                      <Link
                        className="oeja-mobile-link"
                        to="/careers"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        Careers
                      </Link>
                      <Link
                        className="oeja-mobile-link"
                        to="/internship"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        Internship
                      </Link>
                      <div style={{ height: 1, background: '#eaf3fb', margin: '6px 8px' }} />
                    </>
                  )}
                  {role === 'Patient' && (
                    <ServiceTooltip content="A second opinion for your scans." placement="top">
                      <Link
                        className="oeja-mobile-link"
                        to="/scan"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={dropdownItemStyle}
                      >
                        OejaScan
                      </Link>
                    </ServiceTooltip>
                  )}
                  {(role === 'Doctor' || role === 'Admin') && (
                    <Link
                      className="oeja-mobile-link"
                      to="/radiology"
                      onClick={() => setIsMobileMenuOpen(false)}
                      style={dropdownItemStyle}
                    >
                      Scan Doctor
                    </Link>
                  )}
                  {showAskDocCta && (
                    <ServiceTooltip content="Consult a doctor for better treatment, guidance and medication." placement="top">
                      <Link
                        className="oeja-mobile-link"
                        to="/askdoc"
                        onClick={() => setIsMobileMenuOpen(false)}
                        style={{
                          ...dropdownItemStyle,
                          color: '#0d9488',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <MessageCircle size={14} /> AskDoc
                      </Link>
                    </ServiceTooltip>
                  )}
                  <div className="oeja-compact-only">
                    <button
                      type="button"
                      className="oeja-mobile-link"
                      aria-expanded={showNotifications}
                      onClick={() => setShowNotifications((value) => !value)}
                      style={{
                        ...dropdownItemStyle,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <Bell size={14} /> Notifications
                      {unreadCount > 0 ? ` (${unreadCount} unread)` : ''}
                    </button>
                    {showNotifications && (
                      <div style={{ maxHeight: 190, overflowY: 'auto', padding: '0 8px 8px' }}>
                        {notifications.length === 0 ? (
                          <p style={{ margin: 0, padding: 8, color: '#64748b', fontSize: '0.8rem' }}>
                            No notifications yet.
                          </p>
                        ) : (
                          notifications.map((notification) => (
                            <button
                              key={notification._id}
                              type="button"
                              onClick={() =>
                                handleMarkAsRead(notification._id, notification.isRead)
                              }
                              style={{
                                display: 'block',
                                width: '100%',
                                padding: 8,
                                border: 0,
                                borderBottom: '1px solid #eaf3fb',
                                background: notification.isRead ? '#fff' : '#f4f8fd',
                                color: '#12345f',
                                textAlign: 'left',
                                fontSize: '0.78rem',
                                cursor: 'pointer',
                              }}
                            >
                              {notification.message}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  {!isOnPatientDashboard && (
                    <Link
                      className="oeja-mobile-link"
                      to={getDashboardLink()}
                      onClick={() => setIsMobileMenuOpen(false)}
                      style={{
                        ...dropdownItemStyle,
                        color: '#0047ab',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 600,
                      }}
                    >
                      <LayoutDashboard size={14} /> Dashboard
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    style={{
                      marginTop: 6,
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#fff',
                      background: '#be123c',
                      padding: '9px 14px',
                      borderRadius: 4,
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
              )}
            </div>
          )}
        </div>
      </nav>

      {/* Live Real-Time Notification Toast (Incoming Calls, Closure Alerts, Job Updates) */}
      {liveToast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 'calc(var(--oeja-nav-h, 74px) + 12px)',
            right: 16,
            zIndex: 1100,
            maxWidth: 360,
            width: 'calc(100vw - 32px)',
            borderRadius: 14,
            border: liveToast.priority === 'critical'
              ? '1.5px solid #ef4444'
              : liveToast.priority === 'high'
                ? '1.5px solid #f59e0b'
                : '1px solid #c2d6ec',
            background: '#ffffff',
            boxShadow: '0 14px 36px rgba(7, 17, 46, 0.18)',
            padding: '12px 14px',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: liveToast.priority === 'critical' ? '#b91c1c' : liveToast.priority === 'high' ? '#92400e' : '#0047ab',
                }}
              >
                {liveToast.title}
              </p>
              <p style={{ margin: '3px 0 0', fontSize: '0.8rem', color: '#071228', lineHeight: 1.4 }}>
                {liveToast.message}
              </p>
              {liveToast.actionUrl && (
                <button
                  type="button"
                  onClick={() => {
                    const target = liveToast.actionUrl;
                    setLiveToast(null);
                    navigate(target);
                  }}
                  style={{
                    marginTop: 8,
                    background: '#0047ab',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '5px 10px',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Open Now
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setLiveToast(null)}
              style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 2 }}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default Navbar;
