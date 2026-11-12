import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { createAuthRateLimit, getAuthRateLimitKey } from '../middleware/rateLimit.middleware.js';

const startServer = async (app) => {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};

test('IPv4, IPv6, and IPv4-mapped IPv6 addresses produce safe, normalized rate-limit keys', () => {
  const key = (ip) => getAuthRateLimitKey({ ip, body: { email: 'USER@example.com' } });
  assert.equal(key('192.0.2.9'), key('::ffff:192.0.2.9'));
  assert.equal(key('2001:db8:abcd:12::4'), key('2001:db8:abcd:12::5'));
  assert.notEqual(key('2001:db8:abcd:12::4'), key('2001:db8:abcd:1012::4'));
  assert.match(key('192.0.2.9'), /user@example\.com$/);
});

test('auth limiter blocks repeated requests from one trusted client IP and isolates another client', async (t) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post('/', createAuthRateLimit({ max: 2, windowMs: 60_000 }), (req, res) => res.json({ ip: req.ip }));
  const server = await startServer(app);
  t.after(() => server.close());

  const send = (clientIp) => fetch(`${server.url}/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': clientIp },
    body: JSON.stringify({ email: 'person@example.com' }),
  });
  assert.equal((await send('192.0.2.9')).status, 200);
  assert.equal((await send('192.0.2.9')).status, 200);
  assert.equal((await send('192.0.2.9')).status, 429);
  assert.equal((await send('2001:db8:abcd:12::4')).status, 200);
});
