import { useLiveRevision } from '../../services/useLiveRevision';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, Plus, Save } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import { createAdminRekhaHospital, getAdminRekhaHospitals, updateAdminRekhaHospital } from '../../services/rekha.service';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const blank = {
  name: '', line1: '', line2: '', city: '', state: '', pinCode: '', country: 'India', latitude: '', longitude: '',
  timeZone: 'Asia/Kolkata', hfrId: '', partner: '', departments: '', departmentFlags: {}, gates: '', slotIntervalMinutes: '',
  defaultSlotCapacity: '', departmentCapacities: '[]', halfDayMinutes: '', fullDayMinutes: '', halfDayLabel: 'Half day',
  fullDayLabel: 'Full day', opdHours: [], rekhaEnabled: false,
};
const fields = 'mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal';
const secondary = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 disabled:opacity-50';
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50';
const failureMessage = (failure, fallback) => failure.response?.data?.message || fallback;

const asForm = (hospital) => {
  const address = hospital.address || {};
  const config = hospital.bookingConfig || {};
  const options = config.visitDurations || [];
  const opdHours = (hospital.opdHours || []).map(({ dayOfWeek, intervals }) => ({
    dayOfWeek, intervals: (intervals || []).map(({ start, end }) => ({ start, end })),
  }));
  const departmentCapacities = (config.departmentCapacities || []).map(({ departmentName, capacity }) => ({ departmentName, capacity }));
  const half = options.find(({ code }) => code === 'half_day');
  const full = options.find(({ code }) => code === 'full_day');
  return {
    ...blank,
    name: hospital.name || '', line1: address.line1 || '', line2: address.line2 || '', city: address.city || '',
    state: address.state || '', pinCode: address.pinCode || '', country: address.country || 'India',
    latitude: hospital.location?.coordinates?.[1] ?? '', longitude: hospital.location?.coordinates?.[0] ?? '',
    timeZone: hospital.timeZone || 'Asia/Kolkata', hfrId: hospital.hfrId || '', partner: hospital.partner || '',
    departments: (hospital.departments || []).map(({ name }) => name).join(', '),
    departmentFlags: Object.fromEntries((hospital.departments || []).map(({ name, enabled }) => [name, enabled])),
    gates: (hospital.gates || []).join(', '), slotIntervalMinutes: config.slotIntervalMinutes ?? '',
    defaultSlotCapacity: config.defaultSlotCapacity ?? '', departmentCapacities: JSON.stringify(departmentCapacities, null, 2),
    halfDayMinutes: half?.minutes ?? '', fullDayMinutes: full?.minutes ?? '', halfDayLabel: half?.label || 'Half day',
    fullDayLabel: full?.label || 'Full day', opdHours, rekhaEnabled: !!hospital.rekhaEnabled,
  };
};

export default function AdminRekhaHospitals() {
  const [params, setParams] = useSearchParams();
  const linkedPartner = params.get('partner');
  const [hospitals, setHospitals] = useState([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState('');
  const editor = useRef(null);
  const editorOpen = Boolean(form);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await getAdminRekhaHospitals();
      setHospitals(data.hospitals || []);
    } catch (failure) {
      setLoadError(failureMessage(failure, 'Could not load hospitals.'));
    } finally { setLoading(false); }
  }, []);
  const liveRevision = useLiveRevision('capacity');
  useEffect(() => { void refresh(); }, [refresh, liveRevision]);
  useEffect(() => { if (editorOpen) editor.current?.scrollIntoView({ block: 'start' }); }, [editing, editorOpen]);

  const linked = linkedPartner ? hospitals.filter((hospital) => hospital.partner === linkedPartner) : hospitals;
  const counts = {
    enabled: linked.filter((hospital) => hospital.rekhaEnabled).length,
    ready: linked.filter((hospital) => !hospital.rekhaEnabled && hospital.rekhaReady).length,
    setup: linked.filter((hospital) => !hospital.rekhaReady && hospital.rekhaEligible).length,
  };
  const view = linked.filter((hospital) => {
    const term = search.trim().toLowerCase();
    const text = [hospital.name, hospital.address?.city, hospital.address?.state, hospital.partnerType].filter(Boolean).join(' ').toLowerCase();
    return (!term || text.includes(term)) && (filter === 'all'
      || (filter === 'enabled' && hospital.rekhaEnabled)
      || (filter === 'ready' && !hospital.rekhaEnabled && hospital.rekhaReady)
      || (filter === 'setup' && !hospital.rekhaReady && hospital.rekhaEligible));
  });

  function open(hospital) {
    setEditing(hospital || null);
    setForm(hospital ? asForm(hospital) : { ...blank, partner: linkedPartner || '' });
    setFeedback(null);
    setConfirm('');
  }

  const change = ({ target }) => setForm((current) => ({
    ...current, [target.name]: target.type === 'checkbox' ? target.checked : target.value,
  }));
  function updateHours(dayOfWeek, changeIntervals) {
    setForm((current) => {
      const intervals = current.opdHours.find((day) => day.dayOfWeek === dayOfWeek)?.intervals || [];
      const updated = changeIntervals(intervals);
      const hours = current.opdHours.filter((day) => day.dayOfWeek !== dayOfWeek);
      return { ...current, opdHours: updated.length ? [...hours, { dayOfWeek, intervals: updated }] : hours };
    });
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setFeedback(null);
    setBusy('form');
    try {
      const partlyLocated = form.latitude !== '' || form.longitude !== '';
      if (partlyLocated && (form.latitude === '' || form.longitude === '')) throw new Error('Enter both latitude and longitude.');
      const payload = {
        name: form.name.trim(), address: {
          line1: form.line1.trim(), line2: form.line2.trim(), city: form.city.trim(), state: form.state.trim(),
          pinCode: form.pinCode.trim(), country: form.country,
        },
        ...(partlyLocated && { location: { latitude: Number(form.latitude), longitude: Number(form.longitude) } }),
        timeZone: form.timeZone.trim(),
        departments: [...new Set(form.departments.split(',').map((part) => part.trim()).filter(Boolean))]
          .map((name) => ({ name, enabled: !Object.hasOwn(form.departmentFlags, name) || form.departmentFlags[name] !== false })),
        gates: form.gates.split(',').map((part) => part.trim()).filter(Boolean),
        opdHours: form.opdHours, hfrId: form.hfrId.trim(), partner: form.partner.trim() || null, rekhaEnabled: form.rekhaEnabled,
      };
      const visitDurations = [
        ...(form.halfDayMinutes ? [{ code: 'half_day', label: form.halfDayLabel, minutes: Number(form.halfDayMinutes) }] : []),
        ...(form.fullDayMinutes ? [{ code: 'full_day', label: form.fullDayLabel, minutes: Number(form.fullDayMinutes) }] : []),
      ];
      const departmentCapacities = JSON.parse(form.departmentCapacities);
      payload.bookingConfig = {
        ...(form.slotIntervalMinutes && { slotIntervalMinutes: Number(form.slotIntervalMinutes) }),
        ...(form.defaultSlotCapacity && { defaultSlotCapacity: Number(form.defaultSlotCapacity) }),
        visitDurations, departmentCapacities,
      };
      if (editing) await updateAdminRekhaHospital(editing._id, payload);
      else await createAdminRekhaHospital(payload);
      setForm(null);
      setEditing(null);
      setFeedback({ text: editing ? 'Hospital settings saved.' : 'Hospital created.' });
      await refresh();
    } catch (failure) {
      setFeedback({ error: true, text: failureMessage(failure, failure instanceof SyntaxError ? 'Department capacity overrides must be valid JSON.' : failure.message || 'Could not save hospital settings.') });
    } finally { setBusy(''); }
  }

  async function toggle(hospital) {
    setBusy(hospital._id);
    setFeedback(null);
    try {
      await updateAdminRekhaHospital(hospital._id, { rekhaEnabled: !hospital.rekhaEnabled });
      setConfirm('');
      setFeedback({ text: `Rekha booking ${hospital.rekhaEnabled ? 'disabled' : 'enabled'} for ${hospital.name}.` });
      await refresh();
    } catch (failure) {
      setFeedback({ error: true, text: failureMessage(failure, 'Could not update hospital booking access.') });
    } finally { setBusy(''); }
  }

  const field = (name, label, options = {}) => <label className="block text-sm font-semibold text-slate-700">{label}
    <input className={fields} name={name} value={form[name]} onChange={change} {...options} />
  </label>;

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="mx-auto w-full min-w-0 max-w-6xl space-y-5 p-4 sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-blue-700"><Building2 size={23} /><h1 className="text-3xl font-bold text-slate-900">Rekha hospitals</h1></div>
            <p className="mt-2 text-sm text-slate-600">Review readiness, update visit settings and control which facilities accept bookings.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/admin/users" className={secondary}>Approved users</Link>
            <button type="button" className={primary} onClick={() => open(null)}><Plus size={17} />Add hospital</button>
          </div>
        </header>
        {linkedPartner && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
          Showing facilities for the selected partner.
          <button type="button" className={secondary} onClick={() => setParams({})}>Show all facilities</button>
        </div>}
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`rounded-lg p-3 text-sm ${feedback.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{feedback.text}</p>}
        {loadError && <div role="alert" className="flex items-center gap-3 text-sm text-rose-800">{loadError}<button type="button" className={secondary} onClick={() => void refresh()}>Retry</button></div>}
        <section className="space-y-3" aria-label="Facility directory" aria-busy={loading}>
          <div className="flex flex-wrap gap-2">
            {[
              ['all', 'All facilities', linked.length], ['enabled', 'Enabled', counts.enabled],
              ['ready', 'Ready to enable', counts.ready], ['setup', 'Needs setup', counts.setup],
            ].map(([key, label, count]) => <button key={key} type="button" aria-pressed={key === filter}
              className={key === filter ? primary : secondary} onClick={() => setFilter(key)}>{label} ({count})</button>)}
          </div>
          <label className="block text-sm font-semibold text-slate-700">Search hospitals
            <input className={fields} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Hospital, city, state or facility type" />
          </label>
          {loading && <p role="status" className="text-sm text-slate-600">Loading facilities…</p>}
          {!loading && !loadError && !view.length && <p className="rounded-xl border bg-white p-4 text-sm text-slate-700">No facilities match these filters.</p>}
          {view.map((hospital) => {
            const status = hospital.rekhaEnabled ? 'Enabled' : !hospital.rekhaEligible ? 'Ineligible facility type' : hospital.rekhaReady ? 'Ready to enable' : 'Needs setup';
            return (
              <article key={hospital._id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">{hospital.name}</h2>
                    <p className="text-sm text-slate-600">{[hospital.address?.city, hospital.address?.state, hospital.partnerType].filter(Boolean).join(' · ')}</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{status}</p>
                    {hospital.rekhaEligible && !hospital.rekhaReady && <p className="text-sm text-slate-600">Review enabled departments, OPD hours, visit lengths and slot capacity.</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={secondary} disabled={!!busy} onClick={() => open(hospital)}>Edit settings</button>
                    {(hospital.rekhaEnabled || hospital.rekhaReady) && (
                      <button type="button" className={hospital.rekhaEnabled ? secondary : primary} disabled={!!busy}
                        onClick={() => setConfirm(hospital._id)}>{hospital.rekhaEnabled ? 'Disable Rekha' : 'Enable Rekha'}</button>
                    )}
                  </div>
                </div>
                {confirm === hospital._id && <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <p className="mr-auto text-sm text-slate-700">{hospital.rekhaEnabled ? 'Disable' : 'Enable'} new Rekha bookings for {hospital.name}?</p>
                  <button type="button" className={secondary} disabled={!!busy} onClick={() => setConfirm('')}>Cancel</button>
                  <button type="button" className={primary} disabled={!!busy} onClick={() => void toggle(hospital)}>{busy ? 'Saving…' : 'Confirm'}</button>
                </div>}
              </article>
            );
          })}
        </section>
        {form && (
          <form ref={editor} onSubmit={save} className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-900">{editing ? `Edit ${editing.name}` : 'Add hospital'}</h2>
              <button type="button" className={secondary} disabled={!!busy} onClick={() => setForm(null)}>Close editor</button>
            </div>
            <fieldset disabled={!!busy} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                {field('name', 'Hospital name', { required: true })}{field('line1', 'Address', { required: true })}
                {field('line2', 'Address line 2')}{field('city', 'City', { required: true })}{field('state', 'State', { required: true })}
                {field('pinCode', 'PIN code', { required: true })}{field('latitude', 'Latitude', { type: 'number', step: 'any', min: -90, max: 90, required: !editing })}
                {field('longitude', 'Longitude', { type: 'number', step: 'any', min: -180, max: 180, required: !editing })}
                {field('timeZone', 'Time zone', { required: true })}{field('hfrId', 'HFR ID')}{field('partner', 'Partner ID')}
                {field('gates', 'Meeting gates (comma separated)')}
              </div>
              {field('departments', 'Departments (comma separated)')}
              <div className="flex flex-wrap gap-3">
                {[...new Set(form.departments.split(',').map((part) => part.trim()).filter(Boolean))].map((name) => (
                  <label key={name} className="flex min-h-9 items-center gap-2 text-sm">
                    <input type="checkbox" checked={!Object.hasOwn(form.departmentFlags, name) || form.departmentFlags[name] !== false}
                      onChange={(event) => setForm((state) => ({ ...state, departmentFlags: { ...state.departmentFlags, [name]: event.target.checked } }))} />{name} enabled
                  </label>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                {field('slotIntervalMinutes', 'Slot interval (min)', { type: 'number', min: 1, required: !editing || form.rekhaEnabled })}
                {field('defaultSlotCapacity', 'Slot capacity', { type: 'number', min: 1, required: !editing || form.rekhaEnabled })}
                {field('halfDayMinutes', 'Half day (min)', { type: 'number', min: 1 })}{field('fullDayMinutes', 'Full day (min)', { type: 'number', min: 1 })}
              </div>
              <div className="space-y-2">
                <h3 className="font-semibold text-slate-900">Weekly OPD hours</h3>
                {days.map((name, index) => {
                  const intervals = form.opdHours.find((day) => day.dayOfWeek === index)?.intervals || [];
                  return (
                    <div key={name} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
                      <span className="w-24 text-sm font-medium">{name}</span>
                      {!intervals.length && <span className="text-sm text-slate-500">Closed</span>}
                      {intervals.map((entry, position) => (
                        <div className="flex flex-wrap items-center gap-2" key={position}>
                          {['start', 'end'].map((kind) => <input type="time" className="rounded-md border border-slate-300 p-2 text-sm" required
                            key={kind} aria-label={`${name} window ${position + 1} ${kind}`} value={entry[kind]}
                            onChange={(event) => updateHours(index, (list) => list.map((item, i) => i === position ? { ...item, [kind]: event.target.value } : item))} />)}
                          <button type="button" className={secondary} aria-label={`Remove ${name} window ${position + 1}`}
                            onClick={() => updateHours(index, (list) => list.filter((_, i) => i !== position))}>Remove</button>
                        </div>
                      ))}
                      <button type="button" className={secondary} disabled={intervals.length >= 8}
                        onClick={() => updateHours(index, (list) => [...list, { start: '09:00', end: '17:00' }])}>Add hours</button>
                    </div>
                  );
                })}
              </div>
              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-semibold">Department capacity overrides</summary>
                <label className="mt-3 block text-sm">Capacity overrides (JSON)
                  <textarea className={fields} name="departmentCapacities" value={form.departmentCapacities} onChange={change} rows={4} />
                </label>
              </details>
              {editing?.rekhaEligible !== false && <label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="rekhaEnabled" checked={form.rekhaEnabled} onChange={change} />Enable Rekha booking</label>}
              {feedback?.error && <p role="alert" className="text-sm text-rose-800">{feedback.text}</p>}
              <button className={primary} disabled={!!busy}><Save size={17} />{busy === 'form' ? 'Saving…' : 'Save hospital'}</button>
            </fieldset>
          </form>
        )}
      </main>
    </div>
  );
}
