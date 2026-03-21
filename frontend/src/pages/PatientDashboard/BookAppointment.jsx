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
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
      </div>
    </div>
  );

  return (
    <div className="flex bg-slate-50 min-h-screen">
      <Sidebar />
      <div className="flex-1 p-8">
        <div className="max-w-3xl mx-auto">
          
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Book an Appointment</h1>
            <p className="text-slate-600">Select a specialist and choose your preferred time slot.</p>
          </div>

          {message.text && (
            <div className={`mb-6 p-4 rounded-xl flex items-center space-x-3 animate-in fade-in slide-in-from-top-4 duration-300 ${
              message.type === 'success' 
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                : 'bg-red-50 text-red-700 border border-red-100'
            }`}>
              {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              <span className="text-sm font-semibold">{message.text}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm space-y-8">
            
            {/* 1. SELECT DOCTOR */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Select Doctor</label>
              <div className="relative">
                <User className="absolute left-3 top-3.5 w-5 h-5 text-slate-400" />
                <select 
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 appearance-none text-slate-700 font-medium"
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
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

            {/* ---> NEW: DOCTOR DETAILS CARD <--- */}
            {selectedDoctor && (
              <div className="p-5 bg-indigo-50/50 border border-indigo-100 rounded-xl animate-in fade-in slide-in-from-top-4 duration-300">
                <div className="flex items-start space-x-4">
                  <div className="w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center text-indigo-600 flex-shrink-0">
                    <User className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-lg font-bold text-slate-900">
                      Dr. {selectedDoctor.user?.firstName} {selectedDoctor.user?.lastName}
                    </h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-2 gap-x-4 mt-3">
                      {selectedDoctor.designation && (
                        <div className="flex items-center text-sm text-slate-600">
                          <Award className="w-4 h-4 mr-2 text-indigo-500" />
                          <span className="font-medium">{selectedDoctor.designation}</span>
                        </div>
                      )}
                      {selectedDoctor.hospitalName && (
                        <div className="flex items-center text-sm text-slate-600">
                          <Building2 className="w-4 h-4 mr-2 text-indigo-500" />
                          <span className="font-medium">{selectedDoctor.hospitalName}</span>
                        </div>
                      )}
                      {selectedDoctor.workingLocation && (
                        <div className="flex items-center text-sm text-slate-600">
                          <MapPin className="w-4 h-4 mr-2 text-indigo-500" />
                          <span className="font-medium">{selectedDoctor.workingLocation}</span>
                        </div>
                      )}
                      {selectedDoctor.consultationFee && (
                        <div className="flex items-center text-sm text-slate-600">
                          <IndianRupee className="w-4 h-4 mr-2 text-emerald-500" />
                          <span className="font-bold text-emerald-700">₹{selectedDoctor.consultationFee} / session</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. SELECT DATE */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Select Date</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-3.5 w-5 h-5 text-slate-400" />
                <input 
                  type="date"
                  min={new Date().toISOString().split('T')[0]} // Prevents booking past dates
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 font-medium"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>
            </div>

            {/* 3. SELECT TIME */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Select Time</label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {timeSlots.map(time => (
                  <button
                    type="button"
                    key={time}
                    onClick={() => setSelectedTime(time)}
                    className={`py-3 rounded-xl border text-sm font-bold transition-all ${
                      selectedTime === time 
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm' 
                        : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:bg-slate-50'
                    }`}
                  >
                    {time}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <button 
                type="submit" 
                disabled={booking || !selectedDoctorId || !selectedDate || !selectedTime}
                className="w-full py-4 bg-slate-900 text-white rounded-xl font-bold uppercase tracking-widest hover:bg-indigo-600 transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-slate-200"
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