import { useLiveRevision } from '../../services/useLiveRevision';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Sidebar from '../../components/common/Sidebar';
import {
  downloadDoctorPatientVaultRecord,
  getDoctorPatientVaultRecords,
} from '../../services/vault.service';

export default function DoctorVaultRecords() {
  const { patientId } = useParams();
  const [data, setData] = useState({ records: [], scope: [], reason: '', expiresAt: null });
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState('');
  const [error, setError] = useState('');

  const liveRevision = useLiveRevision('records');
  useEffect(() => {
    let mounted = true;
    getDoctorPatientVaultRecords(patientId)
      .then((result) => {
        if (mounted) setData(result);
      })
      .catch((e) => {
        if (mounted) setError(e.response?.data?.message || 'Unable to load patient Vault.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [patientId, liveRevision]);

  const handleOpenRecord = async (recordId, inline = false) => {
    try {
      setOpeningId(recordId);
      setError('');
      const res = await downloadDoctorPatientVaultRecord(patientId, recordId, { inline });
      window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to generate 5-minute file link.');
    } finally {
      setOpeningId('');
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-64px)] bg-[#f3f8ff]">
      <Sidebar />
      <main className="mx-auto w-full max-w-6xl p-5 md:p-8">
        <Link to="/doctor/patients" className="text-sm font-semibold text-blue-700">
          ← Back to My Patients
        </Link>
        <h1 className="mt-4 text-3xl font-bold text-[#10265f]">Patient Health Vault</h1>
        <p className="mt-2 text-sm text-slate-600">
          Only records covered by your active patient-approved grant are shown. File links expire
          after 5 minutes and every file open is logged in the patient&apos;s audit trail.
        </p>

        {loading ? (
          <p className="mt-8 text-slate-500">Loading records…</p>
        ) : error ? (
          <div className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">{error}</div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-[#cfe0f3] bg-white p-4 text-sm">
              <span>
                Approved scope: <b>{(data.scope || []).join(', ')}</b>
              </span>
              {data.reason && (
                <span className="text-slate-600">
                  Reason: <b>{data.reason}</b>
                </span>
              )}
              {data.expiresAt && (
                <span className="text-slate-500">
                  Expires: {new Date(data.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>

            <div className="mt-5 space-y-3">
              {data.records?.length ? (
                data.records.map((record) => {
                  const labVals = record.extractedValues?.values || [];
                  return (
                    <article
                      key={record._id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="font-semibold text-[#10265f]">
                            {record.title || record.type}
                          </h2>
                          <p className="text-xs text-slate-500">
                            Type: {record.type} · Source: {record.source || '—'} ·{' '}
                            {new Date(record.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={openingId === record._id}
                            onClick={() => handleOpenRecord(record._id, true)}
                            className="rounded-lg border border-[#0047ab] px-3 py-2 text-xs font-semibold text-[#0047ab] hover:bg-blue-50 disabled:opacity-60"
                          >
                            {openingId === record._id ? 'Signing…' : 'Preview (5 min)'}
                          </button>
                          <button
                            type="button"
                            disabled={openingId === record._id}
                            onClick={() => handleOpenRecord(record._id, false)}
                            className="rounded-lg bg-[#0047ab] px-4 py-2 text-xs font-semibold text-white hover:bg-[#003a8c] disabled:opacity-60"
                          >
                            Download (5 min)
                          </button>
                        </div>
                      </div>

                      {labVals.length > 0 && (
                        <div className="mt-3 rounded-lg bg-[#f8fbff] p-3">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Extracted Lab Values (OCR)
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {labVals.map((v) => (
                              <span
                                key={v.key}
                                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                                  v.flag === 'high' || v.flag === 'low'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {v.name}: {v.value} {v.unit} ({v.flag})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              ) : (
                <p className="rounded-xl bg-white p-6 text-slate-500">
                  No Vault records available in your approved scope.
                </p>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
