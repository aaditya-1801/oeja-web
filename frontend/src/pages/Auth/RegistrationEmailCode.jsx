export function RegistrationEmailCode({ verification, disabled, className }) {
  if (!verification.awaitingCode) return null;
  return (
    <div style={{ margin: '16px 0' }}>
      <label style={{ display: 'block', marginBottom: 8 }}>
        Enter the 6-digit verification code sent to {verification.address}
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          disabled={disabled}
          value={verification.otp}
          onChange={event => verification.setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
          className={className}
        />
      </label>
      <button type="button" disabled={disabled} onClick={verification.reset}>Use a new code</button>
    </div>
  );
}
