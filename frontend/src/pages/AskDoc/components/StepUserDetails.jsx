import { Loader2, Phone, User } from 'lucide-react';
import { normalizePhone } from '../askdoc.constants';

const StepUserDetails = ({ form, loadingInit, onSubmit, onFieldChange }) => (
  <form onSubmit={onSubmit} className="space-y-5">
    <div>
      <label htmlFor="name" className="block text-sm font-bold text-slate-700 mb-2">
        Full Name
      </label>
      <div className="relative">
        <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          id="name"
          type="text"
          value={form.name}
          onChange={(event) => onFieldChange('name', event.target.value)}
          placeholder="Enter your full name"
          className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          autoComplete="name"
        />
      </div>
    </div>

    <div>
      <label htmlFor="phone" className="block text-sm font-bold text-slate-700 mb-2">
        Mobile Number
      </label>
      <div className="relative">
        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          id="phone"
          type="tel"
          value={form.phone}
          onChange={(event) => onFieldChange('phone', normalizePhone(event.target.value))}
          placeholder="10-digit number"
          className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          autoComplete="tel"
          inputMode="numeric"
        />
      </div>
    </div>

    <div>
      <label htmlFor="symptoms" className="block text-sm font-bold text-slate-700 mb-2">
        Symptoms
      </label>
      <textarea
        id="symptoms"
        rows={4}
        value={form.symptoms}
        onChange={(event) => onFieldChange('symptoms', event.target.value)}
        placeholder="Describe your symptoms briefly"
        className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
    </div>

    <button
      type="submit"
      disabled={loadingInit}
      className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 py-3 text-white font-bold shadow-lg shadow-indigo-200 disabled:opacity-70 disabled:cursor-not-allowed"
      style={{ background: 'linear-gradient(135deg, #0047abd0, #0c205bd5)' }}
    >
      {loadingInit ? (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Sending OTP...
        </span>
      ) : (
        'Get OTP'
      )}
    </button>
  </form>
);

export default StepUserDetails;
