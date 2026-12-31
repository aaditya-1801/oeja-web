/**
 * Load check for scan uploads. Starts the real upload middleware against MongoDB, sends concurrent
 * multipart uploads from a separate client process, and reports the server's peak memory.
 *
 *   MONGO_URI=mongodb://127.0.0.1:27017/oeja_scan_load node scripts/scan-upload-load.mjs [disk|memory]
 *
 * "memory" reproduces the old multer.memoryStorage behaviour as a baseline. Tuning knobs:
 * LOAD_CLIENTS (3), LOAD_FILES (2), LOAD_FILE_MB (200).
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import { open, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';

const mode = process.argv[2] === 'memory' ? 'memory' : 'disk';
const clients = Number(process.env.LOAD_CLIENTS || 3);
const filesPer = Number(process.env.LOAD_FILES || 2);
const fileMb = Number(process.env.LOAD_FILE_MB || 200);
const uri = process.env.MONGO_URI;

if (process.argv[2] === '--client') {
  const [port, caseId] = process.argv.slice(3);
  const boundary = `----load${randomBytes(8).toString('hex')}`;
  const chunk = randomBytes(1024 * 1024);
  const parts = async function* () {
    for (let i = 0; i < filesPer; i += 1) {
      yield Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="f${i}.dcm"\r\nContent-Type: application/dicom\r\n\r\n`);
      for (let mb = 0; mb < fileMb; mb += 1) yield chunk;
      yield Buffer.from('\r\n');
    }
    yield Buffer.from(`--${boundary}--\r\n`);
  };
  const req = http.request({
    host: '127.0.0.1', port, path: `/cases/${caseId}/upload`, method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Transfer-Encoding': 'chunked' },
  }, (res) => { res.resume(); res.on('end', () => { console.log(res.statusCode); }); });
  for await (const part of parts()) if (!req.write(part)) await once(req, 'drain');
  req.end();
} else {
  if (!uri) throw new Error('Set MONGO_URI to a throwaway database.');
  const dir = await mkdtemp(join(tmpdir(), 'oeja-scan-load-'));
  process.env.SCAN_UPLOAD_TMP_DIR = dir;
  process.env.SCAN_UPLOAD_MAX_REQUEST_BYTES = String(10 * 1024 ** 3);
  process.env.SCAN_UPLOAD_DAILY_BYTES = String(100 * 1024 ** 3);
  process.env.SCAN_UPLOAD_MAX_CONCURRENT = String(clients);
  await mongoose.connect(uri, { dbName: `oeja_scan_load_${Date.now()}` });
  const { default: ScanCase } = await import('../models/ScanCase.js');
  const { authorizeCaseUpload, receiveScanFiles } = await import('../middleware/scanUpload.middleware.js');
  const { readFile } = await import('node:fs/promises');

  const app = express();
  const owner = new mongoose.Types.ObjectId();
  const cases = await ScanCase.insertMany(Array.from({ length: clients }, (_, i) => ({ caseNo: `LOAD-${Date.now()}-${i}`, patient: owner, status: 'started' })));
  const parse = mode === 'memory'
    ? multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 ** 3 } }).array('files', 30)
    : receiveScanFiles;
  const guard = mode === 'memory' ? (_req, _res, next) => next() : authorizeCaseUpload;
  app.post('/cases/:id/upload', (req, _res, next) => { req.user = { _id: owner, role: 'Patient' }; next(); }, guard, parse, async (req, res) => {
    // Mirrors the controller: one file at a time is read and hashed.
    for (const f of req.files) createHash('sha256').update(f.buffer ?? await readFile(f.path)).digest('hex');
    res.json({ ok: true });
  });
  const server = app.listen(0);
  await once(server, 'listening');
  const { port } = server.address();

  let peak = process.memoryUsage().rss;
  const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 25);
  const started = Date.now();
  const children = cases.map((c) => spawn(process.execPath, [new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), '--client', String(port), String(c._id)], { stdio: ['ignore', 'pipe', 'inherit'] }));
  const statuses = await Promise.all(children.map(async (child) => {
    let out = ''; child.stdout.on('data', (d) => { out += d; }); await once(child, 'close'); return out.trim();
  }));
  clearInterval(timer);
  const totalMb = clients * filesPer * fileMb;
  console.log(JSON.stringify({
    mode, clients, filesPer, fileMb, totalMb, statuses,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)),
    peakRssMb: Math.round(peak / 1024 / 1024),
  }));
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await rm(dir, { recursive: true, force: true });
}
