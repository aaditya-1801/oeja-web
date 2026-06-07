import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Home, Calendar, FileText, User, Users, CheckSquare, Award, MessageCircle, Brain } from 'lucide-react';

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

  // 3. Logic to determine which links to render
  let links = [];
  if (role === 'Patient') links = patientLinks;
  if (role === 'Doctor') links = doctorLinks;
  if (role === 'Volunteer') links = volunteerLinks;

  return (
    <div className="w-64 min-h-screen bg-white border-r shadow-sm border-slate-200 sticky top-0">
      <nav className="flex flex-col p-4 space-y-2">
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = location.pathname === link.path;
          
          return (
            <Link
              key={link.name}
              to={link.path}
              className={`flex items-center px-4 py-3 rounded-xl transition-all duration-200 ${
                isActive 
                  ? 'bg-indigo-50 text-indigo-600 font-bold shadow-sm' 
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-5 h-5 mr-3 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span className="text-sm tracking-wide">{link.name}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default Sidebar;