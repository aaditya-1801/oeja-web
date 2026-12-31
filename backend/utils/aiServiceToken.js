import jwt from 'jsonwebtoken';

// Tokens that authorize an external AI worker to fetch one run's input and post its result.
// They use their own signing secret, issuer, audience and purpose so a user-session token can
// never be accepted here, and an AI token can never be accepted as a user session.
const ISSUER = 'oeja-scan-dispatcher';
const AUDIENCE = 'oeja-ai-service';
const PURPOSE = 'ai-run';
const DEV_SECRET = 'oeja-dev-only-ai-service-token-secret-not-for-production';

function secret() {
  const configured = process.env.AI_SERVICE_TOKEN_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.APP_ENV === 'production' || process.env.NODE_ENV === 'production') {
    throw new Error('AI_SERVICE_TOKEN_SECRET (at least 32 characters) is required in production.');
  }
  return DEV_SECRET;
}

export function signAiServiceToken({ serviceCode, runId, caseNo }) {
  return jwt.sign(
    { serviceCode, runId, caseNo, purpose: PURPOSE },
    secret(),
    { algorithm: 'HS256', issuer: ISSUER, audience: AUDIENCE, expiresIn: '1h' },
  );
}

/** Returns the verified claims, or throws if the token is invalid, expired or not an AI run token. */
export function verifyAiServiceToken(token) {
  const claims = jwt.verify(token, secret(), { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (claims.purpose !== PURPOSE || !claims.runId || !claims.serviceCode) {
    throw new Error('Not an AI run token');
  }
  return claims;
}
