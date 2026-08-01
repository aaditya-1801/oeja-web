import { Loader2, Star } from 'lucide-react';

const StepDoctorSelection = ({ loading, doctors, consultationFee, onSelect }) => {
  if (loading.doctors) {
    return (
      <div className="py-12 flex items-center justify-center text-slate-600 gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Loading available doctors...
      </div>
    );
  }

  if (!doctors.length) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-slate-600">
        No doctors available right now, please try again shortly.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {doctors.map((doctor) => {
        const isSelecting = loading.selectingDoctorId === doctor._id;

        return (
          <article key={doctor._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900">Dr. {doctor.name}</h3>
            <p className="text-sm text-cyan-700 font-semibold mt-1">{doctor.specialization || 'General Physician'}</p>

            <div className="mt-4 space-y-1 text-sm text-slate-600">
              <p>Experience: {doctor.experienceYears || 0} years</p>
              <p>Consultation Fee: Rs. {doctor.consultationFee ?? consultationFee}</p>
              <p className="flex items-center gap-1">
                <Star className="w-4 h-4 text-amber-500" />
                Average Rating: {Number(doctor.averageRating || 0).toFixed(1)}
              </p>
            </div>

            <p className="mt-3 text-sm text-slate-600 line-clamp-3">
              {doctor.bio || 'Experienced healthcare specialist available for immediate consultation.'}
            </p>

            <button
              type="button"
              onClick={() => onSelect(doctor._id)}
              disabled={Boolean(loading.selectingDoctorId)}
              className="mt-5 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 py-2.5 text-white font-bold disabled:opacity-70 disabled:cursor-not-allowed"
              style={{ background: 'linear-gradient(135deg, #0047abd0, #0c205bd5)' }}
            >
              {isSelecting ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Connecting...
                </span>
              ) : (
                'Consult Now'
              )}
            </button>
          </article>
        );
      })}
    </div>
  );
};

export default StepDoctorSelection;
