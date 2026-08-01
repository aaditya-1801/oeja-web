import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Home, Calendar, FileText, User, Users, CheckSquare, Award, MessageCircle, Brain, Building2, Settings2 } from 'lucide-react';

const Sidebar = () => {
  const { role } = useSelector((state) => state.auth);
  const location = useLocation();

  // 1. Links for Patients
  const patientLinks = [
    { name: 'Dashboard', path: '/patient/dashboard', icon: Home },
    { name: 'My Appointments', path: '/patient/appointments', icon: Calendar },
    { name: 'Book Appointment', path: '/patient/appointments/book', icon: CheckSquare },
    { name: 'Chat with Bot',   path: '/patient/chat',        icon: MessageCircle },
    { name: 'AI Analysis',     path: '/patient/ai-analysis', icon: Brain },
    { name: 'Medical Records', path: '/patient/records',      icon: FileText },
    { name: 'My Profile', path: '/patient/profile', icon: User },
  ];

  // 2. Links for Doctors
  const doctorLinks = [
    { name: 'Dashboard', path: '/doctor/dashboard', icon: Home },
    { name: 'Manage Schedule', path: '/doctor/schedule', icon: Calendar },
    { name: 'My Patients', path: '/doctor/patients', icon: Users },
    { name: 'Professional Profile', path: '/doctor/profile', icon: Award }, // Using Award icon for professional profile
  ];

  const volunteerLinks = [
    { name: 'Volunteer Dashboard', path: '/volunteer/dashboard', icon: Home },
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

  return (
    <div className="sticky top-0 min-h-[calc(100vh-64px)] w-64 border-r border-[#cfe0f3] bg-white/90 shadow-[8px_0_30px_rgba(0,71,171,0.05)] backdrop-blur">
      <nav className="flex flex-col p-4 space-y-2">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = location.pathname === link.path;
          
          return (
            <Link
              key={link.name}
              to={link.path}
              className={`flex items-center px-4 py-3 transition-all duration-200 ${
                isActive 
                  ? 'bg-[#e8f2ff] text-[#0047ab] font-bold shadow-sm'
                  : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
              }`}
              style={{ borderRadius: 6 }}
            >
              <Icon className={`w-5 h-5 mr-3 ${isActive ? 'text-[#0047ab]' : 'text-[#91a1b5]'}`} />
              <span className="text-sm font-semibold tracking-wide">{link.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default Sidebar;
