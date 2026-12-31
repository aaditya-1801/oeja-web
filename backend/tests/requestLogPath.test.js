import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptRequestId, safeLogPath } from '../utils/requestLogPath.js';

test('credential-bearing routes are logged without their credential', () => {
  const secret = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1rwW1gFWFOEjXk';
  const cases = [
    [`/api/scan/storage/file/${secret}`, '/api/scan/storage/file/[redacted]'],
    ['/api/scan/checkout/64b7e1f2a1b2c3d4e5f60718/1767225600/abcdef0123456789?x=1', '/api/scan/checkout/[redacted]'],
    ['/api/askdoc/checkout/callback?razorpay_signature=abc&id=1', '/api/askdoc/checkout/callback'],
    ['/api/share/abc123token/records/64b7e1f2a1b2c3d4e5f60718/download', '/api/share/[redacted]/records/64b7e1f2a1b2c3d4e5f60718/download'],
    [`/api/vault/local-object/${secret}`, '/api/vault/local-object/[redacted]'],
    ['/api/rekha/private-documents/sometoken', '/api/rekha/private-documents/[redacted]'],
  ];
  for (const [input, expected] of cases) assert.equal(safeLogPath(input), expected, input);
});

test('query strings and fragments are always dropped, and ordinary identifiers stay readable', () => {
  assert.equal(safeLogPath('/api/appointments/64b7e1f2a1b2c3d4e5f60718?token=abc#frag'), '/api/appointments/64b7e1f2a1b2c3d4e5f60718');
  assert.equal(safeLogPath('/api/lab-reports/patient/64b7e1f2a1b2c3d4e5f60718'), '/api/lab-reports/patient/64b7e1f2a1b2c3d4e5f60718');
  assert.equal(safeLogPath('/api/x/123e4567-e89b-12d3-a456-426614174000'), '/api/x/123e4567-e89b-12d3-a456-426614174000');
});

test('unknown routes with long opaque segments are redacted, and log injection is neutralised', () => {
  const long = 'a'.repeat(48);
  assert.equal(safeLogPath(`/api/new/${long}/files`), '/api/new/[redacted]/files');
  assert.doesNotMatch(safeLogPath('/api/a\r\nINJECTED'), /[\r\n]/);
  assert.equal(safeLogPath(undefined), '');
});

test('request IDs are accepted only when they are plain tokens', () => {
  assert.equal(acceptRequestId('abc-12345678', 'fallback'), 'abc-12345678');
  assert.equal(acceptRequestId('bad id with spaces', 'fallback'), 'fallback');
  assert.equal(acceptRequestId('x', 'fallback'), 'fallback');
  assert.equal(acceptRequestId(['a'], 'fallback'), 'fallback');
});
