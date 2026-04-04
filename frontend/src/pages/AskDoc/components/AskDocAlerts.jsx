import { AlertCircle, ShieldCheck } from 'lucide-react';

const AskDocAlerts = ({ error, success }) => (
  <>
    {error ? (
      <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700 text-sm flex items-start gap-2">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
      </div>
    ) : null}

    {success ? (
      <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-700 text-sm flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" /> {success}
      </div>
    ) : null}
  </>
);

export default AskDocAlerts;
