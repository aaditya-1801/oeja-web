import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Home, Calendar, FileText, User, Users, CheckSquare, Award, MessageCircle, Brain, Building2, Settings2, Sparkles, ShieldCheck, BadgeCheck } from 'lucide-react';

const Sidebar = () => {
  const { role } = useSelector((state) => state.auth);
  const location = useLocation();

  // 1. Links for Patients
  const patientLinks = [
    { name: 'Dashboard', path: '/patient/dashboard', icon: Home },
    { name: 'OejaScan Second Opinion', path: '/scan', icon: Sparkles },
    { name: 'Scan Consent Settings', path: '/scan/consents', icon: Settings2 },
    { name: 'My Appointments', path: '/patient/appointments', icon: Calendar },
    { name: 'Book Appointment', path: '/patient/appointments/book', icon: CheckSquare },
    { name: 'Book Rekha Help', path: '/patient/rekha/book', icon: Building2 },
    { name: 'My Rekha Bookings', path: '/patient/rekha/bookings', icon: Calendar },
    { name: 'Chat with Bot',   path: '/patient/chat',        icon: MessageCircle },
    { name: 'AI Analysis',     path: '/patient/ai-analysis', icon: Brain },
    { name: 'Oeja Vault & ABHA', path: '/patient/vault',     icon: ShieldCheck },
    { name: 'Medical Records', path: '/patient/records',      icon: FileText },
    { name: 'Vault Access', path: '/patient/vault/access', icon: ShieldCheck },
    { name: 'ABHA', path: '/patient/abha', icon: BadgeCheck },
    
    { name: 'My Profile', path: '/patient/profile', icon: User },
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
    <aside className="sticky top-0 hidden h-[calc(100vh-78px)] w-72 shrink-0 border-r border-[#c2d6ec] bg-white/90 shadow-[8px_0_30px_rgba(7,17,46,0.05)] backdrop-blur lg:block">
      <div className="flex h-full flex-col p-5">
        <div className="border-b border-[#e2edf8] px-3 pb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e8f2ff] text-[#0047ab]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#4a7ab5]">Oeja Swasthsetu</p>
              <p className="mt-0.5 text-sm font-semibold text-[#07112e]">{roleLabel}</p>
            </div>
          </div>
        </div>
        <p className="px-3 pb-2 pt-5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#7a8da8]">Workspace</p>
        <nav className="flex flex-col gap-1.5">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = location.pathname === link.path;
          
          return (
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
