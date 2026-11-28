
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import axios from 'axios';

import MedicalRecord from '../models/MedicalRecord.js';
import MedicalRecordAccess from '../models/MedicalRecordAccess.js';
import AccessGrant from '../models/AccessGrant.js';
import storage from '../adapters/storage/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EXECUTE = process.argv.includes('--execute');
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const detectFileType = (buffer) => {
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString() === '%PDF-'
  ) {
    return { contentType: 'application/pdf', extension: 'pdf' };
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    )
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }

  throw new Error('Unsupported or unrecognized file content');
};

const validateLegacyUrl = (value) => {
  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid legacy file URL');
  }

  if (url.protocol !== 'https:') {
    throw new Error('Only HTTPS legacy URLs are allowed');
  }

  if (url.username || url.password) {
    throw new Error('URLs containing credentials are not allowed');
  }

  const allowedHosts = (process.env.LEGACY_FILE_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  if (!allowedHosts.includes(url.hostname.toLowerCase())) {
    throw new Error(
      `Host "${url.hostname}" is not in LEGACY_FILE_HOSTS`
    );
  }

  return url;
};

const downloadLegacyFile = async (fileUrl) => {
  const url = validateLegacyUrl(fileUrl);

  const response = await axios.get(url.toString(), {
    responseType: 'arraybuffer',
    timeout: 20000,
    maxContentLength: MAX_FILE_SIZE,
    maxBodyLength: MAX_FILE_SIZE,
    maxRedirects: 0,
    validateStatus: (status) => status === 200,
  });

  const buffer = Buffer.from(response.data);

  if (!buffer.length || buffer.length > MAX_FILE_SIZE) {
    throw new Error('File is empty or exceeds the 20 MB limit');
  }

  return {
    buffer,
    ...detectFileType(buffer),
  };
};

const migrateMedicalRecord = async (record) => {
  if (record.fileKey) {
    return {
      recordId: String(record._id),
      status: 'SKIPPED',
      reason: 'Already has fileKey',
    };
  }

  if (!record.fileUrl) {
    return {
      recordId: String(record._id),
      status: 'SKIPPED',
      reason: 'No legacy fileUrl',
    };
  }

  if (!EXECUTE) {
    return {
      recordId: String(record._id),
      status: 'DRY_RUN_CANDIDATE',
      reason: 'Would download and upload the legacy file',
    };
  }

  if (!record.patient) {
    return {
      recordId: String(record._id),
      status: 'FAILED',
      reason: 'Patient reference is missing',
    };
  }

  let uploadedKey;

  try {
    const file = await downloadLegacyFile(record.fileUrl);

    uploadedKey =
      `patients/${record.patient}/legacy/${randomUUID()}.${file.extension}`;

    await storage.putObject(
      uploadedKey,
      file.buffer,
      file.contentType
    );

    // Keep fileUrl unchanged for rollback.
    const result = await MedicalRecord.updateOne(
      {
        _id: record._id,
        $or: [
          { fileKey: { $exists: false } },
          { fileKey: null },
          { fileKey: '' },
        ],
      },
      {
        $set: { fileKey: uploadedKey },
      }
    );

    if (result.modifiedCount !== 1) {
      await storage.deleteObject(uploadedKey);

      return {
        recordId: String(record._id),
        status: 'SKIPPED',
        reason: 'Record changed during migration; uploaded object removed',
      };
    }

    return {
      recordId: String(record._id),
      status: 'MIGRATED',
      fileKey: uploadedKey,
      contentType: file.contentType,
      sizeBytes: file.buffer.length,
    };
  } catch (error) {
    // Avoid leaving an orphaned object if the database update fails.
    if (uploadedKey) {
      await storage.deleteObject(uploadedKey).catch(() => {});
    }

    return {
      recordId: String(record._id),
      status: 'FAILED',
      reason: error.message,
    };
  }
};

const runMigration = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is missing from backend/.env');
  }

  await mongoose.connect(process.env.MONGO_URI);

  console.log(
    EXECUTE
      ? '\nStarting Vault FILE migration in EXECUTE mode...\n'
      : '\nStarting Vault migration in DRY RUN mode...\n'
  );

  const records = await MedicalRecord.find({
    fileUrl: { $exists: true, $nin: ['', null] },
  })
    .select('_id patient fileUrl fileKey type recordType')
    .lean();

  const fileResults = [];

  for (const record of records) {
    const result = await migrateMedicalRecord(record);
    fileResults.push(result);

    console.log(
      `[${result.status}] ${result.recordId}: ${result.reason || result.fileKey || ''}`
    );
  }

  // Access migration is intentionally not executed.
  const legacyAccessEntries = await MedicalRecordAccess.find({})
    .select('_id patient doctor status requestedAt respondedAt')
    .lean();

  const legacyIds = legacyAccessEntries.map((entry) => entry._id);

  const existingGrants = legacyIds.length
    ? await AccessGrant.find({
        legacyAccessId: { $in: legacyIds },
      })
        .select('legacyAccessId')
        .lean()
    : [];

  const alreadyMigratedIds = new Set(
    existingGrants.map((grant) => String(grant.legacyAccessId))
  );

  const accessResults = legacyAccessEntries.map((entry) => ({
    legacyAccessId: String(entry._id),
    patientId: String(entry.patient),
    doctorId: String(entry.doctor),
    legacyStatus: entry.status,
    alreadyMigrated: alreadyMigratedIds.has(String(entry._id)),
    migrationAction: alreadyMigratedIds.has(String(entry._id))
      ? 'SKIP_ALREADY_MIGRATED'
      : 'SKIP_POLICY_REVIEW_REQUIRED',
  }));

  const countByStatus = (items, status) =>
    items.filter((item) => item.status === status).length;

  const report = {
    migration: 'Vault Task 5',
    mode: EXECUTE ? 'EXECUTE_FILE_MIGRATION_ONLY' : 'DRY_RUN_ONLY',
    generatedAt: new Date().toISOString(),
    database: mongoose.connection.name,

    medicalRecords: {
      totalLegacyFileUrlRecords: records.length,
      migrated: countByStatus(fileResults, 'MIGRATED'),
      dryRunCandidates: countByStatus(fileResults, 'DRY_RUN_CANDIDATE'),
      skipped: countByStatus(fileResults, 'SKIPPED'),
      failed: countByStatus(fileResults, 'FAILED'),
      results: fileResults,
    },

    medicalRecordAccess: {
      totalLegacyAccessEntries: legacyAccessEntries.length,
      alreadyMigrated: alreadyMigratedIds.size,
      candidates: accessResults,
      note:
        'Access migration was not executed. Mentor approval of the ' +
        'consent, scope and expiry policy is required.',
    },

    changesMade: EXECUTE && fileResults.some(
      (item) => item.status === 'MIGRATED'
    ),
  };

  const reportDirectory = path.resolve(__dirname, '../reports');

  await fs.mkdir(reportDirectory, { recursive: true });

  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-');

  const reportPath = path.join(
    reportDirectory,
    `vault-migration-${EXECUTE ? 'execute' : 'dry-run'}-${timestamp}.json`
  );

  await fs.writeFile(
    reportPath,
    JSON.stringify(report, null, 2),
    'utf8'
  );

  console.log('\n========== VAULT MIGRATION REPORT ==========');
  console.log(JSON.stringify(report, null, 2));
  console.log('\nReport saved to:', reportPath);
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
