export const E164 = /^\+[1-9]\d{1,14}$/;

// Legacy forms accept ten local digits. Mapping is opt-in, never inferred from
// a caller-supplied country or guessed from the patient's medical profile.
export function canonicalPhone(phone, countryCode = process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE) {
  if (typeof phone === 'string' && E164.test(phone)) return phone;
  if (typeof phone === 'string' && /^\d{10}$/.test(phone) && /^[1-9]\d{0,2}$/.test(countryCode || '')) {
    const canonical = `+${countryCode}${phone}`;
    if (E164.test(canonical)) return canonical;
  }
  throw new Error('Phone identity needs E.164 or an explicitly configured AUTH_LEGACY_PHONE_COUNTRY_CODE for legacy ten-digit numbers');
}
