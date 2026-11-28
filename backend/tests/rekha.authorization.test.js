import test from 'node:test';
import assert from 'node:assert/strict';
import adminRoutes from '../routes/admin.routes.js';
import { protect } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';

test('hospital admin endpoints inherit authentication and Admin-only middleware', () => {
  const globalMiddleware = adminRoutes.stack.filter((layer) => !layer.route).map((layer) => layer.handle);
  assert.equal(globalMiddleware[0], protect);
  assert.equal(globalMiddleware[1].toString(), authorizeRoles('Admin').toString());
  const hospitalPaths = adminRoutes.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
  assert.ok(hospitalPaths.includes('/rekha-hospitals'));
  assert.ok(hospitalPaths.includes('/rekha-hospitals/:hospitalId'));
});
