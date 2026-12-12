import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  Info,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import {
  createRekhaBooking,
  estimateRekhaPricing,
  getBookablePatients,
} from '../../services/rekha.service';

const HOUR_OPTIONS = [1, 2, 3, 4, 6, 8];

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
                  <strong className="text-[#10265f]">Patient Consent for Monitored & Auditable Chat:</strong> I consent to Oeja SwasthSetu recording and auditing chat messages, pinned map locations, and uploaded documents in this booking for safety, quality, and dispute resolution.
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
      </main>
    </div>
  );
}
