import { useEffect, useState } from 'react';
import { Building2, Save } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import { createAdminRekhaHospital, getAdminRekhaHospitals, updateAdminRekhaHospital } from '../../services/rekha.service';

const DEFAULT_OPD_HOURS = JSON.stringify(
  [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
    dayOfWeek,
    intervals: dayOfWeek === 0 ? [] : [{ start: '08:00', end: '18:00' }],
  })),
  null,
  2,
);

const blank = {
  name: '', line1: '', line2: '', city: '', state: '', pinCode: '', latitude: '', longitude: '', timeZone: 'Asia/Kolkata',
  hfrId: '', partner: '', departments: 'General Medicine, Cardiology, Orthopedics', gates: 'Main Gate, OPD Gate',
  slotIntervalMinutes: '30', defaultSlotCapacity: '10', departmentCapacities: '[]', halfDayMinutes: '240', fullDayMinutes: '480',
  opdHours: DEFAULT_OPD_HOURS, rekhaEnabled: true,
};

const normalizeOpdHours = (raw) => {
  if (!Array.isArray(raw)) return raw;
  const dayMap = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  return raw.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const rawDay = entry.dayOfWeek ?? entry.day;
    const dayOfWeek = typeof rawDay === 'string' && dayMap[rawDay.trim().toLowerCase()] !== undefined
      ? dayMap[rawDay.trim().toLowerCase()]
      : Number(rawDay);
    const intervals = Array.isArray(entry.intervals)
      ? entry.intervals
      : (entry.start && entry.end ? [{ start: entry.start, end: entry.end }] : []);
    return { dayOfWeek, intervals };
  });
};

const normalizeDeptCapacities = (raw) => {
  if (!Array.isArray(raw)) return raw;
  return raw.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    return {
      departmentName: String(entry.departmentName ?? entry.department ?? entry.name ?? '').trim(),
      capacity: Number(entry.capacity),
    };
  });
};

const asForm = (hospital) => ({
  name: hospital.name, line1: hospital.address.line1, line2: hospital.address.line2 || '', city: hospital.address.city, state: hospital.address.state,
  pinCode: hospital.address.pinCode, latitude: hospital.location.coordinates[1], longitude: hospital.location.coordinates[0], timeZone: hospital.timeZone,
  hfrId: hospital.hfrId || '', partner: hospital.partner || '', departments: hospital.departments.map((item) => item.name).join(', '), gates: hospital.gates.join(', '),
  slotIntervalMinutes: hospital.bookingConfig?.slotIntervalMinutes || '', defaultSlotCapacity: hospital.bookingConfig?.defaultSlotCapacity || '', departmentCapacities: JSON.stringify(hospital.bookingConfig?.departmentCapacities || [], null, 2),
  halfDayMinutes: hospital.bookingConfig?.visitDurations?.find((item) => item.code === 'half_day')?.minutes || '',
  fullDayMinutes: hospital.bookingConfig?.visitDurations?.find((item) => item.code === 'full_day')?.minutes || '',
  opdHours: JSON.stringify(hospital.opdHours, null, 2), rekhaEnabled: hospital.rekhaEnabled,
});

