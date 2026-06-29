import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { 
  Calendar, Clock, User, Building2, MapPin, 
  IndianRupee, Award, Loader2, CheckCircle2, AlertCircle 
} from 'lucide-react';

const BookAppointment = () => {
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Form State
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  
  // Submission State
  const [booking, setBooking] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  // Standard time slots for the UI (can be made dynamic later based on doctor's schedule)
  const timeSlots = ['09:00 AM', '10:00 AM', '11:00 AM', '02:00 PM', '03:00 PM', '04:00 PM'];

  useEffect(() => {
    const fetchDoctors = async () => {
      try {
        const res = await api.get('/doctors');
        setDoctors(res.data);
      } catch {
        setMessage({ type: 'error', text: 'Failed to load doctors.' });
      } finally {
        setLoading(false);
      }
    };
    fetchDoctors();
  }, []);

  // Find the full doctor object based on the selected ID
  const selectedDoctor = doctors.find(doc => doc._id === selectedDoctorId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDoctorId || !selectedDate || !selectedTime) {
      setMessage({ type: 'error', text: 'Please complete all fields to book.' });
      return;
    }

    setBooking(true);
    setMessage({ type: '', text: '' });

    try {
      await api.post('/appointments', {
        doctor: selectedDoctorId,
        date: selectedDate,
        timeSlot: selectedTime,
        status: 'Scheduled'
      });
      
      setMessage({ type: 'success', text: 'Appointment booked successfully!' });
      
      // Reset form after successful booking
      setTimeout(() => {
        setSelectedDoctorId('');
        setSelectedDate('');
        setSelectedTime('');
        setMessage({ type: '', text: '' });
      }, 3000);

    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to book appointment.' });
    } finally {
      setBooking(false);
    }
  };

  if (loading) return (
    <div className="flex min-h-screen" style={{ background: '#eef3fb' }}>
      <Sidebar />
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin" style={{ color: '#0047ab' }} />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen" style={{ background: '#eef3fb' }}>
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-3xl mx-auto">
          
          <div className="mb-8">
            <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
              Book an <span className="text-3xl font-bold text-[#07112e]">Appointment</span>
            </h1>
            <p className="mt-1.5 text-[#3d5070] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
              Select a specialist and choose your preferred time slot.
            </p>
          </div>

          {message.text && (
            <div
              className="mb-6 p-4 rounded-xl flex items-center space-x-3 border"
              style={
                message.type === 'success'
                  ? { background: 'rgba(13,148,136,0.06)', borderColor: 'rgba(13,148,136,0.2)', color: '#0d9488' }
                  : { background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#e11d48' }
              }
            >
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold" style={{ fontFamily: "'DM Sans', sans-serif" }}>{message.text}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="bg-white border rounded-2xl p-8 shadow-sm space-y-8"
            style={{ borderColor: '#dce8f5' }}
          >
            
            {/* 1. SELECT DOCTOR */}
            <div>
              <label className="block text-sm font-bold text-[#07112e] mb-2" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Select Doctor
              </label>
              <div className="relative">
                <User className="absolute left-3 top-3.5 w-5 h-5" style={{ color: '#0047ab' }} />
                <select
                  className="w-full pl-10 pr-4 py-3 rounded-xl outline-none appearance-none text-[#07112e] font-medium border"
                  style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                  onBlur={(e) => (e.target.style.boxShadow = 'none')}
                >
                  <option value="">Choose a specialist...</option>
                  {doctors.map(doc => (
                    <option key={doc._id} value={doc._id}>
                      Dr. {doc.user?.firstName} {doc.user?.lastName} - {doc.specialization}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* DOCTOR DETAILS CARD */}
            {selectedDoctor && (
              <div
                className="p-5 rounded-xl border animate-in fade-in slide-in-from-top-4 duration-300"
                style={{ background: 'rgba(0,71,171,0.04)', borderColor: 'rgba(0,71,171,0.15)' }}
              >
                <div className="flex items-start space-x-4">
                  <div
                    className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ background: 'rgba(0,71,171,0.1)', color: '#0047ab' }}
                  >
                    <User className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-[#07112e]">
                      Dr. {selectedDoctor.user?.firstName} {selectedDoctor.user?.lastName}
                    </h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-4 mt-3">
                      {selectedDoctor.designation && (
                        <div className="flex items-center text-sm text-slate-600">
                          <Award className="w-4 h-4 mr-2" style={{ color: '#0047ab' }} />
                          <span className="font-medium">{selectedDoctor.designation}</span>
                        </div>
                      )}
                      {selectedDoctor.hospitalName && (
                        <div className="flex items-center text-sm text-slate-600">
                          <Building2 className="w-4 h-4 mr-2" style={{ color: '#0047ab' }} />
                          <span className="font-medium">{selectedDoctor.hospitalName}</span>
                        </div>
                      )}
                      {selectedDoctor.workingLocation && (
                        <div className="flex items-center text-sm text-slate-600">
                          <MapPin className="w-4 h-4 mr-2" style={{ color: '#0047ab' }} />
                          <span className="font-medium">{selectedDoctor.workingLocation}</span>
                        </div>
                      )}
                      {selectedDoctor.consultationFee && (
                        <div className="flex items-center text-sm text-slate-600">
                          <IndianRupee className="w-4 h-4 mr-2" style={{ color: '#0d9488' }} />
                          <span className="font-bold" style={{ color: '#0d9488' }}>₹{selectedDoctor.consultationFee} / session</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. SELECT DATE */}
            <div>
              <label className="block text-sm font-bold text-[#07112e] mb-2" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Select Date
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-3.5 w-5 h-5" style={{ color: '#0047ab' }} />
                <input
                  type="date"
                  min={new Date().toISOString().split('T')[0]} // Prevents booking past dates
                  className="w-full pl-10 pr-4 py-3 rounded-xl outline-none text-[#07112e] font-medium border"
                  style={{ background: '#f4f8fd', borderColor: '#dce8f5', fontFamily: "'DM Sans', sans-serif" }}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                  onBlur={(e) => (e.target.style.boxShadow = 'none')}
                />
              </div>
            </div>

            {/* 3. SELECT TIME */}
            <div>
              <label className="block text-sm font-bold text-[#07112e] mb-2" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Select Time
              </label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {timeSlots.map(time => {
                  const active = selectedTime === time;
                  return (
                    <button
                      type="button"
                      key={time}
                      onClick={() => setSelectedTime(time)}
                      className="py-3 rounded-xl border text-sm font-bold transition-all"
                      style={
                        active
                          ? { borderColor: '#0047ab', background: 'rgba(0,71,171,0.08)', color: '#0047ab' }
                          : { borderColor: '#dce8f5', background: '#fff', color: '#3d5070' }
                      }
                    >
                      {time}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t" style={{ borderColor: '#eef3f8' }}>
              <button
                type="submit"
                disabled={booking || !selectedDoctorId || !selectedDate || !selectedTime}
                className="w-full py-4 rounded-xl font-bold uppercase tracking-widest transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: '#1855c7', color: '#fff', fontFamily: "'DM Sans', sans-serif" }}
                onMouseEnter={(e) => !e.currentTarget.disabled && (e.currentTarget.style.background = '#003a8c')}
                onMouseLeave={(e) => (e.currentTarget.style.background = '#0047ab')}
              >
                {booking ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <CheckCircle2 className="w-5 h-5 mr-2" />}
                {booking ? 'Confirming...' : 'Confirm Appointment'}
              </button>
            </div>

          </form>
        </div>
      </div>
    </div>
  );
};

export default BookAppointment;