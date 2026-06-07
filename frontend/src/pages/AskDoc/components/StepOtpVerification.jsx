import { Loader2 } from 'lucide-react';

const StepOtpVerification = ({
  otpDigits,
  loading,
  normalizedPhone,
  otpRefs,
  onPaste,
  onChange,
  onKeyDown,
  onSubmit,
  onResend,
}) => (
  <form onSubmit={onSubmit} className="space-y-6">
    <p className="text-sm text-slate-600">
      Enter the 6-digit OTP sent to <span className="font-bold text-slate-900">{normalizedPhone}</span>
    </p>

    <div className="flex items-center justify-between gap-2 sm:gap-3" onPaste={onPaste}>
      {otpDigits.map((digit, index) => (
        <input
          key={`otp-${index}`}
          ref={(element) => {
            otpRefs.current[index] = element;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={digit}
          onChange={(event) => onChange(index, event.target.value)}
          onKeyDown={(event) => onKeyDown(index, event)}
          className="h-12 w-12 sm:h-14 sm:w-14 text-center text-lg font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          autoFocus={index === 0}
        />
      ))}
    </div>

    <div className="flex flex-col sm:flex-row gap-3">
      <button
        type="submit"
        disabled={loading.verifyOtp}
        className="flex-1 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 py-3 text-white font-bold disabled:opacity-70 disabled:cursor-not-allowed"
        style={{ background: 'linear-gradient(135deg, #0047abd0, #0c205bd5)' }}
      >
        {loading.verifyOtp ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Verifying...
          </span>
        ) : (
          'Verify OTP'
        )}
      </button>

      <button
        type="button"
        onClick={onResend}
        disabled={loading.resendOtp}
        className="flex-1 rounded-xl border border-slate-300 bg-white py-3 text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-70 disabled:cursor-not-allowed"
        
      >
        {loading.resendOtp ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Resending...
          </span>
        ) : (
          'Resend OTP'
        )}
      </button>
    </div>
  </form>
);

export default StepOtpVerification;
