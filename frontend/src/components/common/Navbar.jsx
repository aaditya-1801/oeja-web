import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../../store/slices/authSlice';
import { Bell, LogOut, LayoutDashboard, HeartPulse, Menu, MessageCircle, X } from 'lucide-react';
import api from '../../services/api';

const Navbar = () => {
  const { isAuthenticated, role, user, token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const notificationRef = useRef(null);

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';
  const isHomePage = location.pathname === '/';
  const isPatientDashboardRoute =
    isAuthenticated && role === 'Patient' && location.pathname.startsWith('/patient');
  const showAskDocCta = isHomePage || isPatientDashboardRoute;

  // --- 1. DYNAMIC SCROLL EFFECT ---
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // --- 2. NOTIFICATION LOGIC ---
  const handleMarkAsRead = useCallback(async (id, isRead) => {
    if (isRead) return;
    try {
      await api.put(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
      );
    } catch (error) {
      console.error('Failed to mark as read', error);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const getNotifications = async () => {
      try {
        const response = await api.get('/notifications');
        if (isMounted) setNotifications(response.data || []);
      } catch (error) {
        console.error('Failed to fetch notifications', error);
      }
    };

    if (isAuthenticated && token && !isAuthPage) {
      getNotifications();
    }
    return () => { isMounted = false; };
  }, [isAuthenticated, token, isAuthPage]); 

  // Click outside notification dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- 3. NAVIGATION HELPERS ---
  const handleLogout = () => {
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
      default: return '/';
    }
  };

  const handleNavClick = (sectionId) => {
    setIsMobileMenuOpen(false);
    if (!isHomePage) {
      navigate(`/${sectionId ? `#${sectionId}` : ''}`);
    } else {
      if (sectionId) {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const unreadCount = notifications.filter(n => !n.isRead).length;

  // --- 4. DYNAMIC STYLING CLASSES ---
  // If on Homepage AND not scrolled, be transparent. Otherwise, be solid white.
  const isTransparent = isHomePage && !scrolled;
  const navBackground = isTransparent ? 'bg-transparent py-6' : 'bg-white/95 backdrop-blur-md shadow-sm py-3 border-b border-slate-200';
  const textColor = isTransparent ? 'text-white/90 hover:text-white' : 'text-slate-600 hover:text-cyan-600';
  const logoTextColor = isTransparent ? 'text-white' : 'text-slate-900';

  // Do not render navbar on Auth pages to keep them clean (Optional, remove this IF block if you want it there)
  if (isAuthPage) return null;

  return (
    <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${navBackground}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-12">
          
          {/* BRAND LOGO */}
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => handleNavClick('')}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-lg">
              <HeartPulse className="w-6 h-6" />
            </div>
            <span className={`text-xl font-bold tracking-tight font-serif transition-colors ${logoTextColor}`}>
              Oeja <span className="text-cyan-500">Swasthsetu</span>
            </span>
          </div>

          {/* MIDDLE LINKS (Only show if logged out) */}
          {!isAuthenticated && (
            <div className="hidden md:flex items-center gap-8 text-sm font-bold">
              <button onClick={() => handleNavClick('')} className={`${textColor} transition-colors`}>Home</button>
              <button onClick={() => handleNavClick('services')} className={`${textColor} transition-colors`}>Services</button>
              <button onClick={() => handleNavClick('about')} className={`${textColor} transition-colors`}>About</button>
            </div>
          )}

          {/* RIGHT ACTIONS */}
          <div className="hidden md:flex items-center space-x-4">
            {isAuthenticated ? (
              <>
                <span className={`text-sm font-bold mr-2 ${isTransparent ? 'text-white' : 'text-slate-700'}`}>
                  Hello, {user?.firstName}
                </span>

                {showAskDocCta ? (
                  <Link to="/askdoc" className={`flex items-center px-4 py-2 text-sm font-bold rounded-xl transition-colors ${isTransparent ? 'text-white bg-white/10 hover:bg-white/20' : 'text-cyan-700 bg-cyan-50 hover:bg-cyan-100'}`}>
                    <MessageCircle className="w-4 h-4 mr-2" /> AskDoc
                  </Link>
                ) : null}

                {/* Notification Bell */}
                <div className="relative" ref={notificationRef}>
                  <button 
                    onClick={() => setShowNotifications(!showNotifications)}
                    className={`relative p-2 rounded-full transition-colors focus:outline-none ${isTransparent ? 'text-white hover:bg-white/20' : 'text-slate-500 hover:bg-slate-100'}`}
                  >
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 flex items-center justify-center w-4 h-4 text-[10px] font-bold text-white bg-rose-500 border-2 border-white rounded-full">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {/* Dropdown */}
                  {showNotifications && (
                    <div className="absolute right-0 w-80 mt-2 bg-white border rounded-xl shadow-xl border-slate-200 top-full overflow-hidden animate-in fade-in zoom-in duration-200">
                      <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
                        <h3 className="text-sm font-bold text-slate-800">Notifications</h3>
                      </div>
                      <div className="max-h-80 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <div className="p-6 text-sm text-center text-slate-500">No notifications yet.</div>
                        ) : (
                          notifications.map((notif) => (
                            <div 
                              key={notif._id} 
                              onClick={() => handleMarkAsRead(notif._id, notif.isRead)}
                              className={`p-4 border-b border-slate-50 cursor-pointer transition-colors hover:bg-slate-50 ${!notif.isRead ? 'bg-indigo-50/50' : 'bg-white'}`}
                            >
                              <p className={`text-sm ${!notif.isRead ? 'font-bold text-slate-900' : 'text-slate-600'}`}>{notif.message}</p>
                              <span className="block mt-1 text-[10px] text-slate-400 uppercase tracking-wider font-bold">
                                {new Date(notif.createdAt).toLocaleDateString()} • {new Date(notif.createdAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <Link to={getDashboardLink()} className="flex items-center px-4 py-2 text-sm font-bold text-indigo-600 bg-indigo-50 rounded-xl hover:bg-indigo-100 transition-colors">
                  <LayoutDashboard className="w-4 h-4 mr-2" /> Dashboard
                </Link>

                <button onClick={handleLogout} className="flex items-center px-4 py-2 text-sm font-bold text-white transition-colors bg-rose-500 rounded-xl hover:bg-rose-600 shadow-md shadow-rose-200">
                  <LogOut className="w-4 h-4 mr-2" /> Logout
                </button>
              </>
            ) : (
              <>
                {showAskDocCta ? (
                  <Link to="/askdoc" className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${isTransparent ? 'text-white hover:bg-white/10' : 'text-cyan-700 hover:bg-cyan-50'}`}>
                    AskDoc
                  </Link>
                ) : null}
                <Link to="/login" className={`px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${isTransparent ? 'text-white hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100'}`}>
                  Sign In
                </Link>
                <Link to="/register" className="px-6 py-2.5 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-indigo-600 to-cyan-500 shadow-lg shadow-indigo-200 hover:shadow-xl hover:-translate-y-0.5 transition-all">
                  Register
                </Link>
              </>
            )}
          </div>

          {/* MOBILE MENU TOGGLE */}
          <div className="md:hidden flex items-center">
            <button onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className={`p-2 ${isTransparent ? 'text-white' : 'text-slate-900'}`}>
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* MOBILE DROPDOWN MENU */}
      {isMobileMenuOpen && (
        <div className="md:hidden absolute top-full left-0 w-full bg-white border-b border-slate-200 shadow-xl py-4 px-6 flex flex-col gap-4 animate-in slide-in-from-top-4">
          {!isAuthenticated ? (
            <>
              <button onClick={() => handleNavClick('')} className="text-left text-slate-700 font-bold py-2">Home</button>
              <button onClick={() => handleNavClick('services')} className="text-left text-slate-700 font-bold py-2">Services</button>
              <button onClick={() => handleNavClick('about')} className="text-left text-slate-700 font-bold py-2">About Us</button>
              <div className="h-px bg-slate-100 my-2"></div>
              {showAskDocCta ? (
                <Link to="/askdoc" onClick={() => setIsMobileMenuOpen(false)} className="text-center bg-cyan-50 text-cyan-700 font-bold py-3 rounded-xl">AskDoc</Link>
              ) : null}
              <Link to="/login" onClick={() => setIsMobileMenuOpen(false)} className="text-center bg-slate-100 text-slate-800 font-bold py-3 rounded-xl">Sign In</Link>
              <Link to="/register" onClick={() => setIsMobileMenuOpen(false)} className="text-center bg-gradient-to-r from-indigo-600 to-cyan-500 text-white font-bold py-3 rounded-xl">Register</Link>
            </>
          ) : (
            <>
               <span className="text-sm font-bold text-slate-500 uppercase tracking-widest mb-2">Menu</span>
               {showAskDocCta ? (
                 <Link to="/askdoc" onClick={() => setIsMobileMenuOpen(false)} className="flex items-center text-cyan-700 font-bold py-2">
                   <MessageCircle className="w-5 h-5 mr-3" /> AskDoc
                 </Link>
               ) : null}
               <Link to={getDashboardLink()} onClick={() => setIsMobileMenuOpen(false)} className="flex items-center text-slate-700 font-bold py-2">
                 <LayoutDashboard className="w-5 h-5 mr-3 text-indigo-500" /> Dashboard
               </Link>
               <button onClick={handleLogout} className="flex items-center text-rose-600 font-bold py-2 text-left">
                 <LogOut className="w-5 h-5 mr-3" /> Logout
               </button>
            </>
          )}
        </div>
      )}
    </nav>
  );
};

export default Navbar;