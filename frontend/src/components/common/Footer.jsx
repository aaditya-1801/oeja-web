import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { 
  HeartPulse, Phone, Mail, MapPin, 
  Facebook, Twitter, Instagram, Linkedin 
} from 'lucide-react';

const Footer = () => {
  const { isAuthenticated, role } = useSelector((state) => state.auth);
  const navigate = useNavigate();
  const location = useLocation();
  const isHomePage = location.pathname === '/';

  // Smart routing: Scrolls if on homepage, navigates if on another page
  const handleNavClick = (sectionId) => {
    if (!isHomePage) {
      navigate(`/${sectionId ? `#${sectionId}` : ''}`);
      // Slight delay to allow page transition before scrolling
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      if (sectionId) {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const getDashboardLink = () => {
    switch (role) {
      case 'Patient': return '/patient/dashboard';
      case 'Doctor': return '/doctor/dashboard';
      case 'Admin': return '/admin/dashboard';
      case 'Partner': return '/partner/dashboard';
      default: return '/login';
    }
  };

  return (
    <footer className="bg-slate-900 pt-20 pb-10 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 pb-16 border-b border-white/10">
          
          {/* Brand & Socials */}
          <div className="lg:col-span-1">
            <div className="flex items-center gap-2 mb-6 cursor-pointer" onClick={() => handleNavClick('')}>
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center text-white">
                <HeartPulse className="w-5 h-5" />
              </div>
              <span className="text-xl font-bold text-white font-serif">Oeja Swasthsetu</span>
            </div>
            <p className="text-slate-400 text-sm leading-relaxed mb-6">
              Providing compassionate, world-class healthcare to the people of India. Your health is our highest calling.
            </p>
            <div className="flex gap-4">
              <a href="#" className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 hover:bg-indigo-600 hover:text-white transition-all"><Facebook className="w-4 h-4" /></a>
              <a href="#" className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 hover:bg-cyan-500 hover:text-white transition-all"><Twitter className="w-4 h-4" /></a>
              <a href="#" className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 hover:bg-pink-600 hover:text-white transition-all"><Instagram className="w-4 h-4" /></a>
              <a href="#" className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-slate-400 hover:bg-indigo-500 hover:text-white transition-all"><Linkedin className="w-4 h-4" /></a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-white font-bold tracking-widest uppercase text-sm mb-6">Quick Links</h4>
            <ul className="space-y-4">
              <li><button onClick={() => handleNavClick('')} className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">Home</button></li>
              <li><button onClick={() => handleNavClick('services')} className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">Services</button></li>
              <li><button onClick={() => handleNavClick('about')} className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">About Us</button></li>
              <li><Link to="/team" className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">Team</Link></li>
              <li><Link to="/research" className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">Research</Link></li>
              <li><Link to="/careers" className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">Careers</Link></li>
              <li>
                <Link to={isAuthenticated ? getDashboardLink() : "/login"} className="text-slate-400 hover:text-cyan-400 text-sm transition-colors">
                  {isAuthenticated ? 'My Dashboard' : 'Patient Portal'}
                </Link>
              </li>
            </ul>
          </div>

          {/* Services */}
          <div>
            <h4 className="text-white font-bold tracking-widest uppercase text-sm mb-6">Services</h4>
            <ul className="space-y-4">
              <li><button onClick={() => handleNavClick('services')} className="text-slate-400 text-sm hover:text-cyan-400 transition-colors">General Consultation</button></li>
              <li><button onClick={() => handleNavClick('services')} className="text-slate-400 text-sm hover:text-cyan-400 transition-colors">Lab Diagnostics</button></li>
              <li><button onClick={() => handleNavClick('services')} className="text-slate-400 text-sm hover:text-cyan-400 transition-colors">Emergency Care</button></li>
              <li><button onClick={() => handleNavClick('services')} className="text-slate-400 text-sm hover:text-cyan-400 transition-colors">Cardiology</button></li>
            </ul>
          </div>

          {/* Contact Info */}
          <div>
            <h4 className="text-white font-bold tracking-widest uppercase text-sm mb-6">Contact</h4>
            <ul className="space-y-4">
              <li className="flex gap-3 text-slate-400 text-sm items-start">
                <MapPin className="w-5 h-5 text-cyan-500 shrink-0" />
                <span>Near DTU,<br/>Delhi — 211001</span>
              </li>
              <li className="flex gap-3 text-slate-400 text-sm items-start">
                <Phone className="w-5 h-5 text-cyan-500 shrink-0" />
                <span>+91 98765 43210<br/>+91 0532-2601100</span>
              </li>
              <li className="flex gap-3 text-slate-400 text-sm items-start">
                <Mail className="w-5 h-5 text-cyan-500 shrink-0" />
                <span>care@oejaswasthsetu.in</span>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Bar */}
        <div className="flex flex-col md:flex-row justify-between items-center pt-8 text-sm text-slate-500">
          <p>&copy; 2026 Oeja Swasthsetu. All rights reserved.</p>
          <div className="flex gap-6 mt-4 md:mt-0">
            <span className="hover:text-cyan-400 cursor-pointer transition-colors">Privacy Policy</span>
            <span className="hover:text-cyan-400 cursor-pointer transition-colors">Terms of Service</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;