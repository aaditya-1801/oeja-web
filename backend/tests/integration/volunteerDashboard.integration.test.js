import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import volunteerRoutes from '../../routes/volunteer.routes.js';

test('retired volunteer dashboard sends a clear helper-registration response without creating a volunteer profile', async (t) => {
  const app = express();
  app.use('/volunteers', volunteerRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/volunteers`;
  for (const [path, method] of [['profile', 'GET'], ['availability', 'PUT'], ['preferences', 'PUT'], ['location', 'PUT'], ['active-assignment', 'GET']]) {
    const response = await fetch(`${base}/${path}`, { method });
    assert.equal(response.status, 410);
    assert.match((await response.json()).message, /Rekha Helper/);
  }
});
