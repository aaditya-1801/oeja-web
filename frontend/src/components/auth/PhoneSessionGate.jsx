import { useEffect, useState } from 'react';
import { hasPhoneSession, refreshPhoneSession } from '../../services/phoneSession';
import { Loader2 } from 'lucide-react';

export default function PhoneSessionGate({ children }) {
  const [ready, setReady] = useState(() => !hasPhoneSession());
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (ready) return;
    let mounted = true;
    refreshPhoneSession().then(() => { if (mounted) setReady(true); }).catch(() => {
      if (!mounted) return;
      if (!hasPhoneSession()) setReady(true);
      else setError(true);
    });
    return () => { mounted = false; };
  }, [ready, attempt]);
  if (ready) return children;
  return <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
    <div className="max-w-sm text-center" role="status">
      {error ? <>
        <h1 className="text-3xl text-slate-900">We couldn’t reconnect</h1>
        <p className="my-4 text-slate-600">Check your connection and try restoring your session again.</p>
        <button className="rounded-xl bg-blue-800 px-6 py-3 text-white" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Try again</button>
      </> : <><Loader2 className="mx-auto mb-4 animate-spin text-blue-800" aria-hidden="true" /><p>Restoring your secure session…</p></>}
    </div>
  </div>;
}
