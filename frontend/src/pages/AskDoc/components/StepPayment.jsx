import { Loader2 } from 'lucide-react';

const StepPayment = ({ consultationFee, loadingPayment, orderId, onPay }) => (
  <div className="space-y-5">
    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5">
      <h3 className="text-lg font-bold text-slate-900 mb-2">Instant Consultation Fee</h3>
      <p className="text-slate-600 text-sm mb-4">Secure your consultation before doctor assignment.</p>
      <div className="flex items-center justify-between text-slate-700">
        <span>Consultation Amount</span>
        <span className="text-xl font-bold text-indigo-700">Rs. {consultationFee}</span>
      </div>
    </div>

    <button
      type="button"
      onClick={onPay}
      disabled={loadingPayment}
      className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 py-3 text-white font-bold shadow-lg shadow-indigo-200 disabled:opacity-70 disabled:cursor-not-allowed"
      style={{ background: 'linear-gradient(135deg, #0047abd0, #0c205bd5)' }}
    >
      {loadingPayment ? (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Processing payment...
        </span>
      ) : (
        'Pay & Continue'
      )}
    </button>

    {orderId ? <p className="text-xs text-slate-500 break-all">Order Reference: {orderId}</p> : null}
  </div>
);

export default StepPayment;