export default function AdminRekhaHospitals() {
  const [hospitals, setHospitals] = useState([]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => getAdminRekhaHospitals().then(({ data }) => setHospitals(data.hospitals || [])).catch(() => setError('Could not load hospitals.'));
  useEffect(() => { refresh(); }, []);
  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }));
  const edit = (hospital) => { setEditingId(hospital._id); setForm(asForm(hospital)); setNotice(''); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const makePayload = () => {
    const trimmedPartner = form.partner.trim();
    if (trimmedPartner && !/^[a-f\d]{24}$/i.test(trimmedPartner)) {
      throw new Error('Partner ID must be a valid 24-character hex ObjectId, or leave it blank.');
    }
    return {
      name: form.name.trim(),
      address: { line1: form.line1.trim(), line2: form.line2.trim(), city: form.city.trim(), state: form.state.trim(), pinCode: form.pinCode.trim(), country: 'India' },
      location: { latitude: Number(form.latitude), longitude: Number(form.longitude) },
      timeZone: form.timeZone.trim(),
      departments: form.departments.split(',').map((name) => name.trim()).filter(Boolean).map((name) => ({ name, enabled: true })),
      gates: form.gates.split(',').map((gate) => gate.trim()).filter(Boolean),
      opdHours: normalizeOpdHours(JSON.parse(form.opdHours)),
      hfrId: form.hfrId.trim(),
      partner: trimmedPartner || null,
      rekhaEnabled: form.rekhaEnabled,
      bookingConfig: {
        slotIntervalMinutes: Number(form.slotIntervalMinutes),
        defaultSlotCapacity: Number(form.defaultSlotCapacity),
        departmentCapacities: normalizeDeptCapacities(JSON.parse(form.departmentCapacities)),
        visitDurations: [
          ...(form.halfDayMinutes ? [{ code: 'half_day', label: 'Half day', minutes: Number(form.halfDayMinutes) }] : []),
          ...(form.fullDayMinutes ? [{ code: 'full_day', label: 'Full day', minutes: Number(form.fullDayMinutes) }] : []),
        ],
      },
    };
  };
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const payload = makePayload();
      if (editingId) await updateAdminRekhaHospital(editingId, payload);
      else await createAdminRekhaHospital(payload);
      setNotice(editingId ? 'Hospital settings saved.' : 'Hospital created.'); setEditingId(''); setForm(blank); await refresh();
    } catch (requestError) {
      const apiErrors = requestError.response?.data?.errors;
      const detailed = Array.isArray(apiErrors) && apiErrors.length
        ? apiErrors.map((item) => item.message).join(' | ')
        : requestError.response?.data?.message;
      setError(detailed || (requestError instanceof SyntaxError ? 'OPD hours and department capacities must be valid JSON.' : requestError.message || 'Could not save hospital settings. Check the fields and try again.'));
    }
    finally { setBusy(false); }
  };
  const field = (name, label, type = 'text') => <label className="block text-sm font-semibold text-slate-700">{label}<input name={name} type={type} required={['name', 'line1', 'city', 'state', 'pinCode', 'latitude', 'longitude', 'timeZone', 'departments', 'slotIntervalMinutes', 'defaultSlotCapacity'].includes(name)} value={form[name]} onChange={change} className="mt-1 w-full rounded-lg border p-2.5 font-normal" /></label>;
  return <div className="flex flex-col lg:flex-row min-h-screen bg-slate-50"><Sidebar /><main className="mx-auto w-full max-w-6xl p-6 md:p-10">
    <div className="mb-7"><p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Admin · Oeja Rekha</p><h1 className="mt-1 text-3xl font-bold">Hospital management</h1><p className="mt-2 text-slate-600">Configure Rekha availability, hospital departments and operational slot settings.</p></div>
    {(error || notice) && <p role={error ? 'alert' : 'status'} className={`mb-4 rounded-xl p-4 ${error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{error || notice}</p>}
    <form onSubmit={submit} className="mb-8 space-y-5 rounded-2xl border bg-white p-5 shadow-sm md:p-7">
      <div className="flex items-center justify-between"><h2 className="text-xl font-bold">{editingId ? 'Edit hospital' : 'Add hospital'}</h2>{editingId && <button type="button" onClick={() => { setEditingId(''); setForm(blank); }} className="text-sm font-semibold text-blue-700">Cancel edit</button>}</div>
      <div className="grid gap-4 md:grid-cols-3">{field('name', 'Hospital name')}{field('line1', 'Address line')}{field('line2', 'Address line 2')}{field('city', 'City')}{field('state', 'State')}{field('pinCode', 'PIN code')}{field('latitude', 'Latitude', 'number')}{field('longitude', 'Longitude', 'number')}{field('timeZone', 'IANA time zone')}{field('hfrId', 'HFR ID (optional)')}{field('partner', 'Partner MongoDB ID (optional, 24 hex chars)')}</div>
      <div className="grid gap-4 md:grid-cols-4">{field('departments', 'Departments (comma separated)')}{field('gates', 'Hospital gates (comma separated)')}{field('slotIntervalMinutes', 'Slot interval (minutes)', 'number')}{field('defaultSlotCapacity', 'Capacity per interval', 'number')}{field('halfDayMinutes', 'Half-day duration (minutes)', 'number')}{field('fullDayMinutes', 'Full-day duration (minutes)', 'number')}</div>
      <label className="block text-sm font-semibold">Department-specific capacity overrides (JSON — e.g. [{`{"departmentName":"Cardiology","capacity":5}`}])<textarea name="departmentCapacities" value={form.departmentCapacities} onChange={change} rows={4} required className="mt-1 w-full rounded-lg border p-3 font-mono text-sm" /></label>
      <label className="block text-sm font-semibold">Weekly OPD hours (JSON by weekday 0=Sun … 6=Sat — e.g. [{`{"dayOfWeek":1,"intervals":[{"start":"08:00","end":"18:00"}]}`}])<textarea name="opdHours" value={form.opdHours} onChange={change} rows={7} required className="mt-1 w-full rounded-lg border p-3 font-mono text-sm" /></label>
      <label className="flex items-center gap-3 text-sm font-semibold"><input name="rekhaEnabled" type="checkbox" checked={form.rekhaEnabled} onChange={change} />Enable Rekha booking after operational details are complete</label>
      <button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white disabled:opacity-60"><Save size={17} />{busy ? 'Saving…' : 'Save hospital'}</button>
    </form>
    <h2 className="mb-4 text-xl font-bold">Hospitals</h2>{hospitals.length ? <div className="grid gap-3">{hospitals.map((hospital) => <article key={hospital._id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-white p-4"><div className="flex items-center gap-3"><Building2 className="text-blue-700" /><div><h3 className="font-bold">{hospital.name}</h3><p className="text-sm text-slate-500">{hospital.address?.city}, {hospital.address?.state} · Rekha {hospital.rekhaEnabled ? 'enabled' : 'disabled'}</p></div></div><button onClick={() => edit(hospital)} className="rounded-lg border px-4 py-2 text-sm font-semibold">Edit</button></article>)}</div> : <p className="rounded-xl border bg-white p-5 text-slate-600">No hospitals configured yet.</p>}
  </main></div>;
}
