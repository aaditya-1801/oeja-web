// Request paths are logged for operations and security monitoring. Several routes carry a time-limited
// file or share credential in the path, and query strings can carry tokens, so logs only ever receive
// the output of safeLogPath(): no query string, no fragment and no credential segments.

const CREDENTIAL_ROUTES = [
  [/^(\/api\/scan\/storage\/file\/)[^/]+/i, '$1[redacted]'],
  [/^(\/api\/scan\/checkout\/)[^/]+(?:\/[^/]+){0,2}/i, '$1[redacted]'],
  [/^(\/api\/askdoc\/checkout\/callback)\/?.*/i, '$1'],
  [/^(\/api\/share\/)[^/]+/i, '$1[redacted]'],
  [/^(\/api\/vault\/local-object\/)[^/]+/i, '$1[redacted]'],
  [/^(\/api\/rekha\/private-documents\/)[^/]+/i, '$1[redacted]'],
];

// Anything else that looks like a bearer secret: JWT-shaped, or a long opaque run. Mongo ObjectIds (24 hex)
// and UUIDs (36 characters) stay readable because they are identifiers, not credentials.
const looksLikeSecret = (segment) =>
  /^[\w-]+\.[\w-]+\.[\w-]+$/.test(segment) && segment.length > 40
  || (segment.length >= 40 && /^[A-Za-z0-9_~+=-]+$/.test(segment));

export function safeLogPath(url) {
  let path = String(url ?? '').split(/[?#]/, 1)[0];
  for (const [pattern, replacement] of CREDENTIAL_ROUTES) {
    if (pattern.test(path)) return path.replace(pattern, replacement).replace(/[\r\n]/g, '');
  }
  path = path.split('/').map((segment) => (looksLikeSecret(segment) ? '[redacted]' : segment)).join('/');
  return path.replace(/[\r\n]/g, '');
}

/** Accepts a caller-supplied request ID only when it is a plain token, so it cannot forge log lines. */
export function acceptRequestId(value, fallback) {
  return typeof value === 'string' && /^[\w-]{8,64}$/.test(value) ? value : fallback;
}
