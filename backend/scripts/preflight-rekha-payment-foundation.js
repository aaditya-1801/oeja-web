import 'dotenv/config';
import mongoose from 'mongoose';
import { inspectExistingPaymentFoundation } from '../services/rekhaPaymentMigrationPreflight.service.js';

if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
await mongoose.connect(process.env.MONGO_URI);
try {
  const report = await inspectExistingPaymentFoundation({ db: mongoose.connection.db });
  console.info(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
