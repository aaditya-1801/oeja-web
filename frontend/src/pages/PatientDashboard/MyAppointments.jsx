import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { Calendar, Clock, User, Building2, MapPin, IndianRupee, Loader2 } from 'lucide-react';

const MyAppointments = () => {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchAppointments = async () => {
      try {
        const response = await api.get('/appointments/my-appointments');
        setAppointments(response.data || []);
      } catch {
        // --> FIX: Removed '(err)' here to satisfy ESLint <--
        console.error("Failed to fetch appointments");
        setError('Could not load your appointments. Please try again later.');
      } finally {
        setLoading(false);
      }
    };

    fetchAppointments();
  }, []);

  // Helper function for modern, sleek status badges
  const getStatusBadge = (status) => {
    switch (status) {
      case 'Scheduled':
        return <span className="px-3 py-1 text-xs font-bold text-blue-700 bg-blue-100 rounded-full uppercase tracking-wider">Scheduled</span>;
      case 'Accepted':
        return <span className="px-3 py-1 text-xs font-bold text-indigo-700 bg-indigo-100 rounded-full uppercase tracking-wider">Accepted</span>;
      case 'Completed':
        return <span className="px-3 py-1 text-xs font-bold text-emerald-700 bg-emerald-100 rounded-full uppercase tracking-wider">Completed</span>;
      case 'Cancelled':
        return <span className="px-3 py-1 text-xs font-bold text-red-700 bg-red-100 rounded-full uppercase tracking-wider">Cancelled</span>;
      default:
        return <span className="px-3 py-1 text-xs font-bold text-slate-700 bg-slate-100 rounded-full uppercase tracking-wider">{status || 'Pending'}</span>;
    }
  };

  if (loading) return (
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Loading your appointments...</p>
      </div>
    </div>
  );

  return (
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-5xl mx-auto">
          
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Appointments</h1>
            <p className="mt-1 text-slate-600">View and manage your upcoming and past consultations.</p>
          </div>

          {error ? (
            <div className="p-4 text-red-700 bg-red-50 border border-red-100 rounded-xl">{error}</div>
          ) : appointments.length === 0 ? (
            <div className="py-20 text-center bg-white border-2 border-dashed rounded-2xl border-slate-200">
              <Calendar className="w-12 h-12 mx-auto text-slate-300 mb-4" />
              <h3 className="text-lg font-bold text-slate-900">No appointments found</h3>
              <p className="mt-1 text-sm text-slate-500">You haven't booked any consultations yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {appointments.map((apt) => (
                <div key={apt._id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col">
                  
                  {/* Doctor Info Header */}
                  <div className="flex items-start space-x-4 mb-5">
                    <div className="w-12 h-12 bg-indigo-50 rounded-full flex items-center justify-center text-indigo-600 flex-shrink-0">
                      <User className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-lg leading-tight">
                        Dr. {apt.doctor?.user?.firstName || 'Unknown'} {apt.doctor?.user?.lastName || ''}
                      </h3>
                      <p className="text-xs font-medium text-slate-500 mt-1">{apt.doctor?.specialization || 'Specialist'}</p>
                    </div>
                  </div>
                  
                  {/* Appointment Details */}
                  <div className="flex-1 space-y-3 py-4 border-t border-slate-100">
                    <div className="flex items-center text-sm text-slate-600">
                      <Calendar className="w-4 h-4 mr-3 text-slate-400" />
                      <span className="font-medium">
                        {new Date(apt.date).toLocaleDateString('en-US', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                    
                    <div className="flex items-center text-sm text-slate-600">
                      <Clock className="w-4 h-4 mr-3 text-slate-400" />
                      <span className="font-medium">{apt.timeSlot}</span>
                    </div>

                    {/* Displaying Hospital Location if the doctor has it saved */}
                    {apt.doctor?.hospitalName && (
                      <div className="flex items-center text-sm text-slate-600">
                        <Building2 className="w-4 h-4 mr-3 text-slate-400" />
                        <span className="font-medium truncate" title={apt.doctor?.hospitalName}>
                          {apt.doctor?.hospitalName}
                        </span>
                      </div>
                    )}
                    
                    {apt.doctor?.workingLocation && (
                      <div className="flex items-center text-sm text-slate-600">
                        <MapPin className="w-4 h-4 mr-3 text-slate-400" />
                        <span className="font-medium">{apt.doctor?.workingLocation}</span>
                      </div>
                    )}

                    {apt.doctor?.consultationFee && (
                      <div className="flex items-center text-sm text-slate-600">
                        <IndianRupee className="w-4 h-4 mr-3 text-emerald-500" />
                        <span className="font-bold text-emerald-700">₹{apt.doctor?.consultationFee}</span>
                      </div>
                    )}
                  </div>

                  {/* Footer with Status */}
                  <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Status</span>
                    {getStatusBadge(apt.status)}
                  </div>
                  
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MyAppointments;