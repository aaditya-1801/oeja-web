import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import { getDoctorPatientVaultRecords } from '../../services/vault.service';

export default function DoctorVaultRecords() {
  const { patientId } = useParams();
  const [data, setData] = useState({ records: [], scope: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    getDoctorPatientVaultRecords(patientId).then((result) => { if (mounted) setData(result); })
      .catch((e) => { if (mounted) setError(e.response?.data?.message || 'Unable to load patient Vault.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [patientId]);
  return <div className="flex min-h-[calc(100vh-64px)] bg-[#f3f8ff]"><Sidebar /><main className="mx-auto w-full max-w-6xl p-5 md:p-8">
    <Link to="/doctor/patients" className="text-sm font-semibold text-blue-700">← Back to My Patients</Link><h1 className="mt-4 text-3xl font-bold text-[#10265f]">Patient Health Vault</h1><p className="mt-2 text-sm text-slate-600">Only records covered by your active patient-approved grant are shown. File links expire after 5 minutes.</p>
    {loading ? <p className="mt-8">Loading records…</p> : error ? <div className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">{error}</div> : <><p className="mt-5 text-sm">Approved scope: <b>{data.scope.join(', ')}</b></p><div className="mt-5 space-y-3">{data.records.length ? data.records.map((record) => <article key={record._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"><div><h2 className="font-semibold">{record.type}</h2><p className="text-xs text-slate-500">Source: {record.source || '—'} · {new Date(record.createdAt).toLocaleDateString()}</p></div><a href={record.downloadUrl} target="_blank" rel="noreferrer" className="rounded-lg bg-[#0047ab] px-4 py-2 text-sm font-semibold text-white">Open record</a></article>) : <p className="rounded-xl bg-white p-6 text-slate-500">No Vault records available in your approved scope.</p>}</div></>}
  </main></div>;
}
