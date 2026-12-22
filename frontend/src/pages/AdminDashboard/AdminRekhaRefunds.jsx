import { useLiveRevision } from '../../services/useLiveRevision';
import { useEffect, useState } from 'react';
import Sidebar from '../../components/common/Sidebar';
import { getAdminRekhaRefunds } from '../../services/rekha.service';

const rupees = (paise) => Number.isSafeInteger(paise) ? `₹${(paise / 100).toFixed(2)}` : '—';
const label = (value) => (value || 'unknown').replaceAll('_', ' ');

export default function AdminRekhaRefunds() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const liveRevision = useLiveRevision('rekha');
  useEffect(() => {
    getAdminRekhaRefunds().then(({ data }) => setRefunds(data.refunds || []))
      .catch((requestError) => setError(requestError.response?.data?.message || 'Could not load Rekha refunds.'))
      .finally(() => setLoading(false));
  }, [liveRevision]);

  return <div className="flex min-h-screen bg-slate-50"><Sidebar /><main className="mx-auto w-full max-w-6xl flex-1 p-6 md:p-10">
    <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">Oeja Rekha</p>
    <h1 className="mt-1 text-3xl font-bold text-slate-900">Refund operations</h1>
    <p className="mt-2 text-slate-600">Provider submission is tracked separately from authoritative refund completion.</p>
    {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {loading ? <p className="mt-6">Loading refunds…</p> : refunds.length ? <div className="mt-6 space-y-4">
      {refunds.map((refund) => <article key={refund._id} className="rounded-2xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-bold">{refund.booking?.hospital?.name || 'Hospital'} · {refund.booking?.date || 'Booking'}</h2>
            <p className="mt-1 text-sm capitalize text-slate-600">{label(refund.reason)} · {label(refund.state)}</p>
          </div>
          <strong className="text-lg">{rupees(refund.amountPaise)} INR</strong>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-slate-500">Provider state</dt><dd className="font-medium">{refund.providerRefundStatus || 'Not confirmed'}</dd></div>
          <div><dt className="text-slate-500">Refund ID</dt><dd className="break-all font-mono text-xs">{refund.providerRefundId || '—'}</dd></div>
          <div><dt className="text-slate-500">Captured / refunded</dt><dd>{rupees(refund.payment?.capturedAmountPaise)} / {rupees(refund.payment?.refundedAmountPaise)}</dd></div>
          <div><dt className="text-slate-500">Attempts / next check</dt><dd>{refund.attempts || 0} · {refund.nextAttemptAt ? new Date(refund.nextAttemptAt).toLocaleString() : '—'}</dd></div>
        </dl>
        {refund.lastFailureCode && <p className="mt-3 text-sm text-amber-800">Operations code: {refund.lastFailureCode}</p>}
        {refund.auditEvents?.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-blue-800">Audit history ({refund.auditEvents.length})</summary>
          <ol className="mt-3 space-y-2 border-l border-slate-200 pl-4 text-xs text-slate-600">{refund.auditEvents.map((event) => <li key={event._id}>
            <strong className="capitalize text-slate-800">{label(event.action)}</strong> · {new Date(event.occurredAt).toLocaleString()} · attempt {event.attempt}{event.outcomeCode ? ` · ${event.outcomeCode}` : ''}
          </li>)}</ol>
        </details>}
      </article>)}
    </div> : <p className="mt-6 rounded-xl border bg-white p-6 text-slate-600">No Rekha refund operations have been queued.</p>}
  </main></div>;
}
