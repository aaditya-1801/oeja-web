import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, MapPin, RefreshCw } from 'lucide-react';
import { createRekhaBooking, getBookablePatients, getPatientFamilyAccess, getPublicRekhaPricing, getRekhaHospitals, getRekhaSlots, grantPatientFamilyAccess, revokePatientFamilyAccess } from '../../services/rekha.service';
import Sidebar from '../../components/common/Sidebar';

const today = new Date().toLocaleDateString('en-CA');
const dateInTimeZone = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function RekhaBookingPage() {
  const navigate = useNavigate();
  const [hospitals, setHospitals] = useState([]);
  const [pricing, setPricing] = useState(null);
  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [hospitalId, setHospitalId] = useState('');
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [duration, setDuration] = useState('');
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const bookingAttempt = useRef({ fingerprint: '', key: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [familyEmail, setFamilyEmail] = useState('');
  const [canBook, setCanBook] = useState(true);
  const [canTrack, setCanTrack] = useState(true);
  const [familyAccess, setFamilyAccess] = useState([]);
  const hospital = useMemo(() => hospitals.find((item) => item._id === hospitalId), [hospitals, hospitalId]);
  const hospitalToday = hospital ? dateInTimeZone(hospital.timeZone) : today;
  const filteredHospitals = useMemo(() => hospitals.filter((item) => `${item.name} ${item.address?.city} ${item.address?.state}`.toLowerCase().includes(hospitalSearch.toLowerCase())), [hospitals, hospitalSearch]);
  const departments = hospital?.departments?.filter((item) => item.enabled) || [];
  const durations = hospital?.bookingConfig?.visitDurations || [];

  useEffect(() => {
    Promise.all([getRekhaHospitals(), getBookablePatients(), getPatientFamilyAccess(), getPublicRekhaPricing()]).then(([hospitalResult, patientResult, accessResult, pricingResult]) => {
      setHospitals(hospitalResult.data.hospitals || []);
      setPatients(patientResult.data.patients || []);
      setPatientId(patientResult.data.patients?.[0]?._id || '');
      setFamilyAccess(accessResult.data.access || []);
      setPricing(pricingResult.data.pricing || null);
    }).catch(() => setError('Could not load your patient profile and available hospitals. Please try again.'));
  }, []);

  useEffect(() => {
    if (!hospitalId || !department || !duration || !date) { setSlots([]); return; }
    let active = true;
    setSelectedSlot(null);
    getRekhaSlots({ hospitalId, department, duration, date }).then(({ data }) => { if (active) setSlots(data.slots || []); })
      .catch((requestError) => { if (active) { setSlots([]); setError(requestError.response?.data?.message || 'Could not load available times.'); } });
    return () => { active = false; };
  }, [hospitalId, department, duration, date]);

  const selectHospital = (value) => {
    setHospitalId(value); setDepartment(''); setDuration(''); setSlots([]); setSelectedSlot(null); setError(''); setSuccess('');
    const selectedHospital = hospitals.find((item) => item._id === value);
    if (selectedHospital) setDate((current) => current < dateInTimeZone(selectedHospital.timeZone) ? dateInTimeZone(selectedHospital.timeZone) : current);
  };

  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('');
    try {
      const payload = { patientId, hospitalId, department, duration, date, slotStart: selectedSlot.start, offsetMinutes: selectedSlot.offsetMinutes, notes };
      const fingerprint = JSON.stringify(payload);
      if (bookingAttempt.current.fingerprint !== fingerprint) {
        bookingAttempt.current = { fingerprint, key: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}` };
      }
      let { data } = await createRekhaBooking(payload, bookingAttempt.current.key);
      for (let attempt = 0; attempt < 5 && !data.booking?.expiresAt; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 500));
        ({ data } = await createRekhaBooking(payload, bookingAttempt.current.key));
      }
      if (data.booking?.expiresAt) navigate(`/patient/rekha/bookings/${data.booking._id}`);
      else setSuccess('Your booking hold is still being finalized. Retry this same selection shortly; a new booking will not be created.');
    } catch (requestError) {
      if (requestError.response?.status === 409) bookingAttempt.current = { fingerprint: '', key: '' };
      setError(requestError.response?.data?.message || 'Booking could not be created. Refresh the available times and try again.');
    }
    finally { setBusy(false); }
  };

  const grantAccess = async (event) => {
    event.preventDefault(); setError(''); setSuccess('');
    try {
      await grantPatientFamilyAccess({ email: familyEmail, canBook, canTrack });
      setFamilyEmail('');
      const { data } = await getBookablePatients(); setPatients(data.patients || []);
      const accessResult = await getPatientFamilyAccess(); setFamilyAccess(accessResult.data.access || []);
      setSuccess('If this email belongs to another active Patient account, eligible access has been updated.');
    } catch (requestError) { setError(requestError.response?.data?.message || 'Could not update family permissions.'); }
  };

  const revokeAccess = async (id) => {
    try { await revokePatientFamilyAccess(id); const { data } = await getPatientFamilyAccess(); setFamilyAccess(data.access || []); }
    catch { setError('Could not revoke family access.'); }
  };

  return <div className="flex min-h-screen bg-slate-50"><Sidebar /><main className="mx-auto w-full max-w-5xl p-6 md:p-10">
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p><h1 className="mt-1 text-3xl font-bold text-slate-900">Book hospital assistance</h1><p className="mt-2 text-slate-600">Choose a hospital and available time for your patient visit.</p></div><Link className="rounded-xl border bg-white px-4 py-2 font-semibold text-blue-800" to="/patient/rekha/bookings">My Rekha bookings</Link></div>
    {(error || success) && <div role="status" className={`mb-5 rounded-xl p-4 ${error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{error || success}</div>}
    <form onSubmit={submit} className="space-y-6 rounded-2xl border bg-white p-5 shadow-sm md:p-8">
      <section><label className="mb-2 block text-sm font-semibold" htmlFor="patient">Patient</label><select id="patient" required value={patientId} onChange={(event) => setPatientId(event.target.value)} className="w-full rounded-xl border p-3"><option value="">Choose an authorized patient</option>{patients.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select><p className="mt-1 text-xs text-slate-500">Only your own profile and patient profiles that granted you booking access appear here.</p></section>
      <section><label className="mb-2 block text-sm font-semibold" htmlFor="hospital-search">Search hospitals</label><input id="hospital-search" value={hospitalSearch} onChange={(event) => setHospitalSearch(event.target.value)} placeholder="Hospital, city or state" className="mb-2 w-full rounded-xl border p-3"/><label className="mb-2 block text-sm font-semibold" htmlFor="hospital">Hospital</label><select id="hospital" required value={hospitalId} onChange={(event) => selectHospital(event.target.value)} className="w-full rounded-xl border p-3"><option value="">Choose a hospital</option>{filteredHospitals.map((item) => <option key={item._id} value={item._id}>{item.name} · {item.address?.city}</option>)}</select>{hospital && <p className="mt-2 flex items-center gap-2 text-sm text-slate-600"><MapPin size={16} />{hospital.address?.line1}, {hospital.address?.city} · Gates: {hospital.gates?.join(', ') || 'Contact hospital'}</p>}</section>
      {hospital && <div className="grid gap-5 md:grid-cols-3">
        <section><label className="mb-2 block text-sm font-semibold" htmlFor="department">Department</label><select id="department" required value={department} onChange={(event) => setDepartment(event.target.value)} className="w-full rounded-xl border p-3"><option value="">Choose</option>{departments.map((item) => <option key={item.name}>{item.name}</option>)}</select></section>
        <section><label className="mb-2 block text-sm font-semibold" htmlFor="duration">Visit duration</label><select id="duration" required value={duration} onChange={(event) => setDuration(event.target.value)} className="w-full rounded-xl border p-3"><option value="">Choose</option>{durations.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select></section>
        <section><label className="mb-2 block text-sm font-semibold" htmlFor="date">Visit date</label><input id="date" required type="date" min={hospitalToday} value={date} onChange={(event) => setDate(event.target.value)} className="w-full rounded-xl border p-3" /></section>
      </div>}
      {hospital && department && duration && <section><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarDays size={17} />Available start times</p>{slots.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{slots.map((slot) => <button key={slot.slotId} type="button" onClick={() => setSelectedSlot(slot)} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${selectedSlot?.slotId === slot.slotId ? 'border-blue-700 bg-blue-700 text-white' : 'bg-white text-slate-800 hover:border-blue-500'}`}>{slot.start}–{slot.end}<span className="mt-1 block text-xs font-normal">{slot.offsetLabel} · {slot.remainingCapacity} available</span></button>)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No available times. <button type="button" onClick={() => getRekhaSlots({ hospitalId, department, duration, date }).then(({ data }) => setSlots(data.slots || [])).catch(() => setError('Could not refresh available times.'))} className="inline-flex items-center gap-1 font-semibold text-blue-700"><RefreshCw size={14} />Refresh</button></p>}</section>}
      <section><label className="mb-2 block text-sm font-semibold" htmlFor="notes">Visit notes (optional)</label><textarea id="notes" maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Share a short logistical note. Do not include medical records." className="w-full rounded-xl border p-3" /></section>
      {hospital && department && duration && <section aria-label="Booking price review" className="rounded-xl bg-blue-50 p-4"><h2 className="font-bold text-slate-900">Review your booking</h2><p className="mt-1 text-sm text-slate-700">{hospital.name} · {department} · {duration.replace('_', ' ')}{selectedSlot ? ` · ${date} at ${selectedSlot.start} ${selectedSlot.offsetLabel}` : ''}</p>{pricing ? <p className="mt-2 font-semibold text-slate-900">Price: ₹{((pricing.components?.[duration === 'half_day' ? 'REKHA_HALF' : 'REKHA_FULL']?.amountPaise || 0) / 100).toFixed(2)} <span className="text-xs font-normal text-slate-600">from server pricing · snapshot fixed when held</span></p> : <p role="status" className="mt-2 text-sm text-amber-800">Server pricing is unavailable. Refresh before creating a booking.</p>}</section>}
      <button disabled={busy || !patientId || !hospital || !selectedSlot || !pricing} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Holding your time…' : 'Create booking hold'}</button>
    </form>
    <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm md:p-7"><h2 className="text-xl font-bold">Share booking access with family</h2><p className="mt-1 text-sm text-slate-600">Grant a registered Patient account permission for booking, tracking, or both.</p><form onSubmit={grantAccess} className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto]"><input type="email" required value={familyEmail} onChange={(event) => setFamilyEmail(event.target.value)} placeholder="Family member account email" className="rounded-lg border p-3"/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canBook} onChange={(event) => setCanBook(event.target.checked)}/>Booking</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canTrack} onChange={(event) => setCanTrack(event.target.checked)}/>Tracking</label><button className="rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white">Grant</button></form>{familyAccess.length > 0 && <ul className="mt-4 divide-y">{familyAccess.map((grant) => <li key={grant._id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span>{grant.familyUser?.firstName} {grant.familyUser?.lastName} · {grant.canBook ? 'booking ' : ''}{grant.canTrack ? 'tracking' : ''}</span><button type="button" onClick={() => revokeAccess(grant._id)} className="text-sm font-semibold text-red-700">Revoke</button></li>)}</ul>}</section>
  </main></div>;
}
