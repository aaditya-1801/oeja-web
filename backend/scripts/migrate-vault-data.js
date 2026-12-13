
import 'dotenv/config'; 

import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import axios from 'axios';

import MedicalRecord from '../models/MedicalRecord.js';
import MedicalRecordAccess from '../models/MedicalRecordAccess.js';
import AccessGrant from '../models/AccessGrant.js';
import Patient from '../models/Patient.js';
import Doctor from '../models/Doctor.js';
import Notification from '../models/Notification.js';
import storage from '../adapters/storage/index.js';
import { recordVaultAudit } from '../utils/vaultFileSecurity.js';
import { runVaultMigration } from '../services/vaultMigration.service.js';
import { VAULT_MAX_FILE_SIZE_BYTES } from '../constants/vault.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const EXECUTE = process.argv.includes('--execute');
const INCLUDE_ACCESS = process.argv.includes('--include-access');

const download = async (url) => {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 20000,
    maxContentLength: VAULT_MAX_FILE_SIZE_BYTES,
    maxRedirects: 0,
    validateStatus: (status) => status === 200,
  });
  return Buffer.from(response.data);
};

const runMigration = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from backend/.env');
  }

  const allowedHosts = (process.env.LEGACY_FILE_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  // A dry run must not create collections or indexes as a side effect.
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
  if (EXECUTE && INCLUDE_ACCESS) await AccessGrant.createIndexes();

  console.log(
    `\nVault migration: ${EXECUTE ? 'EXECUTE' : 'DRY RUN'} | database: ${mongoose.connection.name} | storage: ${storage.backendName}\n`,
  );
  if (EXECUTE) await storage.checkConnection();

  const report = await runVaultMigration({
    MedicalRecord,
    MedicalRecordAccess,
    AccessGrant,
    Patient,
    Doctor,
    Notification,
    storage,
    download,
    audit: recordVaultAudit,
    allowedHosts,
    execute: EXECUTE,
    includeAccess: INCLUDE_ACCESS,
  });
  report.database = mongoose.connection.name;
  report.storageBackend = storage.backendName;

  const reportDirectory = path.resolve(__dirname, '../reports');
  await fs.mkdir(reportDirectory, { recursive: true });
  const reportPath = path.join(
    reportDirectory,
    `vault-migration-${EXECUTE ? 'execute' : 'dry-run'}-${report.generatedAt.replace(/[:.]/g, '-')}.json`,
  );
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');

  console.log('========== VAULT MIGRATION REPORT ==========');
  console.log(JSON.stringify(report, null, 2));
  console.log('\nReport saved to:', reportPath);

  if (report.hasFailures) process.exitCode = 1;
};

runMigration()
  .catch((error) => {
    console.error('\nVault migration failed:');
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
