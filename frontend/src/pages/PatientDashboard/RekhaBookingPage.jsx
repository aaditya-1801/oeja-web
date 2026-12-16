import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  Info,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  Users,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  createRekhaBooking,
  discoverRekhaWorkers,
  estimateRekhaPricing,
  getBookablePatients,
  getPatientFamilyAccess,
  grantPatientFamilyAccess,
  revokePatientFamilyAccess,
  updatePatientFamilyAccess,
} from '../../services/rekha.service';

const HOUR_OPTIONS = [1, 2, 3, 4, 6, 8];
const AGE_BRACKETS = [
  { id: '', label: 'Any Age', min: null, max: null },
  { id: '18-25', label: '18–25 yrs', min: 18, max: 25 },
  { id: '26-35', label: '26–35 yrs', min: 26, max: 35 },
  { id: '36-50', label: '36–50 yrs', min: 36, max: 50 },
  { id: '50+', label: '50+ yrs', min: 50, max: 80 },
];

const todayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const defaultStartTime = () => {
  const next = new Date(Date.now() + 60 * 60_000);
  const h = String(next.getHours()).padStart(2, '0');
  const m = next.getMinutes() < 30 ? '00' : '30';
  return `${h}:${m}`;
};

const rupees = (paise) => (Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '—');

export default function RekhaBookingPage() {
  const navigate = useNavigate();
  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState('');
  const [hospitalName, setHospitalName] = useState('');
  const [pickupLocality, setPickupLocality] = useState('');
  const [date, setDate] = useState(todayIso);
  const [slotStart, setSlotStart] = useState(defaultStartTime);
  const [expectedHours, setExpectedHours] = useState(2);
  const [notes, setNotes] = useState('');
  const [chatAuditConsent, setChatAuditConsent] = useState(false);
  const [familyEmail, setFamilyEmail] = useState('');
  const [canBook, setCanBook] = useState(true);
  const [canTrack, setCanTrack] = useState(true);
  const [familyAccess, setFamilyAccess] = useState([]);
  const [familyError, setFamilyError] = useState('');
  const [familySuccess, setFamilySuccess] = useState('');
  const [updatingAccessId, setUpdatingAccessId] = useState('');
  const [savedAccessId, setSavedAccessId] = useState('');

  // Pre-booking Helper Filter & Chooser state
  const [filterGender, setFilterGender] = useState('');
  const [filterAgeBracket, setFilterAgeBracket] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [workers, setWorkers] = useState([]);
  const [fallbackWorkers, setFallbackWorkers] = useState([]);
  const [filterMatched, setFilterMatched] = useState(true);
  const [hasActiveFilters, setHasActiveFilters] = useState(false);
  const [workersLoading, setWorkersLoading] = useState(false);
  const [selectedHelperId, setSelectedHelperId] = useState('');
  const [selectedIsFallback, setSelectedIsFallback] = useState(false);

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getBookablePatients()
      .then(({ data }) => {
        const list = data.patients || [];
        setPatients(list);
        if (list[0]?._id) setPatientId(list[0]._id);
      })
      .catch(() => setError('Could not load your patient profile. Please refresh.'))
      .finally(() => setLoading(false));

    getPatientFamilyAccess()
      .then(({ data }) => setFamilyAccess(data.access || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!date || !slotStart || !expectedHours) return;
    let active = true;
    setQuoteLoading(true);
    estimateRekhaPricing({
      date,
      slotStart,
      offsetMinutes: 330,
      expectedHours: Number(expectedHours),
      serviceType: 'hospital_visit',
    })
      .then(({ data }) => {
        if (active) setQuote(data.quote || null);
      })
      .catch(() => {
        if (active) setQuote(null);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });
    return () => { active = false; };
  }, [date, slotStart, expectedHours]);

  const activeAgeBracket = useMemo(
    () => AGE_BRACKETS.find((b) => b.id === filterAgeBracket) || AGE_BRACKETS[0],
    [filterAgeBracket],
  );

  // Fetch matching verified helpers whenever Age, Gender, or Location filters change
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setWorkersLoading(true);
      const effectiveLocation = filterLocation.trim() || pickupLocality.trim();
      discoverRekhaWorkers({
        serviceType: 'hospital_visit',
        gender: filterGender || undefined,
        ageMin: activeAgeBracket.min ?? undefined,
        ageMax: activeAgeBracket.max ?? undefined,
        location: effectiveLocation || undefined,
        includeOffline: 'false',
      })
        .then(({ data }) => {
          if (!active) return;
          const exact = data?.workers || [];
          const fallback = data?.fallbackWorkers || [];
          setWorkers(exact);
          setFallbackWorkers(fallback);
          setFilterMatched(data?.filterMatched !== false);
          setHasActiveFilters(Boolean(data?.hasActiveFilters));
          // Clear selected helper if no longer in visible exact or fallback list
          const visibleIds = new Set([...exact, ...fallback].map((w) => String(w.id)));
          setSelectedHelperId((prev) => (prev && !visibleIds.has(String(prev)) ? '' : prev));
        })
        .catch(() => {
          if (!active) return;
          setWorkers([]);
          setFallbackWorkers([]);
        })
        .finally(() => {
          if (active) setWorkersLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filterGender, activeAgeBracket, filterLocation, pickupLocality]);

  const displayedWorkers = filterMatched ? workers : fallbackWorkers;
  const chosenHelper = useMemo(
    () => [...workers, ...fallbackWorkers].find((w) => String(w.id) === String(selectedHelperId)) || null,
    [workers, fallbackWorkers, selectedHelperId],
  );

  const upfrontLabel = useMemo(() => {
    const hrs = quote?.upfrontHours ?? Math.min(expectedHours, 2);
    return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} upfront deposit`;
  }, [quote, expectedHours]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!patientId) return setError('Please select who this booking is for.');
    if (!hospitalName.trim()) return setError('Please enter the hospital or clinic name.');
    if (!pickupLocality.trim()) return setError('Please enter your pickup area / locality so nearby verified helpers can accept.');
    if (!chatAuditConsent) return setError('Please accept the auditable chat consent checkbox to proceed.');

    setSubmitting(true);
    try {
      const idempotencyKey = `rekha-v2-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const { data } = await createRekhaBooking(
        {
          patientId,
          hospitalName: hospitalName.trim(),
          department: 'General Visit',
          date,
          slotStart,
          offsetMinutes: 330,
          duration: 'hourly',
          expectedHours: Number(expectedHours),
          serviceType: 'hospital_visit',
          bookingMode: 'scheduled',
          pickupAddress: { locality: pickupLocality.trim(), text: '' },
          selectedHelperId: selectedHelperId || undefined,
          helperPreferences: {
            ageMin: activeAgeBracket.min,
            ageMax: activeAgeBracket.max,
            gender: filterGender || '',
            locality: (filterLocation.trim() || pickupLocality.trim()),
            city: '',
            usedFallback: selectedIsFallback || (!filterMatched && fallbackWorkers.length > 0),
          },
          chatAuditConsent: true,
          notes: notes.trim(),
        },
        idempotencyKey,
      );
      if (data?.booking?._id) {
        navigate(`/patient/rekha/bookings/${data.booking._id}`);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create booking. Please check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const grantAccess = async (event) => {
    event.preventDefault();
    setFamilyError('');
    setFamilySuccess('');
    if (!canBook && !canTrack) {
      setFamilyError('Select at least one permission (Booking or Tracking) to grant.');
      return;
    }
    try {
      await grantPatientFamilyAccess({ email: familyEmail.trim(), canBook, canTrack });
      setFamilyEmail('');
      const { data } = await getBookablePatients();
      setPatients(data.patients || []);
      const accessResult = await getPatientFamilyAccess();
      setFamilyAccess(accessResult.data.access || []);
      setFamilySuccess('Family member access saved.');
    } catch (requestError) {
      setFamilyError(requestError.response?.data?.message || 'Could not update family permissions.');
    }
  };

  const toggleFamilyPermission = async (grant, field) => {
    const previousAccess = familyAccess;
    const nextValue = !grant[field];
    setFamilyError('');
    setFamilySuccess('');
    setUpdatingAccessId(grant._id);
    setFamilyAccess((prev) =>
      prev.map((item) => (item._id === grant._id ? { ...item, [field]: nextValue } : item))
    );

    try {
      const { data } = await updatePatientFamilyAccess(grant._id, { [field]: nextValue });
      if (data?.access) {
        setFamilyAccess((prev) =>
          prev.map((item) => (item._id === grant._id ? data.access : item))
        );
      }
      setSavedAccessId(grant._id);
      window.setTimeout(() => {
        setSavedAccessId((current) => (current === grant._id ? '' : current));
      }, 2000);
    } catch (requestError) {
      setFamilyAccess(previousAccess);
      setFamilyError(requestError.response?.data?.message || 'Could not update family permissions.');
    } finally {
      setUpdatingAccessId('');
    }
  };

  const revokeAccess = async (id) => {
    setFamilyError('');
    setFamilySuccess('');
    try {
      await revokePatientFamilyAccess(id);
      const { data } = await getPatientFamilyAccess();
      setFamilyAccess(data.access || []);
    } catch {
      setFamilyError('Could not revoke family access.');
    }
  };
  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-4xl p-6 md:p-10">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#0047ab]">
              <Sparkles className="h-3.5 w-3.5" /> Oeja Rekha
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#07112e]">Book a Rekha Helper</h1>
            <p className="mt-1 text-sm text-slate-600">
              Book in 30 seconds — once confirmed, a live auditable chat opens where you share the exact address, map pin, and any documents.
            </p>
          </div>
          <Link
            to="/patient/rekha/bookings"
            className="rounded-xl border border-[#c2d6ec] bg-white px-4 py-2.5 text-sm font-semibold text-[#10265f] shadow-sm hover:bg-[#eef6ff]"
          >
            My Booking History
          </Link>
        </div>

        {error && (
          <div role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 rounded-3xl border border-[#d6e5f5] bg-white p-10 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading booking form…
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
            {/* Left: Simple 4-Field Form */}
            <div className="space-y-5 rounded-3xl border border-[#d2e2f3] bg-white p-6 shadow-sm">
              {/* Patient Selector */}
              <div>
                <label htmlFor="rekha-patient" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#355276]">
                  <User className="h-3.5 w-3.5 text-[#0047ab]" /> Who is this visit for?
                </label>
                <select
                  id="rekha-patient"
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                  required
                >
                  {patients.map((p) => (
                    <option key={p._id} value={p._id}>{p.name}</option>
                  ))}
                </select>
              </div>

              {/* Hospital / Destination Name (Free Text — No Admin Setup Needed!) */}
              <div>
                <label htmlFor="rekha-hospital-name" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#355276]">
                  <Building2 className="h-3.5 w-3.5 text-[#0047ab]" /> Hospital / Clinic Name
                </label>
                <input
                  id="rekha-hospital-name"
                  type="text"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="e.g., AIIMS New Delhi, Apollo Hospital, Max Saket"
                  className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                  required
                />
              </div>

              {/* Pickup Area / Locality */}
              <div>
                <label htmlFor="rekha-locality" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#355276]">
                  <MapPin className="h-3.5 w-3.5 text-rose-500" /> Pickup Area / Locality
                </label>
                <input
                  id="rekha-locality"
                  type="text"
                  value={pickupLocality}
                  onChange={(e) => setPickupLocality(e.target.value)}
                  placeholder="e.g., Lajpat Nagar, South Delhi"
                  className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                  required
                />
                <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#0e7490]" />
                  Share your exact flat/house address & live map pin privately inside the chat once booked.
                </p>
              </div>

              {/* Date & Start Time */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="rekha-date" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#355276]">
                    <Calendar className="h-3.5 w-3.5 text-[#0047ab]" /> Date
                  </label>
                  <input
                    id="rekha-date"
                    type="date"
                    min={todayIso()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="rekha-time" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#355276]">
                    <Clock className="h-3.5 w-3.5 text-[#0047ab]" /> Start Time
                  </label>
                  <input
                    id="rekha-time"
                    type="time"
                    value={slotStart}
                    onChange={(e) => setSlotStart(e.target.value)}
                    className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                    required
                  />
                </div>
              </div>

              {/* Expected Duration Pills */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#355276]">Expected Duration (Hourly)</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {HOUR_OPTIONS.map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => setExpectedHours(hrs)}
                      className={`rounded-xl border py-2.5 text-sm font-bold transition ${
                        expectedHours === hrs
                          ? 'border-[#0047ab] bg-[#0047ab] text-white shadow-sm'
                          : 'border-[#c8dcf2] bg-[#f8fbff] text-[#10265f] hover:bg-[#e8f2ff]'
                      }`}
                    >
                      {hrs}h
                    </button>
                  ))}
                </div>
              </div>

              {/* Pre-Booking Verified Helper Filters & Chooser */}
              <div className="rounded-2xl border border-[#c8dcf2] bg-[#f6faff] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#10265f]">
                      <Filter className="h-3.5 w-3.5 text-[#0047ab]" /> Filter &amp; Choose Verified Rekha Helper
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Filter by Age, Gender, or Location. Pick a specific helper or broadcast to all matching helpers — their verified photo &amp; Oeja ID will appear in chat.
                    </p>
                  </div>
                  {selectedHelperId && (
                    <button
                      type="button"
                      onClick={() => { setSelectedHelperId(''); setSelectedIsFallback(false); }}
                      className="rounded-lg border border-[#c2d6ec] bg-white px-2.5 py-1 text-xs font-semibold text-[#0047ab] hover:bg-[#eaf3ff]"
                    >
                      Switch to Filtered Broadcast
                    </button>
                  )}
                </div>

                {/* Filter Controls: Age, Gender, Location */}
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="rekha-filter-age" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#355276]">
                      Helper Age
                    </label>
                    <select
                      id="rekha-filter-age"
                      value={filterAgeBracket}
                      onChange={(e) => setFilterAgeBracket(e.target.value)}
                      className="w-full rounded-xl border border-[#c8dcf2] bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#0047ab]"
                    >
                      {AGE_BRACKETS.map((b) => (
                        <option key={b.id || 'any'} value={b.id}>{b.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rekha-filter-gender" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#355276]">
                      Helper Gender
                    </label>
                    <select
                      id="rekha-filter-gender"
                      value={filterGender}
                      onChange={(e) => setFilterGender(e.target.value)}
                      className="w-full rounded-xl border border-[#c8dcf2] bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-[#0047ab]"
                    >
                      <option value="">Any Gender</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rekha-filter-location" className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#355276]">
                      Location / Area Filter
                    </label>
                    <input
                      id="rekha-filter-location"
                      type="text"
                      value={filterLocation}
                      onChange={(e) => setFilterLocation(e.target.value)}
                      placeholder={pickupLocality || 'City or locality (optional)'}
                      className="w-full rounded-xl border border-[#c8dcf2] bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0047ab]"
                    />
                  </div>
                </div>

                {/* Fallback Notice when 0 helpers match all filters */}
                {!workersLoading && !filterMatched && hasActiveFilters && fallbackWorkers.length > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <strong>No helpers currently match all selected filters.</strong> Showing the remaining available verified helpers below (ranked by closest match) so you can still book right away.
                    </div>
                  </div>
                )}

                {/* Worker Cards List */}
                <div className="mt-3">
                  {workersLoading ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Checking available verified helpers…
                    </div>
                  ) : displayedWorkers.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#c2d6ec] bg-white px-4 py-3 text-xs text-slate-500">
                      <Users className="mb-1 inline-block h-4 w-4 text-[#4a7ab5]" /> No online helpers matched right now. You can still submit — your request will be sent immediately as soon as a verified helper comes online.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {displayedWorkers.slice(0, 6).map((worker) => {
                        const isSelected = String(selectedHelperId) === String(worker.id);
                        const initials = (worker.name || 'RH')
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase();
                        return (
                          <button
                            key={worker.id}
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setSelectedHelperId('');
                                setSelectedIsFallback(false);
                              } else {
                                setSelectedHelperId(worker.id);
                                setSelectedIsFallback(!filterMatched);
                              }
                            }}
                            className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${
                              isSelected
                                ? 'border-[#0047ab] bg-[#eaf3ff] ring-2 ring-[#0047ab]/25'
                                : 'border-[#d4e3f4] bg-white hover:border-[#7da7da]'
                            }`}
                          >
                            {worker.photoUrl ? (
                              <img
                                src={worker.photoUrl}
                                alt={worker.name}
                                className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-emerald-200"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#10265f] text-xs font-bold text-white ring-2 ring-emerald-200">
                                {initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <p className="truncate text-xs font-bold text-[#07112e]">{worker.name}</p>
                                {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0047ab]" />}
                              </div>
                              <p className="font-mono text-[10px] font-bold text-[#0047ab]">
                                ID: {worker.helperCode}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-600">
                                {[
                                  worker.gender || null,
                                  worker.age ? `${worker.age} yrs` : null,
                                  worker.locality || worker.city || null,
                                ].filter(Boolean).join(' · ') || 'Verified Helper'}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                  <BadgeCheck className="h-3 w-3" /> KYC &amp; Police Verified
                                </span>
                                {worker.ratingCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                    <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" /> {worker.ratingAvg}
                                  </span>
                                )}
                              </div>
                              {!filterMatched && worker.mismatchReasons?.length > 0 && (
                                <p className="mt-1 text-[10px] font-semibold text-amber-800">
                                  Differs: {worker.mismatchReasons.join(' · ')}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {chosenHelper && (
                  <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                    Selected <strong>{chosenHelper.name}</strong> (<span className="font-mono font-bold">{chosenHelper.helperCode}</span>) — their verified photo &amp; Oeja Helper ID will appear in your live chat.
                  </div>
                )}
              </div>

              {/* Optional Quick Note */}
              <div>
                <label htmlFor="rekha-notes" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#355276]">
                  Short Note for Helper (Optional)
                </label>
                <input
                  id="rekha-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Wheelchair assistance needed, speaks Hindi"
                  className="w-full rounded-xl border border-[#c8dcf2] bg-[#f8fbff] px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#0047ab] focus:bg-white"
                />
              </div>

              {/* Mandatory Audit Consent Checkbox */}
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#c5ddf5] bg-[#f1f7ff] p-4">
                <input
                  type="checkbox"
                  checked={chatAuditConsent}
                  onChange={(e) => setChatAuditConsent(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0047ab]"
                />
                <span className="text-xs leading-relaxed text-[#24426b]">
                  <strong className="text-[#10265f]">Patient Consent for Monitored Chat &amp; Encrypted Voice Calls:</strong> I consent to Oeja SwasthSetu recording and auditing chat messages, AES-256-GCM encrypted in-chat voice calls, pinned map locations, and uploaded documents in this booking for safety, quality, and dispute resolution (DPDP Act 2023).
                </span>
              </label>
            </div>

            {/* Right: Simple Transparent Pricing & Submit Card */}
            <aside className="flex flex-col justify-between rounded-3xl border border-[#c8dcf2] bg-white p-6 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-[#0047ab]">
                  <ShieldCheck className="h-5 w-5" />
                  <h2 className="text-base font-bold text-[#10265f]">Simple Hourly Pricing</h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Pay just 1–2 hours upfront to confirm. Any extra hours are billed fairly when the helper taps End Job.
                </p>

                <div className="mt-5 space-y-3 rounded-2xl bg-[#f4f9ff] p-4 text-sm">
                  {quoteLoading ? (
                    <p className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Calculating quote…
                    </p>
                  ) : quote ? (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Hourly rate ({expectedHours > 3 ? '>3h rate' : 'standard'})</span>
                        <strong className="text-[#10265f]">{rupees(quote.dayRatePaise)}/hr</strong>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>{upfrontLabel}</span>
                        <strong className="text-[#10265f]">{rupees(quote.upfrontServiceFeePaise)}</strong>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Trip protection cover</span>
                        <strong className="text-[#10265f]">{rupees(quote.tripProtectionFeePaise)}</strong>
                      </div>
                      <div className="border-t border-[#d5e4f5] pt-3 flex justify-between text-base font-bold text-[#07112e]">
                        <span>Pay Now (Upfront)</span>
                        <span className="text-[#0047ab]">{rupees(quote.upfrontTotalPaise)}</span>
                      </div>
                      {quote.estimatedFullTotalPaise > quote.upfrontTotalPaise && (
                        <p className="text-[11px] text-slate-500">
                          Est. full {expectedHours}h total: {rupees(quote.estimatedFullTotalPaise)} (balance settled after trip ends).
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-slate-500">Select date & hours to view live quote.</p>
                  )}
                </div>

                <ul className="mt-4 space-y-2 text-xs text-slate-600">
                  <li>• Admin-verified Rekha Helpers only (first available accepts)</li>
                  <li>• Live auditable chat with map pins & document upload</li>
                  <li>• 1-tap Save shared reports to your Oeja Vault</li>
                </ul>
              </div>

              <button
                type="submit"
                disabled={submitting || !chatAuditConsent}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0047ab] px-5 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#003a8c] disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Continue to Payment & Chat
                <ArrowRight className="h-4 w-4" />
              </button>
            </aside>
          </form>
        )}

        <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm md:p-7">
          <h2 className="text-xl font-bold">Share booking access with family</h2>
          <p className="mt-1 text-sm text-slate-600">Grant a registered Patient account permission for booking, tracking, or both (never exposes medical records).</p>
          <form onSubmit={grantAccess} className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
            <input type="email" required value={familyEmail} onChange={(event) => setFamilyEmail(event.target.value)} placeholder="Family member account email" className="rounded-lg border p-3" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canBook} onChange={(event) => setCanBook(event.target.checked)} />Booking</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={canTrack} onChange={(event) => setCanTrack(event.target.checked)} />Tracking</label>
            <button className="rounded-lg bg-slate-800 px-4 py-2 font-semibold text-white">Grant</button>
          </form>
          {familyError && (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {familyError}
            </div>
          )}
          {familySuccess && (
            <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {familySuccess}
            </div>
          )}
          {familyAccess.length > 0 && (
            <ul className="mt-4 divide-y">
              {familyAccess.map((grant) => {
                const memberName = [grant.familyUser?.firstName, grant.familyUser?.lastName].filter(Boolean).join(' ').trim() || 'Authorized Member';
                const memberEmail = grant.familyUser?.email || '';
                const isUpdating = updatingAccessId === grant._id;
                const isSaved = savedAccessId === grant._id;
                return (
                  <li key={grant._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{memberName}</p>
                      {memberEmail && <p className="text-xs text-slate-500">{memberEmail}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-1.5 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(grant.canBook)}
                          disabled={isUpdating}
                          onChange={() => toggleFamilyPermission(grant, 'canBook')}
                        />
                        Booking
                      </label>
                      <label className="flex items-center gap-1.5 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(grant.canTrack)}
                          disabled={isUpdating}
                          onChange={() => toggleFamilyPermission(grant, 'canTrack')}
                        />
                        Tracking
                      </label>
                      {isUpdating && <span className="text-xs text-slate-500">Saving…</span>}
                      {!isUpdating && isSaved && <span className="text-xs font-medium text-emerald-700">Saved</span>}
                      <button type="button" onClick={() => revokeAccess(grant._id)} className="text-sm font-semibold text-red-700">Revoke</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
