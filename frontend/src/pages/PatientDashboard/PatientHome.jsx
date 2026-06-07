import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Calendar, Pill, FileText, Loader2, ArrowRight, MessageCircle, Brain } from 'lucide-react';
import EmergencyTrigger from '../../components/emergency/EmergencyTrigger';

const buildSocketBaseUrl = () => {
  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
  return apiBase.replace(/\/api\/?$/, '');
};

const PatientHome = () => {
  const { user } = useSelector((state) => state.auth);
  
  const [stats, setStats] = useState({
    upcoming: 0,
    prescriptions: 0, // Placeholder until Medical Records is built
    reports: 0        // Placeholder until Medical Records is built
  });
  const [loading, setLoading] = useState(true);
  const [liveEmergencyText, setLiveEmergencyText] = useState('');

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch patient's appointments
        const res = await api.get('/appointments/my-appointments');
        const appointments = res.data || [];

        // Calculate "Upcoming Appointments" (Date is today or future, status is Scheduled or Accepted)
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Reset time to start of day for accurate comparison
        
        const upcomingAppointments = appointments.filter(apt => {
          const aptDate = new Date(apt.date);
          return aptDate >= today && ['Scheduled', 'Accepted'].includes(apt.status);
        });

        // Update state
        setStats(prev => ({
          ...prev,
          upcoming: upcomingAppointments.length
        }));

      } catch (error) {
        console.error("Failed to fetch dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  useEffect(() => {
    if (!user?._id) return undefined;

    const socket = io(buildSocketBaseUrl(), { transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      socket.emit('join', user._id);
    });

    socket.on('emergency.status', (payload) => {
      if (!payload?.status) return;

      const mapping = {
        Created: 'Searching for nearby volunteers',
        Matched: 'Searching for nearby volunteers',
        Notified: 'Volunteers notified',
        Escalated: 'Escalation in progress',
        Accepted: 'Volunteer accepted',
      };

      setLiveEmergencyText(mapping[payload.status] || 'Emergency status updated');
    });

    return () => {
      socket.disconnect();
    };
  }, [user?._id]);

  return (
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          {/* Header Section */}
          <div className="animate-in fade-in slide-in-from-top-4 duration-500">
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
              Welcome back, {user?.firstName}!
            </h1>
            <p className="mt-2 text-lg text-slate-600">
              Here is an overview of your health journey.
            </p>
            <div className="mt-5 max-w-md">
              <EmergencyTrigger fullWidth />
            </div>
            {liveEmergencyText && (
              <p className="mt-3 text-sm font-semibold text-rose-700">{liveEmergencyText}</p>
            )}
          </div>

          {/* Dynamic Content */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 mt-8 sm:grid-cols-2 lg:grid-cols-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
              
              {/* Card 1: Upcoming Appointments */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-blue-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Upcoming Appointments</h3>
                    <p className="text-5xl font-black text-blue-600">{stats.upcoming}</p>
                  </div>
                  <div className="p-3 text-blue-600 bg-blue-50 rounded-xl">
                    <Calendar className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/patient/appointments" className="flex items-center text-sm font-bold text-blue-600 hover:text-blue-700">
                    View Appointments <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>
              
              {/* Card 2: Active Prescriptions */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-indigo-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Active Prescriptions</h3>
                    <p className="text-5xl font-black text-indigo-500">{stats.prescriptions}</p>
                  </div>
                  <div className="p-3 text-indigo-500 bg-indigo-50 rounded-xl">
                    <Pill className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/patient/records" className="flex items-center text-sm font-bold text-indigo-600 hover:text-indigo-700">
                    View Prescriptions <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>

              {/* Card 3: Chat Assistant */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-cyan-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Health Chat Assistant</h3>
                    <p className="text-5xl font-black text-cyan-600">AI</p>
                  </div>
                  <div className="p-3 text-cyan-600 bg-cyan-50 rounded-xl">
                    <MessageCircle className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/patient/chat" className="flex items-center text-sm font-bold text-cyan-600 hover:text-cyan-700">
                    Open Chat Assistant <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>

              {/* Card 4: AI Medical Analysis */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-violet-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">AI Analysis</h3>
                    <p className="text-5xl font-black text-violet-600">AI</p>
                  </div>
                  <div className="p-3 text-violet-600 bg-violet-50 rounded-xl">
                    <Brain className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/patient/ai-analysis" className="flex items-center text-sm font-bold text-violet-600 hover:text-violet-700">
                    Analyse a Report <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>
              
              {/* Card 4: Pending Reports */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-emerald-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Pending Reports</h3>
                    <p className="text-5xl font-black text-emerald-500">{stats.reports}</p>
                  </div>
                  <div className="p-3 text-emerald-500 bg-emerald-50 rounded-xl">
                    <FileText className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/patient/records" className="flex items-center text-sm font-bold text-emerald-600 hover:text-emerald-700">
                    Check Medical Records <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>

            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PatientHome;