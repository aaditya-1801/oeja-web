import { Loader2 } from 'lucide-react';

const StepPayment = ({
  consultationFee,
  isPaymentTestMode = false,
  loadingPayment,
  orderId,
  onPay,
}) => (
  <div className="space-y-5">
    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5">
      <h3 className="text-lg font-bold text-slate-900 mb-2">Instant Consultation Fee</h3>
      <p className="text-slate-600 text-sm mb-4">
        {isPaymentTestMode
          ? 'Development mode is active: Razorpay checkout is bypassed so you can test AskDoc without payment credentials.'
          : 'Secure your consultation before doctor assignment.'}
      </p>
      <div className="flex items-center justify-between text-slate-700">
        <span>Consultation Amount</span>
        <span className="text-xl font-bold text-indigo-700">
          {isPaymentTestMode ? 'Rs. 0 (Dev Bypass)' : `Rs. ${consultationFee}`}
        </span>
      </div>
    </div>

    {isPaymentTestMode ? (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
        Dev Mode Active: Razorpay payment is bypassed for AskDoc services. Set{' '}
        <code className="font-mono">VITE_ASKDOC_PAYMENT_TEST_MODE=false</code> to enforce live/test Razorpay checkout in dev.
      </div>
    ) : null}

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
      ) : isPaymentTestMode ? (
        'Continue Without Payment (Dev Bypass)'
      ) : (
        'Pay & Continue'
      )}
    </button>

    {orderId ? <p className="text-xs text-slate-500 break-all">Order Reference: {orderId}</p> : null}
  </div>
);

export default StepPayment;
