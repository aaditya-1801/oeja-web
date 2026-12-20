import { useLiveRevision } from '../../services/useLiveRevision';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  CalendarDays,
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Star,
  UserCheck,
} from 'lucide-react';
import {
  createRekhaBooking,
  discoverRekhaWorkers,
  estimateRekhaPricing,
  getBookablePatients,
  getPatientFamilyAccess,
  getPublicRekhaPricing,
  getRekhaHospitals,
  getRekhaSlots,
  grantPatientFamilyAccess,
  revokePatientFamilyAccess,
} from '../../services/rekha.service';
import Sidebar from '../../components/common/Sidebar';

const today = new Date().toLocaleDateString('en-CA');
const dateInTimeZone = (timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const rupees = (paise) => Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '—';

const SERVICE_OPTIONS = [
  { code: 'hospital_visit', title: 'Core Hospital Visit', subtitle: 'Pickup, OPD registration, queues, tests, reports & safe drop home' },
  { code: 'report_pickup', title: 'Report Collection & Drop', subtitle: 'Patient not present · Requires family signed authorisation & ID in app' },
  { code: 'park_walk', title: 'Park Walk (Approved Add-on)', subtitle: 'Assisted outdoor walk with police-verified companion' },
];
const MANUAL_ADDRESS_FIELDS = [
  { key: 'line1', label: 'Street address', maxLength: 300, placeholder: 'Building, street and locality' },
  { key: 'city', label: 'City', maxLength: 100 },
  { key: 'state', label: 'State', maxLength: 100 },
  { key: 'pinCode', label: 'PIN code', maxLength: 12 },
];

export default function RekhaBookingPage() {
  const navigate = useNavigate();
  const [hospitalResult, setHospitalResult] = useState(null);
  const [hospitalRetry, setHospitalRetry] = useState(0);
  const [pricing, setPricing] = useState(null);
  const [patients, setPatients] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [serviceType, setServiceType] = useState('hospital_visit');
  const [bookingMode, setBookingMode] = useState('scheduled');
  const [hospital, setHospital] = useState(null);
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [enterHospitalManually, setEnterHospitalManually] = useState(false);
  const [manualHospitalName, setManualHospitalName] = useState('');
  const [manualHospitalAddress, setManualHospitalAddress] = useState({ line1: '', city: '', state: '', pinCode: '' });
  const [department, setDepartment] = useState('');
  const [duration, setDuration] = useState('');
  const [expectedHours, setExpectedHours] = useState(3);
  const [slotTime, setSlotTime] = useState('09:30');
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [selectedHelperId, setSelectedHelperId] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [preferredTravelMode, setPreferredTravelMode] = useState('cab');
  const [signedAuthNote, setSignedAuthNote] = useState('');
  const [signedAuthUrl, setSignedAuthUrl] = useState('');
  const [idDocUrl, setIdDocUrl] = useState('');
  const [hourlyEstimate, setHourlyEstimate] = useState(null);
  const bookingAttempt = useRef({ fingerprint: '', key: '' });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [familyEmail, setFamilyEmail] = useState('');
  const [canBook, setCanBook] = useState(true);
  const [canTrack, setCanTrack] = useState(true);
  const [familyAccess, setFamilyAccess] = useState([]);

  const hospitalId = hospital?._id || '';
  const isManualHospital = enterHospitalManually && serviceType !== 'park_walk';
  const hasManualHospitalAddress = manualHospitalName.trim() && Object.values(manualHospitalAddress).every((value) => value.trim());
  const hospitalToday = hospital ? dateInTimeZone(hospital.timeZone) : today;
  const search = hospitalSearch.trim();
  const currentHospitalResult = hospitalResult?.search === search && hospitalResult.retry === hospitalRetry ? hospitalResult : null;
  const hospitals = currentHospitalResult?.hospitals || [];
  const hospitalOptions = hospital && !hospitals.some((item) => item._id === hospitalId) ? [hospital, ...hospitals] : hospitals;
  const departments = hospital?.departments?.filter((item) => item.enabled) || [];
  const durations = hospital?.bookingConfig?.visitDurations || [];
  const isHourlyMode = duration === 'hourly';

  const liveRevision = useLiveRevision('capacity helpers family');
  useEffect(() => {
    let active = true;
    Promise.allSettled([getBookablePatients(), getPatientFamilyAccess(), getPublicRekhaPricing()])
      .then(([patientResult, accessResult, pricingResult]) => {
        if (!active) return;
        const bookablePatients = patientResult.value?.data.patients || [];
        setPatients(bookablePatients);
        setPatientId(previous => bookablePatients.some(item => item._id === previous) ? previous : bookablePatients[0]?._id || '');
        setFamilyAccess(accessResult.value?.data.access || []);
        setPricing(pricingResult.value?.data.pricing || null);
        if (patientResult.status === 'rejected' || accessResult.status === 'rejected' || pricingResult.status === 'rejected') {
          setError('Some patient or pricing information could not load. Please reload to try again.');
        }
      });
    return () => { active = false; };
  }, [liveRevision]);

  useEffect(() => {
    if (isManualHospital) return;
    const controller = new AbortController();
    const loadHospitals = () => getRekhaHospitals(search, controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setHospitalResult({ search, retry: hospitalRetry, hospitals: data.hospitals || [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setHospitalResult({ search, retry: hospitalRetry, failed: true });
      });
    const timer = setTimeout(loadHospitals, search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, hospitalRetry, isManualHospital, liveRevision]);

  useEffect(() => {
    if (typeof discoverRekhaWorkers !== 'function') return;
    let active = true;
    discoverRekhaWorkers({ serviceType, includeOffline: 'true' })
      .then(({ data }) => { if (active) setWorkers(data.workers || []); })
      .catch(() => { if (active) setWorkers([]); });
    return () => { active = false; };
  }, [serviceType, liveRevision]);

  useEffect(() => {
    if (!isHourlyMode || typeof estimateRekhaPricing !== 'function') { setHourlyEstimate(null); return; }
    let active = true;
    estimateRekhaPricing({
      date,
      slotStart: slotTime,
      expectedHours: Number(expectedHours),
      serviceType,
    })
      .then(({ data }) => { if (active) setHourlyEstimate(data.estimate || null); })
      .catch(() => { if (active) setHourlyEstimate(null); });
    return () => { active = false; };
  }, [isHourlyMode, date, slotTime, expectedHours, serviceType, liveRevision]);

  // Clear a selection only when the request parameters change. Live updates keep valid slots.
  useEffect(() => {
    setSelectedSlot(null);
    setSlots([]);
  }, [isHourlyMode, hospitalId, department, duration, date]);

  useEffect(() => {
    if (isHourlyMode || !hospitalId || !department || !duration || !date) { setSlots([]); return; }
    let active = true;
    getRekhaSlots({ hospitalId, department, duration, date })
      .then(({ data }) => { if (active) {
        const available = data.slots || [];
        setSlots(available);
        setSelectedSlot(previous => available.find(slot => slot.slotId === previous?.slotId && slot.remainingCapacity > 0) || null);
      } })
      .catch((requestError) => { if (active) { setSlots([]); setSelectedSlot(null); setError(requestError.response?.data?.message || 'Could not load available times.'); } });
    return () => { active = false; };
  }, [isHourlyMode, hospitalId, department, duration, date, liveRevision]);

  const selectHospital = (value) => {
    const selectedHospital = hospitalOptions.find((item) => item._id === value) || null;
    setHospital(selectedHospital); setDepartment(''); setDuration(''); setSlots([]); setSelectedSlot(null); setError(''); setSuccess('');
    if (selectedHospital) setDate((current) => current < dateInTimeZone(selectedHospital.timeZone) ? dateInTimeZone(selectedHospital.timeZone) : current);
  };

  const toggleManualHospital = () => {
    selectHospital('');
    if (!isManualHospital || serviceType === 'report_pickup') setDuration('hourly');
    setEnterHospitalManually(!isManualHospital);
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setError(''); setSuccess('');
    try {
      const payload = isHourlyMode
        ? {
            patientId,
            ...(isManualHospital
              ? { manualHospital: { name: manualHospitalName, address: manualHospitalAddress } }
              : hospitalId ? { hospitalId } : {}),
            department: department || 'General OPD',
            duration: 'hourly',
            expectedHours: Number(expectedHours),
            date,
            slotStart: slotTime,
            offsetMinutes: 330,
            serviceType,
            bookingMode,
            ...(selectedHelperId ? { selectedHelperId } : {}),
            ...(pickupAddress ? { pickupAddress: { text: pickupAddress } } : {}),
            ...(dropAddress ? { dropAddress: { text: dropAddress } } : {}),
            preferredTravelMode,
            ...(serviceType === 'report_pickup' ? { reportAuthorization: { signedAuthNote, signedAuthUrl, idDocUrl } } : {}),
            notes,
          }
        : {
            patientId,
            hospitalId,
            department,
            duration,
            date,
            slotStart: selectedSlot.start,
            offsetMinutes: selectedSlot.offsetMinutes,
            ...(selectedHelperId ? { selectedHelperId } : {}),
            notes,
          };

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
    } finally { setBusy(false); }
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

  const canSubmit = isHourlyMode
    ? Boolean(patientId && slotTime && expectedHours >= 1 && (isManualHospital ? hasManualHospitalAddress : serviceType !== 'hospital_visit' || hospitalId))
    : Boolean(patientId && hospital && selectedSlot && pricing);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="mx-auto w-full max-w-5xl p-6 md:p-10">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">Book hospital assistance</h1>
            <p className="mt-2 text-slate-600">
              Your family&apos;s trusted person inside the hospital — 100% digital, ₹0 paid by worker ever, and reports saved to ABHA.
            </p>
          </div>
          <Link className="rounded-xl border bg-white px-4 py-2 font-semibold text-blue-800 shadow-sm" to="/patient/rekha/bookings">
            My Rekha bookings
          </Link>
        </div>

        {(error || success) && (
          <div role="status" className={`mb-5 rounded-xl p-4 ${error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
            {error || success}
          </div>
        )}

        <form onSubmit={submit} className="space-y-6 rounded-2xl border bg-white p-5 shadow-sm md:p-8">
          {/* 1. Patient & Service Type */}
          <section>
            <label className="mb-2 block text-sm font-semibold" htmlFor="patient">Patient</label>
            <select id="patient" required value={patientId} onChange={(event) => setPatientId(event.target.value)} className="w-full rounded-xl border p-3">
              <option value="">Choose an authorized patient</option>
              {patients.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Patient needs no smartphone — receives automatic SMS or call updates at every milestone.
            </p>
          </section>

          <section>
            <p className="mb-2 text-sm font-semibold text-slate-800">Service type</p>
            <div className="grid gap-3 md:grid-cols-3">
              {SERVICE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    setServiceType(opt.code);
                    if (opt.code !== 'hospital_visit') setDuration('hourly');
                    if (opt.code === 'park_walk') setEnterHospitalManually(false);
                  }}
                  className={`rounded-xl border p-3.5 text-left transition ${serviceType === opt.code ? 'border-blue-700 bg-blue-50 ring-1 ring-blue-700' : 'bg-white hover:border-blue-400'}`}
                >
                  <p className="font-bold text-slate-900">{opt.title}</p>
                  <p className="mt-1 text-xs text-slate-600">{opt.subtitle}</p>
                </button>
              ))}
            </div>
          </section>

          {/* 2. Hospital & Route */}
          <section className="space-y-3">
            <div hidden={isManualHospital} className="space-y-3">
              <label className="block text-sm font-semibold" htmlFor="hospital-search">Search hospitals</label>
              <input id="hospital-search" value={hospitalSearch} onChange={(event) => setHospitalSearch(event.target.value)} maxLength={100} placeholder="Hospital, city or PIN code" className="w-full rounded-xl border p-3" />
              <label className="block text-sm font-semibold" htmlFor="hospital">Hospital</label>
              <select id="hospital" required={serviceType === 'hospital_visit' && !isManualHospital} disabled={isManualHospital} value={hospitalId} onChange={(event) => selectHospital(event.target.value)} className="w-full rounded-xl border p-3">
                <option value="">Choose a hospital</option>
                {hospitalOptions.map((item) => <option key={item._id} value={item._id}>{item.name} · {item.address?.city}</option>)}
              </select>
              <div role="status" className="text-sm text-slate-600">
                {!currentHospitalResult && 'Loading hospitals…'}
                {currentHospitalResult?.failed && (
                  <>Could not load hospitals. <button type="button" onClick={() => setHospitalRetry((attempt) => attempt + 1)} className="font-semibold text-blue-700">Retry</button></>
                )}
                {currentHospitalResult && !currentHospitalResult.failed && hospitals.length === 0 && (
                  search ? 'No matching hospitals found.' : 'No hospitals are currently available for Rekha booking.'
                )}
              </div>
            </div>
            {serviceType !== 'park_walk' && (
              <button type="button" onClick={toggleManualHospital} className="text-sm font-semibold text-blue-700 underline">
                {isManualHospital ? 'Search the hospital directory' : 'Enter hospital manually'}
              </button>
            )}
            {isManualHospital && (
              <fieldset className="space-y-3 rounded-xl border p-4">
                <legend className="px-1 font-semibold">Hospital details</legend>
                <label className="block text-sm font-semibold">Hospital name
                  <input required maxLength={160} value={manualHospitalName} onChange={(event) => setManualHospitalName(event.target.value)} className="mt-1 w-full rounded-xl border p-2.5 font-normal" />
                </label>
                <div className="grid gap-3 md:grid-cols-3">
                  {MANUAL_ADDRESS_FIELDS.map(({ key, label, maxLength, placeholder }) => (
                    <label key={key} className={`block text-sm font-semibold ${key === 'line1' ? 'md:col-span-3' : ''}`}>{label}
                      <input required maxLength={maxLength} placeholder={placeholder} value={manualHospitalAddress[key]} onChange={(event) => setManualHospitalAddress({ ...manualHospitalAddress, [key]: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5 font-normal" />
                    </label>
                  ))}
                </div>
                <p className="text-sm text-slate-600">Choose a start time and book hourly assistance at this hospital.</p>
              </fieldset>
            )}
            {hospital && (
              <p className="flex items-center gap-2 text-sm text-slate-600">
                <MapPin size={16} />
                {hospital.address?.line1}, {hospital.address?.city} · Gates: {hospital.gates?.join(', ') || 'Contact hospital'}
              </p>
            )}
            <div className="grid gap-4 pt-2 md:grid-cols-3">
              <label className="block text-sm font-semibold">Pickup address
                <input value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} placeholder="Home / pickup locality" className="mt-1 w-full rounded-xl border p-2.5 font-normal" />
              </label>
              <label className="block text-sm font-semibold">Drop address
                <input value={dropAddress} onChange={(e) => setDropAddress(e.target.value)} placeholder="Home / drop point" className="mt-1 w-full rounded-xl border p-2.5 font-normal" />
              </label>
              <label className="block text-sm font-semibold">Travel mode (family pays directly)
                <select value={preferredTravelMode} onChange={(e) => setPreferredTravelMode(e.target.value)} className="mt-1 w-full rounded-xl border p-2.5 font-normal">
                  <option value="cab">Cab</option>
                  <option value="auto">Auto</option>
                  <option value="ambulance">Ambulance</option>
                  <option value="own_vehicle">Own vehicle</option>
                </select>
              </label>
            </div>
          </section>

          {/* 3. Department, Duration (Hourly Blueprint OR Hospital Package), Date & Booking Mode */}
          {(hospital || isManualHospital || serviceType !== 'hospital_visit') && (
            <div className="grid gap-5 md:grid-cols-3">
              {hospital && (
                <section>
                  <label className="mb-2 block text-sm font-semibold" htmlFor="department">Department</label>
                  <select id="department" required={!isHourlyMode} value={department} onChange={(event) => setDepartment(event.target.value)} className="w-full rounded-xl border p-3">
                    <option value="">Choose</option>
                    {departments.map((item) => <option key={item.name}>{item.name}</option>)}
                  </select>
                </section>
              )}
              <section>
                <label className="mb-2 block text-sm font-semibold" htmlFor="duration">Visit duration</label>
                <select id="duration" required value={duration} onChange={(event) => setDuration(event.target.value)} className="w-full rounded-xl border p-3">
                  {!isManualHospital && <option value="">Choose</option>}
                  <option value="hourly">Flexible hourly (₹100/hr ≤3h · ₹80/hr &gt;3h)</option>
                  {durations.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </section>
              <section>
                <label className="mb-2 block text-sm font-semibold" htmlFor="date">Visit date</label>
                <input id="date" required type="date" min={hospitalToday} value={date} onChange={(event) => setDate(event.target.value)} className="w-full rounded-xl border p-3" />
              </section>
            </div>
          )}

          {isHourlyMode && (
            <section className="grid gap-4 rounded-xl border border-blue-100 bg-blue-50/50 p-4 md:grid-cols-3">
              <label className="block text-sm font-semibold">Start time
                <input type="time" value={slotTime} onChange={(e) => setSlotTime(e.target.value)} required className="mt-1 w-full rounded-xl border bg-white p-2.5 font-normal" />
              </label>
              <label className="block text-sm font-semibold">Expected hours (1–18 hrs)
                <input type="number" min={1} max={18} value={expectedHours} onChange={(e) => setExpectedHours(Number(e.target.value))} required className="mt-1 w-full rounded-xl border bg-white p-2.5 font-normal" />
                {expectedHours > 8 && <span className="mt-1 block text-xs font-normal text-amber-800">Bookings over 8h include an automatic shift handover with 5-min bedside overlap.</span>}
              </label>
              <label className="block text-sm font-semibold">Booking mode
                <select value={bookingMode} onChange={(e) => setBookingMode(e.target.value)} className="mt-1 w-full rounded-xl border bg-white p-2.5 font-normal">
                  <option value="scheduled">Scheduled (Full refund before lock)</option>
                  <option value="instant">Instant (Immediate lock · No cancel)</option>
                </select>
              </label>
            </section>
          )}

          {serviceType === 'report_pickup' && (
            <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-900">Report Pickup Authorisation (Mandatory)</p>
              <p className="text-xs text-amber-800">Because the patient is not present, family must provide signed authorisation and ID proof in the app.</p>
              <div className="grid gap-3 md:grid-cols-3">
                <input value={signedAuthNote} onChange={(e) => setSignedAuthNote(e.target.value)} required placeholder="Authorisation note / patient name & lab ref" className="rounded-lg border bg-white p-2.5 text-sm" />
                <input value={signedAuthUrl} onChange={(e) => setSignedAuthUrl(e.target.value)} placeholder="Signed authorisation document URL" className="rounded-lg border bg-white p-2.5 text-sm" />
                <input value={idDocUrl} onChange={(e) => setIdDocUrl(e.target.value)} placeholder="Family ID document URL" className="rounded-lg border bg-white p-2.5 text-sm" />
              </div>
            </section>
          )}

          {!isHourlyMode && hospital && department && duration && (
            <section>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarDays size={17} />Available start times</p>
              {slots.length ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {slots.map((slot) => (
                    <button key={slot.slotId} type="button" onClick={() => setSelectedSlot(slot)} className={`rounded-xl border px-3 py-3 text-sm font-semibold ${selectedSlot?.slotId === slot.slotId ? 'border-blue-700 bg-blue-700 text-white' : 'bg-white text-slate-800 hover:border-blue-500'}`}>
                      {slot.start}–{slot.end}
                      <span className="mt-1 block text-xs font-normal">{slot.offsetLabel} · {slot.remainingCapacity} available</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  No available times. <button type="button" onClick={() => getRekhaSlots({ hospitalId, department, duration, date }).then(({ data }) => setSlots(data.slots || [])).catch(() => setError('Could not refresh available times.'))} className="inline-flex items-center gap-1 font-semibold text-blue-700"><RefreshCw size={14} />Refresh</button>
                </p>
              )}
            </section>
          )}

          {/* 4. Choose Your Verified Rekha Worker (Blueprint Slide 2 & 9) */}
          {workers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <UserCheck size={17} className="text-teal-700" />Choose your verified Rekha Worker (optional)
                </p>
                {selectedHelperId && (
                  <button type="button" onClick={() => setSelectedHelperId('')} className="text-xs font-semibold text-blue-700">Clear selection</button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {workers.map((worker) => (
                  <button
                    key={worker.id}
                    type="button"
                    onClick={() => setSelectedHelperId(worker.id)}
                    className={`rounded-xl border p-4 text-left transition ${selectedHelperId === worker.id ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600' : 'bg-white hover:border-slate-400'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{worker.name}</p>
                        <p className="text-xs text-slate-600">
                          {worker.gender || 'Companion'} · {worker.locality || 'Local area'}{worker.city ? `, ${worker.city}` : ''}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
                        <Star size={12} className="fill-amber-500 text-amber-500" /> {worker.ratingAvg ? worker.ratingAvg.toFixed(1) : 'New'} ({worker.completedTripsCount} trips)
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {worker.policeVerified && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800"><ShieldCheck size={12} />Police verified</span>}
                      {worker.isOejaHero && <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-800"><Award size={12} />Oeja Hero</span>}
                      {(worker.languages || []).map((lang) => <span key={lang} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{lang}</span>)}
                    </div>
                    {worker.skills?.length > 0 && (
                      <p className="mt-2 text-xs text-slate-600"><strong>Good at:</strong> {worker.skills.join(', ')}</p>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400">Home address &amp; phone kept private with Oeja</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <label className="mb-2 block text-sm font-semibold" htmlFor="notes">Visit notes (optional)</label>
            <textarea id="notes" maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} placeholder="Share mobility notes, meeting gate, or instructions." className="w-full rounded-xl border p-3" />
          </section>

          {/* 5. Transparent Upfront Pricing Review */}
          {isHourlyMode && hourlyEstimate && (
            <section aria-label="Booking price review" className="rounded-xl border border-blue-200 bg-blue-50 p-4">
              <h2 className="flex items-center gap-2 font-bold text-slate-900"><Clock size={16} />Upfront hourly pricing review</h2>
              <p className="mt-1 text-sm text-slate-700">
                {expectedHours} hr {serviceType.replaceAll('_', ' ')} · Day {rupees(hourlyEstimate.dayRatePaise)}/hr · Night (after 8 PM) {rupees(hourlyEstimate.nightRatePaise)}/hr · {hourlyEstimate.graceMinutes} min free grace
              </p>
              <div className="mt-3 space-y-1 text-sm text-slate-800">
                <p className="flex justify-between"><span>Upfront service fee ({hourlyEstimate.upfrontHours}h prepaid)</span><strong>{rupees(hourlyEstimate.upfrontServiceFeePaise)}</strong></p>
                {hourlyEstimate.addonsPaise > 0 && <p className="flex justify-between"><span>Add-ons</span><strong>{rupees(hourlyEstimate.addonsPaise)}</strong></p>}
                <p className="flex justify-between"><span>Trip Protection Fee (Accident + Liability insurance)</span><strong>{rupees(hourlyEstimate.tripProtectionFeePaise)}</strong></p>
                <p className="flex justify-between border-t border-blue-200 pt-2 text-base font-bold"><span>Pay now (upfront)</span><span>{rupees(hourlyEstimate.upfrontTotalPaise)}</span></p>
                <p className="text-xs text-slate-600">Estimated full total: {rupees(hourlyEstimate.estimatedFullTotalPaise)} · Extra time after grace billed in 30-min blocks · Hospital tests &amp; travel paid directly by family via verified QR.</p>
              </div>
            </section>
          )}

          {!isHourlyMode && hospital && department && duration && (
            <section aria-label="Booking price review" className="rounded-xl bg-blue-50 p-4">
              <h2 className="font-bold text-slate-900">Review your booking</h2>
              <p className="mt-1 text-sm text-slate-700">{hospital.name} · {department} · {duration.replace('_', ' ')}{selectedSlot ? ` · ${date} at ${selectedSlot.start} ${selectedSlot.offsetLabel}` : ''}</p>
              {pricing ? (
                <p className="mt-2 font-semibold text-slate-900">
                  Price: ₹{((pricing.components?.[duration === 'half_day' ? 'REKHA_HALF' : 'REKHA_FULL']?.amountPaise || 0) / 100).toFixed(2)}{' '}
                  <span className="text-xs font-normal text-slate-600">from server pricing · snapshot fixed when held</span>
                </p>
              ) : (
                <p role="status" className="mt-2 text-sm text-amber-800">Server pricing is unavailable. Refresh before creating a booking.</p>
              )}
            </section>
          )}

          <button disabled={busy || !canSubmit} className="w-full rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? 'Holding your time…' : 'Create booking hold'}
          </button>
        </form>

        <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm md:p-7">
          <h2 className="text-xl font-bold">Share booking access with family</h2>
          <p className="mt-1 text-sm text-slate-600">Grant a registered Patient account permission for booking, tracking, or both (never exposes medical records).</p>
          <form onSubmit={grantAccess} className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
            <input type="email" required value={familyEmail} onChange={(event) => setFamilyEmail(event.target.value)} placeholder="Family member account email" className="rounded-lg border p-3" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canBook} onChange={(event) => setCanBook(event.target.checked)} />Booking</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canTrack} onChange={(event) => setCanTrack(event.target.checked)} />Tracking</label>
            <button className="rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white">Grant</button>
          </form>
          {familyAccess.length > 0 && (
            <ul className="mt-4 divide-y">
              {familyAccess.map((grant) => (
                <li key={grant._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span>{grant.familyUser?.firstName} {grant.familyUser?.lastName} · {grant.canBook ? 'booking ' : ''}{grant.canTrack ? 'tracking' : ''}</span>
                  <button type="button" onClick={() => revokeAccess(grant._id)} className="text-sm font-semibold text-red-700">Revoke</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
