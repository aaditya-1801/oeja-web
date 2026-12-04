//"done when": a gateway test call lands in AbdmCallbackLog.
// Usage: npm run abdm:test-callback [-- http://localhost:5000]   (backend must be running)
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
dotenv.config();
const base = (process.argv[2] || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');
const requestId = crypto.randomUUID();

const res = await fetch(`${base}/abdm/v3/hip/token/on-generate-token`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'REQUEST-ID': requestId, TIMESTAMP: new Date().toISOString(), 'X-CM-ID': 'sbx' },
  body: JSON.stringify({ abhaAddress: 'test@sbx', linkToken: 'dummy-token', response: { requestId } }),
});
console.log('HTTP status:', res.status, '(expected 202)');

await mongoose.connect(process.env.MONGO_URI);
await new Promise((r) => setTimeout(r, 1000));
const { default: AbdmCallbackLog } = await import('../models/AbdmCallbackLog.js');
const row = await AbdmCallbackLog.findOne({ requestId }).lean();
console.log(row ? { found: true, path: row.path, status: row.status, bodyEncrypted: row.body.startsWith('v1:') } : { found: false });
await mongoose.disconnect();
process.exit(res.status === 202 && row ? 0 : 1);
