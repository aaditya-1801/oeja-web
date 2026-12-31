import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect, useRef } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { zoomLink } from '../../utils/zoomLink';
import { 
  Calendar, Clock, Save, Loader2, CheckCircle2, 
  AlertCircle, User, LayoutDashboard 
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

  const dirty = useRef(false);
  const liveRevision = useLiveRevision('appointments askdoc doctors', { periodicRefresh: false });
  useEffect(() => {
    let active = true;
    const fetchAppointments = async () => {
      try {
        const response = await api.get('/appointments/doctor-schedule');
        if (active) setAppointments(response.data || []);
      } catch {
        console.error("Failed to fetch appointments");
      } finally {
        setAptLoading(false);
      }
    };

    const fetchAvailability = async () => {
      try {
        const response = await api.get('/doctors/schedule');
        if (!active || dirty.current) return;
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
    if (!dirty.current) fetchAvailability();
    return () => { active = false; };
  }, [liveRevision]);

  const handleStatusUpdate = async (appointmentId, newStatus) => {
    setUpdatingId(appointmentId);
    try {
      const { data } = await api.put(`/appointments/${appointmentId}/status`, { status: newStatus });
      setAppointments((current) => current.map((apt) => apt._id === appointmentId
        ? { ...apt, status: data.appointment.status, videoReady: data.appointment.videoReady } : apt));
      setMessage({ type: '', text: '' });
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not update the appointment.' });
    } finally {
      setUpdatingId(null);
    }
  };

  const startZoom = async (id) => {
    setUpdatingId(id);
    try {
      const { data } = await api.get(`/appointments/${id}/zoom-host-link`);
      const url = zoomLink(data.url);
      if (!url) throw new Error('Invalid Zoom link');
      if (data.manualEnd) window.alert('Automatic ending is unavailable. Please use End Meeting for All after five minutes.');
      window.location.assign(url);
    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Could not start Zoom.' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleDay = (index) => {
    const newAvail = [...availability];
    newAvail[index].isAvailable = !newAvail[index].isAvailable;
    dirty.current = true;
    setAvailability(newAvail);
  };

  const handleTimeChange = (index, field, value) => {
    const newAvail = [...availability];
    newAvail[index][field] = value;
    dirty.current = true;
    setAvailability(newAvail);
  };

  const handleSaveAvailability = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/doctors/schedule', { availability, slotDuration });
      dirty.current = false;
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
      case 'Scheduled': return 'bg-[#e8f2ff] text-[#0047ab]';
      case 'Accepted': return 'bg-[#e9eefb] text-[#10265f]';
      case 'Completed': return 'bg-[#ddf7f4] text-[#0f8f84]';
      case 'Cancelled': return 'bg-rose-50 text-rose-700';
      default: return 'bg-slate-100 text-slate-600';
    }
  };

  return (
    <div className="flex bg-[#f3f8ff]" style={{ minHeight: 'calc(100vh - 64px)' }}>
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        <div className="relative mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-10">
          
          <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#0047ab]">Doctor Workspace</p>
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="mt-2 text-4xl font-bold leading-tight text-[#07112e]">
                Manage Schedule
              </h1>
              <p className="mt-1 text-sm text-[#49617f]">Handle patient bookings and set your working hours.</p>
            </div>

            <div className="flex w-fit border border-[#cfe0f3] bg-white/80 p-1 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur" style={{ borderRadius: 8 }}>
              <button 
                onClick={() => setActiveTab('appointments')}
                className={`flex items-center px-4 py-2 text-sm font-bold transition-all ${
                  activeTab === 'appointments' ? 'bg-[#0047ab] text-white shadow-sm' : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
                }`}
                style={{ borderRadius: 6 }}
              >
                <LayoutDashboard className="w-4 h-4 mr-2" />
                Appointments
              </button>
              <button 
                onClick={() => setActiveTab('availability')}
                className={`flex items-center px-4 py-2 text-sm font-bold transition-all ${
                  activeTab === 'availability' ? 'bg-[#0047ab] text-white shadow-sm' : 'text-[#49617f] hover:bg-[#f3f8ff] hover:text-[#07112e]'
                }`}
                style={{ borderRadius: 6 }}
              >
                <Clock className="w-4 h-4 mr-2" />
                Working Hours
              </button>
            </div>
          </div>

          {message.text && (
            <div className={`mb-6 flex items-center space-x-3 border p-4 shadow-sm ${
              message.type === 'success' ? 'bg-[#ddf7f4] text-[#0f8f84] border-[#9bdad2]' : 'bg-red-50 text-red-700 border-red-100'
            }`} style={{ borderRadius: 8 }}>
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold">{message.text}</span>
            </div>
          )}

          {/* --- TAB 1: APPOINTMENTS QUEUE --- */}
          {activeTab === 'appointments' && (
            <div className="animate-in fade-in duration-300">
              {aptLoading ? (
                <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-[#0047ab]" /></div>
              ) : appointments.length === 0 ? (
                <div className="border-2 border-dashed border-[#cfe0f3] bg-white/82 py-20 text-center shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur" style={{ borderRadius: 8 }}>
                   <Calendar className="w-12 h-12 text-[#91a1b5] mx-auto mb-4" />
                   <h3 className="text-lg font-bold text-[#07112e]">No appointments found</h3>
                   <p className="mt-1 text-sm text-[#49617f]">Your current schedule is clear.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {appointments.map((apt) => (
                    <div key={apt._id} className="flex flex-col border border-[#cfe0f3] bg-white/86 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur transition hover:-translate-y-1 hover:shadow-[0_24px_60px_rgba(0,71,171,0.13)]" style={{ borderRadius: 8 }}>
                      <div className="flex justify-between items-start mb-4">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 bg-[#e8f2ff] text-[#0047ab]" style={{ borderRadius: 8 }}><User className="w-5 h-5" /></div>
                          <div>
                            <p className="font-bold text-[#07112e] text-sm">
                              {apt.patient?.user ? `${apt.patient.user.firstName} ${apt.patient.user.lastName || ''}` : 'AskDoc guest'}
                            </p>
                            <p className="text-[10px] text-[#60748f] uppercase tracking-widest font-bold">Patient</p>
                          </div>
                        </div>
                        <span className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${getStatusColor(apt.status)}`} style={{ borderRadius: 4 }}>
                          {apt.status}
                        </span>
                      </div>
                      
                      <div className="space-y-2 py-4 border-y border-[#eef3f8] mb-4">
                        <div className="flex items-center text-xs text-[#49617f]">
                          <Calendar className="w-3.5 h-3.5 mr-2 text-[#0047ab]" />
                          {new Date(apt.date).toLocaleDateString()}
                        </div>
                        <div className="flex items-center text-xs text-[#49617f]">
                          <Clock className="w-3.5 h-3.5 mr-2 text-[#0047ab]" />
                          {apt.timeSlot}{apt.durationMinutes ? ` · ${apt.durationMinutes} min` : ''}
                        </div>
                      </div>

                      <div className="mt-auto pt-2">
                        {apt.status === 'Scheduled' && (
                          <div className="grid grid-cols-2 gap-2">
                            <button 
                              disabled={updatingId === apt._id}
                              onClick={() => handleStatusUpdate(apt._id, 'Accepted')} 
                              className="py-2 bg-[#0047ab] text-white text-xs font-bold uppercase hover:bg-[#003b8f] transition-all disabled:opacity-50"
                              style={{ borderRadius: 6 }}
                            >
                              {updatingId === apt._id ? 'Updating...' : 'Accept'}
                            </button>
                            <button 
                              disabled={updatingId === apt._id}
                              onClick={() => handleStatusUpdate(apt._id, 'Cancelled')} 
                              className="py-2 border border-[#dce8f5] text-[#49617f] text-xs font-bold uppercase hover:bg-red-50 hover:text-red-600 transition-all disabled:opacity-50"
                              style={{ borderRadius: 6 }}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {apt.status === 'Accepted' && apt.mode === 'Online' && (
                          <button type="button" disabled={updatingId !== null}
                            onClick={() => apt.videoReady ? startZoom(apt._id) : handleStatusUpdate(apt._id, 'Accepted')}
                            className="mb-2 w-full rounded-md bg-[#0047ab] py-2 text-sm font-semibold text-white disabled:opacity-50">
                            {apt.videoReady ? 'Start Zoom' : 'Prepare Zoom link'}
                          </button>
                        )}
                        {apt.status === 'Accepted' && (
                          <button 
                            disabled={updatingId === apt._id}
                            onClick={() => handleStatusUpdate(apt._id, 'Completed')} 
                            className="w-full py-2 bg-[#14a397] text-white text-xs font-bold uppercase hover:bg-[#0f8f84] transition-all disabled:opacity-50"
                            style={{ borderRadius: 6 }}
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
                <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-[#0047ab]" /></div>
              ) : (
                <form onSubmit={handleSaveAvailability} className="space-y-6">
                  {/* Slot Duration */}
                  <div className="border border-[#cfe0f3] bg-white/86 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur" style={{ borderRadius: 8 }}>
                    <h3 className="text-sm font-black text-[#07112e] mb-4 uppercase tracking-[0.18em]">Appointment Slot Length</h3>
                    <div className="flex flex-wrap gap-3">
                      {[15, 30, 45, 60].map(mins => (
                        <button key={mins} type="button" onClick={() => { dirty.current = true; setSlotDuration(mins); }} className={`px-6 py-2 border font-bold text-sm transition-all ${slotDuration === mins ? 'border-[#0047ab] bg-[#e8f2ff] text-[#0047ab]' : 'border-[#dce8f5] bg-white text-[#49617f]'}`} style={{ borderRadius: 6 }}>{mins} Mins</button>
                      ))}
                    </div>
                  </div>

                  {/* Day Rows */}
                  <div className="border border-[#cfe0f3] bg-white/86 p-6 shadow-[0_18px_48px_rgba(0,71,171,0.08)] backdrop-blur space-y-4" style={{ borderRadius: 8 }}>
                    {availability.map((day, idx) => (
                      <div key={day.day} className={`flex flex-col md:flex-row md:items-center justify-between p-4 border ${day.isAvailable ? 'bg-[#e8f2ff]/45 border-[#a9c8ef]' : 'bg-[#f4f8fd] border-[#dce8f5] opacity-70'}`} style={{ borderRadius: 8 }}>
                        <div className="flex items-center space-x-4 mb-4 md:mb-0">
                          <input type="checkbox" checked={day.isAvailable} onChange={() => handleToggleDay(idx)} className="w-5 h-5 accent-[#0047ab]" />
                          <span className="font-bold text-[#07112e] w-24">{day.day}</span>
                        </div>
                        <div className="flex items-center space-x-2">
                          <input type="time" value={day.startTime} onChange={(e) => handleTimeChange(idx, 'startTime', e.target.value)} disabled={!day.isAvailable} className="px-3 py-1.5 border border-[#dce8f5] bg-white text-sm font-medium text-[#07112e]" style={{ borderRadius: 6 }} />
                          <span className="text-[#60748f]">to</span>
                          <input type="time" value={day.endTime} onChange={(e) => handleTimeChange(idx, 'endTime', e.target.value)} disabled={!day.isAvailable} className="px-3 py-1.5 border border-[#dce8f5] bg-white text-sm font-medium text-[#07112e]" style={{ borderRadius: 6 }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button type="submit" disabled={saving} className="px-10 py-3 bg-[#10265f] text-white font-bold uppercase tracking-widest hover:bg-[#0047ab] transition-all flex items-center shadow-lg shadow-[#10265f]/15 disabled:opacity-70" style={{ borderRadius: 4 }}>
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
