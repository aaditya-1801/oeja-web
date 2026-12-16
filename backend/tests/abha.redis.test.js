import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createAbhaRedisClient } from '../services/abha.service.js';

class FakeRedis extends EventEmitter {
  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.status = 'reconnecting';
    this.disconnected = false;
  }

  disconnect() {
    this.disconnected = true;
  }
}

test('ABHA Redis throttles repeated connection errors in development and resets on ready', async () => {
  const warnings = [];
  let createdInstance;
  class CapturingRedis extends FakeRedis {
    constructor(url, options) {
      super(url, options);
      createdInstance = this;
    }
  }

  const client = createAbhaRedisClient(
    { NODE_ENV: 'development', APP_ENV: 'development', REDIS_URL: 'redis://127.0.0.1:6379' },
    CapturingRedis,
    { warn: (...args) => warnings.push(args) },
  );

  // Backoff caps at 30s in development
  assert.equal(createdInstance.options.retryStrategy(1), 500);
  assert.equal(createdInstance.options.retryStrategy(100), 30_000);

  // Multiple consecutive ECONNREFUSED errors should emit only ONE warning
  for (let i = 0; i < 10; i += 1) {
    createdInstance.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6379'));
  }
  assert.equal(warnings.length, 1);

  // Reconnecting resets the throttle so a future outage logs once again
  createdInstance.emit('ready');
  createdInstance.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6379'));
  createdInstance.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6379'));
  assert.equal(warnings.length, 2);

  // Dev fallback supports EX, KEEPTTL, get, and del when real Redis is offline
  await client.set('abha:m1:txn:u1', '{"attempts":0}', 'EX', 60);
  assert.equal(await client.get('abha:m1:txn:u1'), '{"attempts":0}');
  await client.set('abha:m1:txn:u1', '{"attempts":1}', 'KEEPTTL');
  assert.equal(await client.get('abha:m1:txn:u1'), '{"attempts":1}');
  assert.equal(await client.del('abha:m1:txn:u1'), 1);
  assert.equal(await client.get('abha:m1:txn:u1'), null);

  client.disconnect();
  assert.equal(createdInstance.disconnected, true);
});

test('ABHA Redis strictly returns the real client without dev fallback in production', () => {
  const warnings = [];
  let createdInstance;
  class CapturingRedis extends FakeRedis {
    constructor(url, options) {
      super(url, options);
      createdInstance = this;
    }
  }

  const client = createAbhaRedisClient(
    { NODE_ENV: 'production', APP_ENV: 'production', REDIS_URL: 'redis://127.0.0.1:6379' },
    CapturingRedis,
    { warn: (...args) => warnings.push(args) },
  );

  assert.strictEqual(client, createdInstance);
  assert.equal(createdInstance.options.retryStrategy(100), 3000);

  createdInstance.emit('error', new Error('redis down'));
  createdInstance.emit('error', new Error('redis down'));
  assert.equal(warnings.length, 2);
});
