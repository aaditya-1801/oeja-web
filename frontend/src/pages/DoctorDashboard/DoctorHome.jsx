import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Calendar, Clock, Users, Loader2, ArrowRight } from 'lucide-react';

const DoctorHome = () => {
  const { user } = useSelector((state) => state.auth);
  
  // State for our dynamic numbers
  const [stats, setStats] = useState({
    today: 0,
    pending: 0,
    patients: 0
  });
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        // Fetch both appointments and unique patients simultaneously
        const [appointmentsRes, patientsRes, profileRes] = await Promise.all([
          api.get('/appointments/doctor-schedule'),
          api.get('/doctors/my-patients'),
          api.get('/doctors/profile')
        ]);

        const appointments = appointmentsRes.data || [];
        const patients = patientsRes.data || [];

        // 1. Calculate "Appointments Today" (Ignoring cancelled ones)
        const todayString = new Date().toDateString();
        const todayAppointments = appointments.filter(apt => 
          new Date(apt.date).toDateString() === todayString && 
          apt.status !== 'Cancelled'
        );

        // 2. Calculate "Pending Requests" (Needs to be Accepted/Rejected)
        const pendingRequests = appointments.filter(apt => apt.status === 'Scheduled');

        // 3. Update state with the final tallies
        setStats({
          today: todayAppointments.length,
          pending: pendingRequests.length,
          patients: patients.length
        });
        setIsOnline(Boolean(profileRes?.data?.isOnline));

      } catch (error) {
        console.error("Failed to fetch dashboard stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  const handleToggleOnlineStatus = async () => {
    setStatusMessage('');
    setStatusLoading(true);

    try {
      const nextStatus = !isOnline;
      const response = await api.put('/doctors/online-status', { isOnline: nextStatus });
      setIsOnline(Boolean(response?.data?.isOnline));
      setStatusMessage(response?.data?.message || `You are now ${nextStatus ? 'online' : 'offline'}.`);
    } catch (error) {
      console.error('Failed to toggle online status:', error);
      setStatusMessage(error?.response?.data?.message || 'Unable to update status right now.');
    } finally {
      setStatusLoading(false);
    }
  };

  return (
    // ---> THE FIX: Added pt-20 (Padding Top) to push everything below the fixed Navbar <---
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          {/* Header Section */}
          <div className="animate-in fade-in slide-in-from-top-4 duration-500">
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
              Doctor Portal
            </h1>
            <p className="mt-2 text-lg text-slate-600">
              Welcome back, Dr. {user?.firstName || 'Doctor'}! Here is your daily overview.
            </p>
            <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase ${isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}`}>
                {isOnline ? 'Online for AskDoc' : 'Offline for AskDoc'}
              </div>
              <button
                type="button"
                onClick={handleToggleOnlineStatus}
                disabled={statusLoading}
                className={`inline-flex items-center justify-center px-4 py-2 rounded-xl text-sm font-bold transition-colors disabled:opacity-70 disabled:cursor-not-allowed ${isOnline ? 'bg-slate-800 text-white hover:bg-slate-900' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}
              >
                {statusLoading ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Updating...
                  </span>
                ) : isOnline ? (
                  'Go Offline'
                ) : (
                  'Go Online'
                )}
              </button>
            </div>
            {statusMessage ? (
              <p className="mt-2 text-sm text-slate-600">{statusMessage}</p>
            ) : null}
          </div>

          {/* Dynamic Content */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 mt-8 sm:grid-cols-2 lg:grid-cols-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
              
              {/* Card 1: Appointments Today */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-indigo-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Appointments Today</h3>
                    <p className="text-5xl font-black text-indigo-600">{stats.today}</p>
                  </div>
                  <div className="p-3 text-indigo-600 bg-indigo-50 rounded-xl">
                    <Calendar className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/doctor/schedule" className="flex items-center text-sm font-bold text-indigo-600 hover:text-indigo-700">
                    View Schedule <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>
              
              {/* Card 2: Pending Requests */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-amber-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Pending Requests</h3>
                    <p className="text-5xl font-black text-amber-500">{stats.pending}</p>
                  </div>
                  <div className="p-3 text-amber-500 bg-amber-50 rounded-xl">
                    <Clock className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/doctor/schedule" className="flex items-center text-sm font-bold text-amber-600 hover:text-amber-700">
                    Review Requests <ArrowRight className="w-4 h-4 ml-1" />
                  </Link>
                </div>
              </div>
              
              {/* Card 3: Total Patients */}
              <div className="relative overflow-hidden transition-all bg-white border shadow-sm border-slate-200 rounded-2xl p-6 hover:shadow-md group">
                <div className="absolute w-24 h-24 transition-transform bg-emerald-50 rounded-full -right-6 -top-6 group-hover:scale-110"></div>
                <div className="relative z-10 flex items-start justify-between">
                  <div>
                    <h3 className="mb-1 text-sm font-bold tracking-widest uppercase text-slate-500">Total Patients</h3>
                    <p className="text-5xl font-black text-emerald-500">{stats.patients}</p>
                  </div>
                  <div className="p-3 text-emerald-500 bg-emerald-50 rounded-xl">
                    <Users className="w-6 h-6" />
                  </div>
                </div>
                <div className="relative z-10 mt-6">
                  <Link to="/doctor/patients" className="flex items-center text-sm font-bold text-emerald-600 hover:text-emerald-700">
                    View Patient List <ArrowRight className="w-4 h-4 ml-1" />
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

export default DoctorHome;