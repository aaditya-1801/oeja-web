import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Home, Calendar, FileText, User, Users, CheckSquare, Award, MessageCircle, Brain, Building2, Settings2, Sparkles, ShieldCheck, BadgeCheck } from 'lucide-react';
import ServiceTooltip from './ServiceTooltip';
import PatientAvatar from './PatientAvatar';

let savedSidebarScrollTop = 0;

const Sidebar = () => {
  const { role, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const navRef = useRef(null);

  useLayoutEffect(() => {
    if (navRef.current) {
      navRef.current.scrollTop = savedSidebarScrollTop;
    }
  }, [location.pathname]);

  const handleNavScroll = () => {
    if (navRef.current) {
      savedSidebarScrollTop = navRef.current.scrollTop;
    }
  };

  // 1. Links for Patients
  const patientLinks = [
    { name: 'Dashboard', path: '/patient/dashboard', icon: Home },
    { name: 'OejaScan Second Opinion', path: '/scan', icon: Sparkles, tooltip: 'A second opinion for your scans.' },
    { name: 'Scan Consent Settings', path: '/scan/consents', icon: Settings2, tooltip: 'Manage your scan sharing and research consent preferences.' },
    { name: 'My Appointments', path: '/patient/appointments', icon: Calendar, tooltip: 'View and manage your scheduled doctor appointments.' },
    { name: 'Book Appointment', path: '/patient/appointments/book', icon: CheckSquare, tooltip: 'Find a doctor and schedule an appointment.' },
    { name: 'Book Rekha Help', path: '/patient/rekha/book', icon: Building2, tooltip: 'Book a verified companion for hospital visits and report pickup.' },
    { name: 'My Rekha Bookings', path: '/patient/rekha/bookings', icon: Calendar, tooltip: 'Track and manage your Rekha companion bookings.' },
    { name: 'Chat with Bot',   path: '/patient/chat',        icon: MessageCircle, tooltip: 'Chat with the AI health assistant for general guidance.' },
    { name: 'AI Analysis',     path: '/patient/ai-analysis', icon: Brain, tooltip: 'Upload a medical report to review key findings with AI.' },
    { name: 'Oeja Vault & ABHA', path: '/patient/vault',     icon: ShieldCheck, tooltip: 'Store medical records securely and manage ABHA sharing.' },
    { name: 'Medical Records', path: '/patient/records',      icon: FileText, tooltip: 'View your prescriptions, lab reports, and uploaded records.' },
    { name: 'Vault Access', path: '/patient/vault/access', icon: ShieldCheck, tooltip: 'Review and control doctor access requests to your Vault.' },
    { name: 'ABHA', path: '/patient/abha', icon: BadgeCheck, tooltip: 'Link and verify your ABHA health ID with your account.' },
    
    { name: 'My Profile', path: '/patient/profile', icon: User, tooltip: 'View and update your personal and medical profile.' },
  ];

  // 2. Links for Doctors
  const doctorLinks = [
    { name: 'Dashboard', path: '/doctor/dashboard', icon: Home },
    { name: 'Radiology Blind Portal', path: '/radiology', icon: Sparkles },
    { name: 'Manage Schedule', path: '/doctor/schedule', icon: Calendar },
    { name: 'My Patients', path: '/doctor/patients', icon: Users },
    { name: 'Professional Profile', path: '/doctor/profile', icon: Award }, // Using Award icon for professional profile
  ];

  const volunteerLinks = [
    { name: 'Volunteer Dashboard', path: '/volunteer/dashboard', icon: Home },
  ];

  const helperLinks = [
    { name: 'Rekha Application', path: '/rekha/helper', icon: User },
  ];

  const researcherLinks = [
    { name: 'Copy 3 Research Datasets', path: '/research/datasets', icon: FileText },
  ];

  const adminLinks = [
    { name: 'Admin Dashboard', path: '/admin/dashboard', icon: Home },
    { name: 'OejaScan Ops & QA', path: '/admin/oejascan', icon: Sparkles },
    { name: 'Rekha Ops & Safety', path: '/admin/rekha-ops', icon: Award },
    { name: 'Verify Rekha Helpers', path: '/admin/rekha-helpers', icon: Users },
    { name: 'Manage Rekha Hospitals', path: '/admin/rekha-hospitals', icon: Building2 },
    { name: 'Rekha Bookings', path: '/admin/rekha-bookings', icon: Calendar },
    { name: 'Rekha Refunds', path: '/admin/rekha-refunds', icon: FileText },
  ];

  const partnerLinks = [
    { name: 'Dashboard', path: '/partner/dashboard', icon: Building2 },
    { name: 'Manage Services', path: '/partner/dashboard/manage', icon: Settings2 },
  ];

  // 3. Logic to determine which links to render
  let links = [];
  if (role === 'Patient') links = patientLinks;
  if (role === 'Doctor') links = doctorLinks;
  if (role === 'Partner') links = partnerLinks;
  if (role === 'Volunteer') links = volunteerLinks;
  if (role === 'Helper') links = helperLinks;
  if (role === 'Researcher') links = researcherLinks;
  if (role === 'Admin') links = adminLinks;

  const roleLabel = role === 'Partner' ? 'Partner portal' : role === 'Volunteer' ? 'Care network' : role === 'Helper' ? 'Rekha Helper' : `${role || 'Care'} portal`;

  return (
    <aside className="sticky top-[78px] hidden h-[calc(100vh-78px)] w-72 shrink-0 border-r border-[#c2d6ec] bg-white/95 shadow-[8px_0_30px_rgba(7,17,46,0.05)] lg:block">
      <div className="flex h-full flex-col overflow-hidden p-5">
        <div className="shrink-0 border-b border-[#e2edf8] px-3 pb-5">
          {role === 'Patient' ? (
            <Link
              to="/patient/profile"
              className="-m-1.5 flex items-center gap-3 rounded-lg p-1.5 transition-colors hover:bg-[#f3f8ff]"
            >
              <PatientAvatar user={user} size={36} />
              <p className="text-sm font-semibold text-[#07112e]">Patient Portal</p>
            </Link>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e8f2ff] text-[#0047ab]">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#4a7ab5]">Oeja Swasthsetu</p>
                <p className="mt-0.5 text-sm font-semibold text-[#07112e]">{roleLabel}</p>
              </div>
            </div>
          )}
        </div>
        <p className="shrink-0 px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7a8da8]">Workspace</p>
        <nav
          ref={navRef}
          onScroll={handleNavScroll}
          className="no-scrollbar flex flex-1 min-h-0 flex-col gap-1.5 overflow-y-auto pb-2 pr-1"
        >
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = location.pathname === link.path;
          
          const linkEl = (
            <Link
              key={link.name}
              to={link.path}
              className={`group flex items-center px-3 py-3 transition-all duration-200 ${
                isActive 
                  ? 'bg-[#e8f2ff] text-[#0047ab] font-bold shadow-sm'
                  : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
              }`}
              style={{ borderRadius: 5 }}
            >
              <Icon className={`h-[18px] w-[18px] mr-3 ${isActive ? 'text-[#0047ab]' : 'text-[#91a1b5] group-hover:text-[#4a7ab5]'}`} />
              <span className="text-sm font-semibold tracking-wide">{link.name}</span>
              {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#14a397]" />}
            </Link>
          );

          return link.tooltip ? (
            <ServiceTooltip key={link.name} content={link.tooltip} placement="right">
              {linkEl}
            </ServiceTooltip>
          ) : linkEl;
        })}
        </nav>
        <div className="mt-auto border-t border-[#e2edf8] px-3 pt-5">
          <p className="text-xs font-medium leading-5 text-[#60748f]">Secure, connected care for every step of the journey.</p>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
