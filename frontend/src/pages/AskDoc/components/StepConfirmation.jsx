import { CheckCircle2, Video } from 'lucide-react';
import { Link } from 'react-router-dom';

const StepConfirmation = ({ consultation }) => (
  <div className="space-y-5">
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <p className="text-emerald-800 font-bold flex items-center gap-2">
        <CheckCircle2 className="w-5 h-5" /> Consultation Confirmed
      </p>
      <p className="text-sm text-emerald-700 mt-2">
        {consultation?.doctor?.name || 'Doctor'} ({consultation?.doctor?.specialization || 'Specialist'}) is ready.
      </p>
    </div>

    <a
      href={consultation?.meetingLink}
      target="_blank"
      rel="noreferrer"
      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 py-3 text-white font-bold shadow-lg shadow-indigo-200"
      style={{ background: 'linear-gradient(135deg, #0047abd0, #0c205bd5)' }}
    >
      <Video className="w-4 h-4" /> Join Consultation
    </a>

    {consultation?.password ? (
      <p className="text-sm text-slate-700">
        Meeting Password: <span className="font-bold">{consultation.password}</span>
      </p>
    ) : null}

    <p className="text-sm text-slate-600">
      The consultation link has also been sent to your mobile number.
    </p>

    <Link to="/" className="inline-flex text-sm font-bold text-indigo-700 hover:text-indigo-800">
      Return to Home
    </Link>
  </div>
);

export default StepConfirmation;
