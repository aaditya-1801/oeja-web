import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Patient from '../models/Patient.js';

// example.com is reserved for documentation and passes the application's
// existing email validation used by its login endpoint.
const adminEmail = 'rekha.demo.admin@example.com';
const patientEmail = 'rekha.demo.patient@example.com';

export function validateLocalDemoBootstrapTarget(env = process.env) {
  if (env.NODE_ENV !== 'development' || env.ALLOW_LOCAL_DEMO_BOOTSTRAP !== 'true') {
    throw new Error('Refusing bootstrap: set NODE_ENV=development and ALLOW_LOCAL_DEMO_BOOTSTRAP=true explicitly.');
  }
  if (!env.MONGO_URI) throw new Error('Refusing bootstrap: MONGO_URI is required.');
  let uri;
  try { uri = new URL(env.MONGO_URI); } catch { throw new Error('Refusing bootstrap: MONGO_URI is invalid.'); }
  const dbName = decodeURIComponent(uri.pathname.replace(/^\//, ''));
  if (uri.protocol !== 'mongodb:' || !['localhost', '127.0.0.1'].includes(uri.hostname)
    || uri.port !== '27018' || dbName !== 'oeja_rekha_demo'
    || uri.searchParams.get('replicaSet') !== 'rs0' || uri.username || uri.password) {
    throw new Error('Refusing bootstrap: only the local oeja_rekha_demo database on port 27018, replica set rs0, is allowed.');
  }
  return uri;
}

const randomPassword = () => crypto.randomBytes(24).toString('base64url');
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

async function bootstrap() {
  validateLocalDemoBootstrapTarget();
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const build = await mongoose.connection.db.admin().command({ buildInfo: 1 });
    if (hello.setName !== 'rs0' || !hello.isWritablePrimary
      || !['localhost:27018', '127.0.0.1:27018'].includes(hello.me)
      || !(hello.hosts || []).some((host) => ['localhost:27018', '127.0.0.1:27018'].includes(host))
      || !String(build.version).startsWith('7.')) {
      throw new Error('Refusing bootstrap: MongoDB server identity does not match the expected local demo replica set.');
    }

    const userIndexes = await User.collection.indexes();
    if (!userIndexes.some((index) => index.unique === true && index.key?.email === 1)) {
      throw new Error('Refusing bootstrap: the User email unique index is missing; run the approved local database migrations first.');
    }

    const existingAdmin = await User.findOne({ email: adminEmail }).select('role').lean();
    const existingPatient = await User.findOne({ email: patientEmail }).select('role').lean();
    if (existingAdmin && existingAdmin.role !== 'Admin') throw new Error('Refusing bootstrap: the reserved demo Admin email already belongs to a different role.');
    if (existingPatient && existingPatient.role !== 'Patient') throw new Error('Refusing bootstrap: the reserved demo Patient email already belongs to a different role.');

    const createdCredentials = [];
    if (!existingAdmin) {
      const password = randomPassword();
      await User.create({ firstName: 'Rekha Demo', lastName: 'Administrator', email: adminEmail, password, phone: '0000000001', role: 'Admin', status: 'Approved', isActive: true });
      createdCredentials.push({ role: 'Admin', email: adminEmail, password });
    }
    if (!existingPatient) {
      const password = randomPassword();
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const [user] = await User.create([{ firstName: 'Rekha Demo', lastName: 'Patient', email: patientEmail, password, phone: '0000000002', role: 'Patient', status: 'Approved', isActive: true }], { session });
          await Patient.create([{ user: user._id }], { session });
        });
      } finally { await session.endSession(); }
      createdCredentials.push({ role: 'Patient', email: patientEmail, password });
    }

    console.log(`Local demo bootstrap complete. Database: ${mongoose.connection.name}; MongoDB: local rs0 ${build.version}.`);
    if (createdCredentials.length) {
      console.log('Credentials below are shown once for accounts created by this run:');
      for (const account of createdCredentials) console.log(`${account.role}: ${account.email} / ${account.password}`);
    } else {
      console.log('Reserved demo accounts already exist with their original credentials; no accounts were changed.');
    }
  } finally {
    await mongoose.disconnect();
  }
}

if (isMain) bootstrap().catch((error) => {
  console.error(`Local demo bootstrap refused or failed: ${error.message}`);
  process.exitCode = 1;
});
