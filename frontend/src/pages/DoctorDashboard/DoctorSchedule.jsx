import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { 
  Calendar, Clock, Save, Loader2, CheckCircle2, 
  AlertCircle, Sun, Moon, User, XCircle, LayoutDashboard 
} from 'lucide-react';

const DoctorSchedule = () => {
  const [activeTab, setActiveTab] = useState('appointments');
  const [availability, setAvailability] = useState([]);
  const [slotDuration, setSlotDuration] = useState(30);
  const [availLoading, setAvailLoading] = useState(true); 
  const [saving, setSaving] = useState(false);
  const [appointments, setAppointments] = useState([]);
  const [aptLoading, setAptLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null); 
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const fetchAppointments = async () => {
      try {
        const response = await api.get('/appointments/doctor-schedule');
        setAppointments(response.data || []);
      } catch {
        console.error("Failed to fetch appointments");
      } finally {
        setAptLoading(false);
      }
    };

    const fetchAvailability = async () => {
      try {
        const response = await api.get('/doctors/schedule');
        if (response.data.availability?.length > 0) {
          setAvailability(response.data.availability);
        }
        setSlotDuration(response.data.slotDuration || 30);
      } catch {
        console.error("Failed to fetch availability");
      } finally {
        setAvailLoading(false);
      }
    };

    fetchAppointments();
    fetchAvailability();
  }, []);

  const handleStatusUpdate = async (appointmentId, newStatus) => {
    setUpdatingId(appointmentId);
    try {
      await api.put(`/appointments/${appointmentId}/status`, { status: newStatus });
      setAppointments(appointments.map(apt => 
        apt._id === appointmentId ? { ...apt, status: newStatus } : apt
      ));
    } catch {
      alert("Error: Failed to update status");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleDay = (index) => {
    const newAvail = [...availability];
    newAvail[index].isAvailable = !newAvail[index].isAvailable;
    setAvailability(newAvail);
  };

  const handleTimeChange = (index, field, value) => {
    const newAvail = [...availability];
    newAvail[index][field] = value;
    setAvailability(newAvail);
  };

  const handleSaveAvailability = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/doctors/schedule', { availability, slotDuration });
      setMessage({ type: 'success', text: 'Weekly availability updated!' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch {
      setMessage({ type: 'error', text: 'Failed to save availability.' });
    } finally {
      setSaving(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Scheduled': return 'text-blue-700 bg-blue-100';
      case 'Accepted': return 'text-indigo-700 bg-indigo-100';
      case 'Completed': return 'text-green-700 bg-green-100';
      case 'Cancelled': return 'text-red-700 bg-red-100';
      default: return 'text-slate-700 bg-slate-100';
    }
  };

  return (
    // ---> THE FIX: Added pt-20 (Padding Top) here <---
    <div className="flex bg-slate-50 pt-20" style={{ minHeight: '100vh' }}>
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-6xl mx-auto">
          
          <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Manage Schedule</h1>
              <p className="text-slate-600 text-sm">Handle patient bookings and set your working hours.</p>
            </div>

            <div className="flex bg-slate-200/50 p-1 rounded-xl w-fit border border-slate-200">
              <button 
                onClick={() => setActiveTab('appointments')}
                className={`flex items-center px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'appointments' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 mr-2" />
                Appointments
              </button>
              <button 
                onClick={() => setActiveTab('availability')}
                className={`flex items-center px-4 py-2 rounded-lg text-sm font-bold transition-all ${
                  activeTab === 'availability' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Clock className="w-4 h-4 mr-2" />
                Working Hours
              </button>
            </div>
          </div>

          {message.text && (
            <div className={`mb-6 p-4 rounded-xl flex items-center space-x-3 ${
              message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'
            }`}>
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold">{message.text}</span>
            </div>
          )}

          {/* --- TAB 1: APPOINTMENTS QUEUE --- */}
          {activeTab === 'appointments' && (
            <div className="animate-in fade-in duration-300">
              {aptLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
              ) : appointments.length === 0 ? (
                <div className="bg-white border-2 border-dashed border-slate-200 rounded-2xl py-20 text-center">
                   <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                   <h3 className="text-lg font-semibold text-slate-900">No appointments found</h3>
                   <p className="text-slate-500">Your current schedule is clear.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {appointments.map((apt) => (
                    <div key={apt._id} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col">
                      <div className="flex justify-between items-start mb-4">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 bg-slate-100 rounded-lg text-slate-600"><User className="w-5 h-5" /></div>
                          <div>
                            <p className="font-bold text-slate-900 text-sm">
                              {apt.patient?.user?.firstName} {apt.patient?.user?.lastName}
                            </p>
                            <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Patient</p>
                          </div>
                        </div>
                        <span className={`px-2 py-1 text-[10px] font-bold rounded-md uppercase tracking-wider ${getStatusColor(apt.status)}`}>
                          {apt.status}
                        </span>
                      </div>
                      
                      <div className="space-y-2 py-4 border-y border-slate-50 mb-4">
                        <div className="flex items-center text-xs text-slate-600">
                          <Calendar className="w-3.5 h-3.5 mr-2 text-slate-400" />
                          {new Date(apt.date).toLocaleDateString()}
                        </div>
                        <div className="flex items-center text-xs text-slate-600">
                          <Clock className="w-3.5 h-3.5 mr-2 text-slate-400" />
                          {apt.timeSlot}
                        </div>
                      </div>

                      <div className="mt-auto pt-2">
                        {apt.status === 'Scheduled' && (
                          <div className="grid grid-cols-2 gap-2">
                            <button 
                              disabled={updatingId === apt._id}
                              onClick={() => handleStatusUpdate(apt._id, 'Accepted')} 
                              className="py-2 bg-indigo-600 text-white rounded-lg text-xs font-bold uppercase hover:bg-indigo-700 transition-all disabled:opacity-50"
                            >
                              {updatingId === apt._id ? 'Updating...' : 'Accept'}
                            </button>
                            <button 
                              disabled={updatingId === apt._id}
                              onClick={() => handleStatusUpdate(apt._id, 'Cancelled')} 
                              className="py-2 border border-slate-200 text-slate-600 rounded-lg text-xs font-bold uppercase hover:bg-red-50 hover:text-red-600 transition-all disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {apt.status === 'Accepted' && (
                          <button 
                            disabled={updatingId === apt._id}
                            onClick={() => handleStatusUpdate(apt._id, 'Completed')} 
                            className="w-full py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold uppercase hover:bg-emerald-700 transition-all disabled:opacity-50"
                          >
                            {updatingId === apt._id ? 'Saving...' : 'Complete Appointment'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* --- TAB 2: WORKING HOURS --- */}
          {activeTab === 'availability' && (
            <div className="animate-in fade-in duration-300">
              {availLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
              ) : (
                <form onSubmit={handleSaveAvailability} className="space-y-6">
                  {/* Slot Duration */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-900 mb-4 uppercase tracking-widest">Consultation Duration</h3>
                    <div className="flex flex-wrap gap-3">
                      {[15, 30, 45, 60].map(mins => (
                        <button key={mins} type="button" onClick={() => setSlotDuration(mins)} className={`px-6 py-2 rounded-xl border-2 font-bold text-sm transition-all ${slotDuration === mins ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-100 text-slate-500'}`}>{mins} Mins</button>
                      ))}
                    </div>
                  </div>

                  {/* Day Rows */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
                    {availability.map((day, idx) => (
                      <div key={day.day} className={`flex flex-col md:flex-row md:items-center justify-between p-4 rounded-xl border ${day.isAvailable ? 'bg-indigo-50/20 border-indigo-100' : 'bg-slate-50/50 border-slate-100 opacity-60'}`}>
                        <div className="flex items-center space-x-4 mb-4 md:mb-0">
                          <input type="checkbox" checked={day.isAvailable} onChange={() => handleToggleDay(idx)} className="w-5 h-5 accent-indigo-600" />
                          <span className="font-bold text-slate-800 w-24">{day.day}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <input type="time" value={day.startTime} onChange={(e) => handleTimeChange(idx, 'startTime', e.target.value)} disabled={!day.isAvailable} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-medium" />
                          <span className="text-slate-400">to</span>
                          <input type="time" value={day.endTime} onChange={(e) => handleTimeChange(idx, 'endTime', e.target.value)} disabled={!day.isAvailable} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-medium" />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button type="submit" disabled={saving} className="px-10 py-3 bg-slate-900 text-white rounded-xl font-bold uppercase tracking-widest hover:bg-indigo-600 transition-all flex items-center disabled:opacity-70">
                      {saving ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <Save className="w-5 h-5 mr-2" />}
                      Save Schedule
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DoctorSchedule;