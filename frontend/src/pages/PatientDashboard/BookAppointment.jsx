import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';
import { 
  User, Building2, MapPin,
  IndianRupee, Award, Loader2, CheckCircle2, AlertCircle 
} from 'lucide-react';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fieldClass = 'w-full rounded-xl border border-[#cfe0f3] bg-[#f4f8fd] px-4 py-3 font-medium text-[#07112e]';

const BookAppointment = () => {
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Form State
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');
  const [selectedMode, setSelectedMode] = useState('');
  const [duration, setDuration] = useState(5);
  const [availability, setAvailability] = useState(null);
  const [availabilityError, setAvailabilityError] = useState('');
  const [refresh, setRefresh] = useState(0);
  
  // Submission State
  const [booking, setBooking] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const liveRevision = useLiveRevision('doctors', { doctorId: selectedDoctorId });
  useEffect(() => {
    let active = true;
    const fetchDoctors = async () => {
      try {
        const res = await api.get('/doctors');
        if (active) setDoctors(res.data);
      } catch {
        if (active) setMessage({ type: 'error', text: 'Failed to load doctors.' });
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchDoctors();
    return () => { active = false; };
  }, [liveRevision]);

  // Find the full doctor object based on the selected ID
  const selectedDoctor = doctors.find(doc => doc._id === selectedDoctorId);

  useEffect(() => {
    if (!selectedDoctorId) return;
    const request = new AbortController();
    api.get(`/doctors/${selectedDoctorId}/availability`, { signal: request.signal, params: { mode: selectedMode || undefined } })
      .then(({ data }) => {
        if (!request.signal.aborted) { setAvailability(data); setAvailabilityError(''); }
      })
      .catch(() => {
        if (!request.signal.aborted) setAvailabilityError('Could not load availability.');
      });
    return () => request.abort();
  }, [selectedDoctorId, selectedMode, refresh, liveRevision]);

  const resetAvailability = () => {
    setAvailability(null);
    setAvailabilityError('');
    setRefresh((value) => value + 1);
  };

  const selectDoctor = (doctorId) => {
    setSelectedDoctorId(doctorId);
    setAvailability(null);
    setAvailabilityError('');
    setSelectedDate('');
    setSelectedTime('');
    setSelectedMode('');
    setDuration(5);
  };

  const online = selectedMode === 'Online' || (availability?.modes?.length === 1 && availability.modes[0] === 'Online');
  const pricingOptions = (availability?.pricingOptions ?? []).filter(item => !online || item.durationMinutes === 5);
  const price = (selectedMode || availability?.modes?.length === 1) && pricingOptions.find((option) => option.durationMinutes === duration);
  const modes = availability?.modes ?? [];
  const mode = modes.length === 1 ? modes[0] : selectedMode;
  const day = availability?.days.find((item) => item.date === selectedDate);
  const timeSlots = day?.slots ?? [];
  const canBook = !!selectedDoctor && !booking && !!price && modes.includes(mode) &&
    timeSlots.includes(selectedTime) && !day.bookedSlots.includes(selectedTime);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canBook) return;

    setBooking(true);
    setMessage({ type: '', text: '' });

    try {
      await api.post('/appointments', {
        doctorId: selectedDoctorId,
        date: selectedDate,
        timeSlot: selectedTime,
        mode,
        durationMinutes: price.durationMinutes,
        expectedFee: price.totalFee,
      });
      
      setMessage({ type: 'success', text: 'Your request is partially submitted. Your doctor must approve it to confirm the appointment.' });
      
      selectDoctor('');

    } catch (error) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Failed to book appointment.' });
      resetAvailability();
    } finally {
      setBooking(false);
    }
  };

  if (loading) return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden flex items-center justify-center">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />
        <Loader2 className="relative w-10 h-10 animate-spin" style={{ color: '#0047ab' }} />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <div className="relative flex-1 overflow-hidden">
        {/* Same layered blue background treatment as Doctor / Partner dashboards */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(0,71,171,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(0,71,171,0.055)_1px,transparent_1px)] bg-[size:66px_66px]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_12%,rgba(20,163,151,0.16),transparent_30%),linear-gradient(110deg,#f8fbff_0%,#eef6ff_52%,#e9f8f6_100%)]" />

        <div className="relative p-8">
          <div className="max-w-3xl mx-auto">

            <div className="mb-8">
              <h1 style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-3xl font-bold text-[#07112e]">
                Book an <span className="text-3xl font-bold text-[#07112e]">Appointment</span>
              </h1>
              <p className="mt-1.5 text-[#49617f] text-sm" style={{ fontFamily: "'DM Sans', sans-serif" }}>
                Select a specialist and choose your preferred time slot.
              </p>
            </div>

            {message.text && (
              <div
                className="mb-6 p-4 rounded-xl flex items-center space-x-3 border"
                style={
                  message.type === 'success'
                    ? { background: '#ddf7f4', borderColor: 'rgba(20,163,151,0.22)', color: '#14a397' }
                    : { background: 'rgba(225,29,72,0.06)', borderColor: 'rgba(225,29,72,0.2)', color: '#e11d48' }
                }
              >
                {message.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
                <span className="text-sm font-semibold" style={{ fontFamily: "'DM Sans', sans-serif" }}>{message.text}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="bg-white/86 backdrop-blur border rounded-2xl p-8 space-y-8"
              style={{ borderColor: '#cfe0f3', boxShadow: '0 18px 48px rgba(0,71,171,0.08)' }}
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
                    style={{ background: '#f4f8fd', borderColor: '#cfe0f3', fontFamily: "'DM Sans', sans-serif" }}
                    value={selectedDoctorId}
                    onChange={(e) => selectDoctor(e.target.value)}
                    disabled={booking}
                    onFocus={(e) => (e.target.style.boxShadow = '0 0 0 2px rgba(0,71,171,0.25)')}
                    onBlur={(e) => (e.target.style.boxShadow = 'none')}
                  >
                    <option value="">Choose a specialist...</option>
                    {doctors.map(doc => (
                      <option key={doc._id} value={doc._id}>
                        Dr. {doc.user?.firstName} {doc.user?.lastName} - {doc.specialization} {doc.consultationModes?.includes('Online') && (doc.isOnline ? '(Online now)' : '(Offline now)')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* DOCTOR DETAILS CARD */}
              {selectedDoctor && (
                <div
                  className="p-5 rounded-xl border animate-in fade-in slide-in-from-top-4 duration-300"
                  style={{ background: '#e8f2ff', borderColor: '#a9c8ef' }}
                >
                  <div className="flex items-start space-x-4">
                    <div
                      className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"
                      style={{ background: 'rgba(0,71,171,0.12)', color: '#0047ab' }}
                    >
                      <User className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-lg font-bold text-[#07112e]">
                        Dr. {selectedDoctor.user?.firstName} {selectedDoctor.user?.lastName}
                        {selectedDoctor.consultationModes?.includes('Online') && <span className="block text-sm font-medium" aria-live="polite">{selectedDoctor.isOnline ? 'Online now on AskDoc' : 'Offline now. Check the schedule for future appointments.'}</span>}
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
                        {mode && price && (
                          <div className="flex items-center text-sm text-slate-600">
                            <IndianRupee className="w-4 h-4 mr-2" style={{ color: '#14a397' }} />
                            <span className="font-bold" style={{ color: '#14a397' }}>{currency.format(price.baseFee)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedDoctor && !availability && (
                <div role="status" className="text-sm text-slate-600">
                  {availabilityError ? (
                    <>{availabilityError} <button type="button" className="font-semibold underline" onClick={resetAvailability}>Try again</button></>
                  ) : 'Loading appointment availability…'}
                </div>
              )}

              {availability && (
                <fieldset disabled={booking} className="space-y-4">
                  <label className="block space-y-2 text-sm font-bold text-[#07112e]">
                    <span>Appointment type</span>
                    <select className={fieldClass} value={mode} onChange={(e) => { setAvailability(null); setDuration(5); setSelectedMode(e.target.value); }}>
                      <option value="" disabled>Choose an appointment type</option>
                      {modes.map((item) => <option key={item} value={item}>{item === 'Online' ? 'Online consultation' : 'Visit clinic'}</option>)}
                    </select>
                  </label>
                  {mode && (pricingOptions.length ? (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-bold text-[#07112e]">Consultation Duration</legend>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {pricingOptions.map((option) => (
                          <label key={option.durationMinutes} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#cfe0f3] px-3 py-2 text-sm has-[:checked]:border-[#0047ab] has-[:checked]:bg-[#e8f2ff]">
                            <input type="radio" name="duration" checked={duration === option.durationMinutes} onChange={() => setDuration(option.durationMinutes)} />
                            <span><strong>{option.durationMinutes} min</strong><br />{currency.format(option.totalFee)}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ) : <p className="text-sm text-slate-600">Consultation pricing is unavailable for this schedule.</p>)}
                  <label className="block space-y-2 text-sm font-bold text-[#07112e]">
                    <span>Select date</span>
                    <select className={fieldClass} value={selectedDate} onChange={(e) => { setSelectedDate(e.target.value); setSelectedTime(''); }}>
                      <option value="" disabled>{availability.days.length ? 'Choose a date' : 'No dates available in the next 7 days'}</option>
                      {availability.days.map((item) => <option key={item.date} value={item.date}>{item.day}, {item.date.split('-').reverse().join('/')}</option>)}
                    </select>
                  </label>
                  {day && (
                    <label className="block space-y-2 text-sm font-bold text-[#07112e]">
                      <span>Select time (IST)</span>
                      <select className={fieldClass} value={selectedTime} onChange={(e) => setSelectedTime(e.target.value)}>
                        <option value="" disabled>{timeSlots.some((item) => !day.bookedSlots.includes(item)) ? 'Choose a time' : 'All time slots are booked'}</option>
                        {timeSlots.map((item) => <option key={item} value={item} disabled={day.bookedSlots.includes(item)}>{item}{day.bookedSlots.includes(item) ? ' · Booked' : ''}</option>)}
                      </select>
                    </label>
                  )}
                  {price && (
                    <div className="rounded-xl bg-[#e8f2ff] px-4 py-3 text-sm text-[#07112e]">
                      <strong>Total consultation fee {currency.format(price.totalFee)}</strong>
                      <p className="mt-1">{currency.format(price.baseFee)} for the first 5 min
                        {price.durationMinutes > 5 && ` + ${currency.format(price.additionalFee)} for ${price.durationMinutes - 5} extra min`}
                      </p>
                    </div>
                  )}
                </fieldset>
              )}

              <div className="pt-4 border-t" style={{ borderColor: '#e9eefb' }}>
                <button
                  type="submit"
                  disabled={!canBook}
                  className="w-full py-4 rounded-xl font-bold uppercase tracking-widest transition-colors flex items-center justify-center disabled:cursor-not-allowed"
                  style={{
                    background: canBook ? '#0047ab' : '#a9c8ef',
                    color: '#fff',
                    fontFamily: "'DM Sans', sans-serif",
                  }}
                  onMouseEnter={(e) => canBook && (e.currentTarget.style.background = '#003a8c')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = canBook ? '#0047ab' : '#a9c8ef')}
                >
                  {booking ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <CheckCircle2 className="w-5 h-5 mr-2" />}
                  {booking ? 'Confirming...' : 'Confirm Appointment'}
                </button>
              </div>

            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookAppointment;