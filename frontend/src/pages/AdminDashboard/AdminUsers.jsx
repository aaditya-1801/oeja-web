import { useLiveRevision } from '../../services/useLiveRevision';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Users } from 'lucide-react';
import Sidebar from '../../components/common/Sidebar';
import api from '../../services/api';

const field = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900';
const button = 'inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 disabled:opacity-50';
const primary = 'inline-flex min-h-10 items-center justify-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50';
const initialFilter = { search: '', role: '', access: '', page: 1 };

function UserPermissions({ user, labels, onSave }) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const original = user.helper?.services ?? [];
  const services = draft?.services ?? original;
  const changed = services.length !== original.length || services.some((service) => !original.includes(service));

  async function save(kind) {
    if (busy) return;
    setBusy(kind);
    setMessage('');
    setError('');
    try {
      if (kind === 'access') {
        const { data } = await api.put(`/admin/users/${user.id}/access`, { active: !user.active, expectedActive: user.active });
        onSave(user.id, (current) => ({ ...current, ...data.user }));
        setConfirm(false);
        setMessage(data.user.active ? 'Sign-in access restored.' : 'Sign-in access suspended.');
      } else {
        const { data } = await api.put(`/admin/rekha-helpers/${user.helper.id}/services`, { approvedServices: services, expectedApprovedServices: draft?.expected ?? original });
        const approved = data.helper.approvedServices;
        onSave(user.id, (current) => ({ ...current, helper: { ...current.helper, services: approved } }));
        setDraft(null);
        setMessage('Rekha service permissions saved.');
      }
    } catch (failure) {
      setError(failure.response?.data?.message || 'Could not save permissions. Please try again.');
    } finally {
      setBusy('');
    }
  }

  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="break-words font-bold text-slate-900">{user.name || user.partner?.name || 'Unnamed account'}</h2>
          <p className="break-words text-sm text-slate-600">{[user.email, user.phone].filter(Boolean).join(' · ')}</p>
          {user.partner?.name && user.partner.name !== user.name && <p className="text-sm text-slate-600">{user.partner.name} · {user.partner.type}</p>}
          {user.doctor?.specialty && <p className="text-sm text-slate-600">{user.doctor.specialty}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{user.role === 'Helper' ? 'Rekha worker' : user.role}</span>
          <span className={`rounded-full px-3 py-1 text-sm font-semibold ${user.active ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{user.active ? 'Active' : 'Suspended'}</span>
          <button type="button" className={button} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Close access' : 'Manage access'}
          </button>
        </div>
      </div>
      {expanded && (
        <div className="space-y-4 border-t border-slate-100 bg-slate-50 px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">Account sign-in</h3>
              <p className="text-sm text-slate-600">{user.canChangeAccess ? 'Suspension blocks access to the app. Verification status is preserved.' : 'Administrator access is managed separately.'}</p>
            </div>
            {user.canChangeAccess && !confirm && <button type="button" className={button} disabled={!!busy} onClick={() => setConfirm(true)}>{user.active ? 'Suspend sign-in' : 'Restore sign-in'}</button>}
          </div>
          {confirm && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
              <p className="mr-auto text-sm text-slate-700">{user.active ? 'Suspend' : 'Restore'} sign-in for {user.name || 'this account'}?</p>
              <button type="button" className={button} disabled={!!busy} onClick={() => setConfirm(false)}>Cancel</button>
              <button type="button" className={primary} disabled={!!busy} onClick={() => void save('access')}>{busy === 'access' ? 'Saving…' : 'Confirm'}</button>
            </div>
          )}
          {user.role === 'Helper' && (
            <fieldset className="space-y-3 border-t border-slate-200 pt-3" disabled={!!busy}>
              <legend className="pt-2 font-semibold text-slate-900">Rekha service permissions</legend>
              {user.helper?.verification === 'Approved' ? (
                <>
                  <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
                    {Object.entries(labels).map(([code, label]) => (
                      <label key={code} className="flex min-h-10 items-center gap-2 text-sm text-slate-800">
                        <input type="checkbox" checked={services.includes(code)} onChange={() => setDraft({
                          expected: draft?.expected ?? original,
                          services: services.includes(code) ? services.filter((item) => item !== code) : [...services, code],
                        })} />{label}
                      </label>
                    ))}
                  </div>
                  {changed && !services.length && <p className="text-sm text-slate-600">Saving will remove eligibility for all new Rekha offers.</p>}
                  <button type="button" className={primary} disabled={!changed || !!busy} onClick={() => void save('services')}>{busy === 'services' ? 'Saving…' : 'Save service permissions'}</button>
                </>
              ) : <Link to="/admin/rekha-helpers" className="text-sm font-semibold text-blue-700">Review worker verification · {user.helper?.verification || 'Profile unavailable'}</Link>}
            </fieldset>
          )}
          {user.partner && ['Hospital', 'Clinic'].includes(user.partner.type) && <Link to={`/admin/rekha-hospitals?partner=${encodeURIComponent(user.partner.id)}`} className="text-sm font-semibold text-blue-700">Manage this partner’s hospital booking access</Link>}
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          {draft && <button type="button" className={button} disabled={!!busy} onClick={() => { setDraft(null); setError(''); }}>Discard service edits</button>}
          {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
        </div>
      )}
    </article>
  );
}

export default function AdminUsers() {
  const [filter, setFilter] = useState(initialFilter);
  const [input, setInput] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showingKey, setShowingKey] = useState('');
  const requestKey = JSON.stringify(filter);

  const liveRevision = useLiveRevision('helpers partner doctors account');
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError('');
    api.get('/admin/users', { params: Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== '')), signal: abort.signal })
      .then(({ data: result }) => { setData(result); setShowingKey(requestKey); })
      .catch((failure) => { if (!abort.signal.aborted) setError(failure.response?.data?.message || 'Could not load approved users.'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [filter, refresh, requestKey, liveRevision]);

  const changeFilter = (change) => setFilter((value) => ({ ...value, ...change, page: 1 }));
  const update = (id, apply) => {
    setData((value) => ({ ...value, users: value.users.map((user) => user.id === id ? apply(user) : user) }));
    if (filter.access) setRefresh((value) => value + 1);
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />
      <main className="mx-auto w-full min-w-0 max-w-6xl space-y-5 p-4 sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-blue-700"><Users size={22} /><h1 className="text-3xl font-bold text-slate-900">Approved users</h1></div>
            <p className="mt-2 text-sm text-slate-600">Find accounts by role and manage sign-in or Rekha service permissions.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
            <Link to="/admin/rekha-hospitals" className={button}>Manage Rekha hospitals</Link>
          </div>
        </header>
        <form className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); changeFilter({ search: input.trim() }); }}>
          <label className="space-y-1 text-sm font-medium text-slate-700">Search accounts<input className={field} value={input} onChange={(event) => setInput(event.target.value)} maxLength={100} placeholder="Name, email or phone" /></label>
          <label className="space-y-1 text-sm font-medium text-slate-700">Role<select aria-label="Role" className={field} value={filter.role} onChange={(event) => changeFilter({ role: event.target.value })}><option value="">All roles</option>{data?.roles.map((role) => <option key={role}>{role}</option>)}</select></label>
          <label className="space-y-1 text-sm font-medium text-slate-700">Sign-in access<select aria-label="Sign-in access" className={field} value={filter.access} onChange={(event) => changeFilter({ access: event.target.value })}><option value="">Any access</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
          <button className={`${primary} self-end`}><Search size={16} className="mr-1" />Search</button>
        </form>
        {loading && <p role="status" className="text-sm text-slate-600">Loading accounts…</p>}
        {error && <div role="alert" className="flex items-center gap-3 text-sm text-rose-800">{error}<button className={button} type="button" onClick={() => setRefresh((value) => value + 1)}>Retry</button></div>}
        {data && showingKey === requestKey && (
          <section className="space-y-3" aria-label="Approved accounts" aria-busy={loading}>
            <p className="text-sm text-slate-600">{data.total} matching {data.total === 1 ? 'account' : 'accounts'}</p>
            {!data.users.length && <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-700">No accounts match these filters.</p>}
            {data.users.map((user) => <UserPermissions key={user.id} user={user} labels={data.rekhaServices} onSave={update} />)}
            {(filter.page > 1 || data.hasMore) && <div className="flex items-center justify-between gap-3">
              <button type="button" className={button} disabled={filter.page === 1 || loading} onClick={() => setFilter((value) => ({ ...value, page: value.page - 1 }))}>Previous</button>
              <span className="text-sm text-slate-600">Page {filter.page}</span>
              <button type="button" className={button} disabled={!data.hasMore || loading} onClick={() => setFilter((value) => ({ ...value, page: value.page + 1 }))}>Next</button>
            </div>}
          </section>
        )}
      </main>
    </div>
  );
}
