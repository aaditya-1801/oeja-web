import test from 'node:test';
import assert from 'node:assert/strict';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';
import { startRekhaClosureAutoConfirmWorker } from '../services/rekhaClosureAutoConfirm.service.js';

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

test('resilient worker logs readiness errors once, backs off, and resumes cleanly when ready', async () => {
  const scheduled = [];
  const logs = { info: [], warn: [], error: [] };
  let attempt = 0;

  const handle = startResilientWorkerLoop({
    name: 'Test Rekha worker',
    intervalMs: 1000,
    notReadyIntervalMs: 60000,
    loggerImpl: {
      info: (...args) => logs.info.push(args),
      warn: (...args) => logs.warn.push(args),
      error: (...args) => logs.error.push(args),
    },
    schedule: (fn, delay) => {
      scheduled.push({ fn, delay });
      return { unref() {} };
    },
    cancel: () => {},
    task: async () => {
      attempt += 1;
      if (attempt <= 3) {
        const err = new Error('Missing indexes');
        err.code = 'REKHA_INDEXES_MISSING';
        throw err;
      }
    },
  });

  await flushMicrotasks();
  assert.equal(logs.warn.length, 1);
  assert.equal(logs.error.length, 0);
  assert.equal(scheduled[0].delay, 60000);

  // Second and third failed readiness ticks should NOT repeat the warning
  scheduled[0].fn();
  await flushMicrotasks();
  scheduled[1].fn();
  await flushMicrotasks();
  assert.equal(logs.warn.length, 1);
  assert.equal(logs.error.length, 0);
  assert.equal(scheduled[1].delay, 60000);
  assert.equal(scheduled[2].delay, 60000);

  // Fourth tick succeeds: logs info recovery and returns to normal 1000ms interval
  scheduled[2].fn();
  await flushMicrotasks();
  assert.equal(logs.info.length, 1);
  assert.equal(scheduled[3].delay, 1000);

  handle.stop();
});

test('resilient worker still logs unexpected runtime errors as error', async () => {
  const scheduled = [];
  const logs = { info: [], warn: [], error: [] };

  const handle = startResilientWorkerLoop({
    name: 'Test Rekha worker',
    intervalMs: 2000,
    notReadyIntervalMs: 60000,
    loggerImpl: {
      info: (...args) => logs.info.push(args),
      warn: (...args) => logs.warn.push(args),
      error: (...args) => logs.error.push(args),
    },
    schedule: (fn, delay) => {
      scheduled.push({ fn, delay });
      return { unref() {} };
    },
    cancel: () => {},
    task: async () => {
      throw new Error('Unexpected transient failure');
    },
  });

  await flushMicrotasks();
  assert.equal(logs.error.length, 1);
  assert.equal(logs.warn.length, 0);
  assert.equal(scheduled[0].delay, 2000);

  handle.stop();
});

test('resilient worker throws immediately if task callback is missing', () => {
  assert.throws(
    () => startResilientWorkerLoop({ name: 'Misconfigured worker', run: async () => {} }),
    /requires a task function/
  );
});

test('rekha closure auto-confirm worker registers a valid task callback', () => {
  const handle = startRekhaClosureAutoConfirmWorker({ intervalMs: 60_000 });
  assert.equal(typeof handle.stop, 'function');
  handle.stop();
});
