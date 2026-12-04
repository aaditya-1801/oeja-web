//  pure helpers for ABHA input normalisation and identity matching.
// Kept free of DB / Redis / network so they can be unit-tested.

const ABHA_NUMBER_RE = /^\d{2}-?\d{4}-?\d{4}-?\d{4}$/;
const ABHA_ADDRESS_RE = /^[a-z0-9][a-z0-9._]{2,31}@(sbx|abdm)$/i;

export const isAbhaNumber = (value = '') => ABHA_NUMBER_RE.test(String(value).trim());
export const isAbhaAddress = (value = '') => ABHA_ADDRESS_RE.test(String(value).trim());

/** "91123456789012" or "91-1234-5678-9012" -> "91-1234-5678-9012" */
export const formatAbhaNumber = (value = '') => {
  const digits = String(value).replace(/\D/g, '');
  if (digits.length !== 14) return '';
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10)}`;
};

export const normalizeAbhaAddress = (value = '') => String(value).trim().toLowerCase();

export const maskAbhaNumber = (value = '') => {
  const formatted = formatAbhaNumber(value);
  return formatted ? `XX-XXXX-XXXX-${formatted.slice(-4)}` : '';
};

export const maskAbhaAddress = (value = '') => {
  const [user, domain] = String(value).split('@');
  if (!user || !domain) return '';
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(user.length - 2, 3))}@${domain}`;
};

const nameTokens = (value = '') =>
  String(value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/**
 * Name match: the first names must be equal, and every word of the shorter
 * name must appear in the longer one. This allows a middle name on one side
 * ("Ravi Kumar Sharma" vs "Ravi Sharma") but rejects different people.
 * [ASSUMPTION – confirm with Tech Lead] No fuzzy / spelling-tolerant matching.
 */
export const matchName = ({ firstName, lastName }, abhaName) => {
  const oeja = nameTokens(`${firstName || ''} ${lastName || ''}`);
  const abha = nameTokens(abhaName);
  if (!oeja.length || !abha.length) return false;
  if (oeja[0] !== abha[0]) return false;
  const [shorter, longer] = oeja.length <= abha.length ? [oeja, abha] : [abha, oeja];
  return shorter.every((token) => longer.includes(token));
};

/** Year of a stored date of birth, read in India time (DOBs are saved as IST midnight). */
export const birthYearIST = (date) => {
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(d));
};

export const matchYearOfBirth = (dateOfBirth, abhaYearOfBirth) => {
  const year = birthYearIST(dateOfBirth);
  const abhaYear = Number(abhaYearOfBirth);
  return Boolean(year && abhaYear && year === abhaYear);
};
