import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLocalDemoBootstrapTarget } from '../scripts/bootstrap-local-rekha-demo.mjs';

const base = {
  NODE_ENV: 'development',
  ALLOW_LOCAL_DEMO_BOOTSTRAP: 'true',
  MONGO_URI: 'mongodb://localhost:27018/oeja_rekha_demo?replicaSet=rs0',
};

test('local demo bootstrap requires explicit development-only opt-in', () => {
  assert.throws(() => validateLocalDemoBootstrapTarget({ ...base, NODE_ENV: 'production' }), /Refusing bootstrap/);
  assert.throws(() => validateLocalDemoBootstrapTarget({ ...base, ALLOW_LOCAL_DEMO_BOOTSTRAP: 'false' }), /Refusing bootstrap/);
  assert.equal(validateLocalDemoBootstrapTarget(base).hostname, 'localhost');
});

test('local demo bootstrap refuses non-demo databases, remote hosts, ports, and replica sets', () => {
  for (const MONGO_URI of [
    'mongodb://localhost:27018/production?replicaSet=rs0',
    'mongodb://mongo.shared.example:27018/oeja_rekha_demo?replicaSet=rs0',
    'mongodb://localhost:27017/oeja_rekha_demo?replicaSet=rs0',
    'mongodb://localhost:27018/oeja_rekha_demo',
    'mongodb://localhost:27018/oeja_rekha_demo?replicaSet=other',
    'mongodb://user:password@localhost:27018/oeja_rekha_demo?replicaSet=rs0',
  ]) assert.throws(() => validateLocalDemoBootstrapTarget({ ...base, MONGO_URI }), /Refusing bootstrap/);
});
