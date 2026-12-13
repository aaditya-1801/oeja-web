
import { randomUUID, createHash } from 'node:crypto';
import { VAULT_RECORD_TYPES, VAULT_MAX_FILE_SIZE_BYTES } from '../constants/vault.js';

// A legacy approval never expired, so it is NOT carried over as active access.
export const LEGACY_REQUEST_DAYS = 30;
export const LEGACY_REQUEST_REASON =
  'Earlier record-access entry moved to Oeja Vault. Please review and approve again if this doctor still needs access.';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const EMPTY = [null, '']; // Mongo's $in: [null] also matches a missing field

export const detectFileType = (buffer) => {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString() === '%PDF-') {
    return { contentType: 'application/pdf', extension: 'pdf' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { contentType: 'image/png', extension: 'png' };
  }
  throw new Error('Unsupported or unrecognized file content');
};

export const validateLegacyUrl = (value, allowedHosts) => {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid legacy file URL');
  }
  if (url.protocol !== 'https:') throw new Error('Only HTTPS legacy URLs are allowed');
  if (url.username || url.password) throw new Error('URLs containing credentials are not allowed');
  if (!allowedHosts.includes(url.hostname.toLowerCase())) {
    throw new Error(`Host "${url.hostname}" is not in LEGACY_FILE_HOSTS`);
  }
  return url;
};

/** Returns only the Vault fields that are missing; existing values are never overwritten. */
export const inferRecordFields = (record) => {
  const fields = {};

  if (!record.type) {
    const byRecordType = {
      Prescription: 'Prescription',
      'Lab Result': 'Lab',
      'Visit Note': 'Report',
      'Uploaded Document': 'Report',
    };
    fields.type =
      byRecordType[record.recordType] ||
      (record.medications?.length ? 'Prescription' : 'Report');
  }

  if (!record.source) {
    if (record.extractedValues?.rekhaBookingId) fields.source = 'rekha';
    else if (record.extractedValues?.caseNo) fields.source = 'scan';
    else if (record.doctor && record.recordType !== 'Uploaded Document') fields.source = 'care';
    else fields.source = 'upload';
  }

  return fields;
};

const backfillMetadata = async (record, { MedicalRecord, execute }) => {
  const fields = inferRecordFields(record);
  const recordId = String(record._id);

  if (!Object.keys(fields).length) {
    return { recordId, status: 'SKIPPED', reason: 'type and source already set' };
  }
  if (!execute) return { recordId, status: 'DRY_RUN_CANDIDATE', fields };

  try {
    const filter = { _id: record._id };
    for (const name of Object.keys(fields)) filter[name] = { $in: EMPTY };
    const result = await MedicalRecord.updateOne(filter, { $set: fields }, { timestamps: false });
    return result.modifiedCount === 1
      ? { recordId, status: 'MIGRATED', fields }
      : { recordId, status: 'SKIPPED', reason: 'Record changed during migration' };
  } catch (error) {
    return { recordId, status: 'FAILED', reason: error.message };
  }
};

const migrateFile = async (record, { MedicalRecord, storage, download, allowedHosts, execute }) => {
  const recordId = String(record._id);

  if (record.fileKey) return { recordId, status: 'SKIPPED', reason: 'Already has fileKey' };
  if (!record.fileUrl) return { recordId, status: 'SKIPPED', reason: 'No legacy fileUrl' };
  if (!record.patient) return { recordId, status: 'FAILED', reason: 'Patient reference is missing' };

  let uploadedKey;
  try {
    const url = validateLegacyUrl(record.fileUrl, allowedHosts);
    if (!execute) {
      return { recordId, status: 'DRY_RUN_CANDIDATE', reason: 'Would copy the legacy file' };
    }

    const buffer = await download(url.toString());
    if (!buffer.length || buffer.length > VAULT_MAX_FILE_SIZE_BYTES) {
      throw new Error('File is empty or exceeds the Vault size limit');
    }
    const { contentType, extension } = detectFileType(buffer);

    uploadedKey = `patients/${record.patient}/legacy/${randomUUID()}.${extension}`;
    await storage.putObject(uploadedKey, buffer, contentType);

    // fileUrl is deliberately left unchanged for rollback.
    const result = await MedicalRecord.updateOne(
      { _id: record._id, fileKey: { $in: EMPTY } },
      {
        $set: {
          fileKey: uploadedKey,
          storageBackend: storage.backendName,
          mimeType: contentType,
          fileSize: buffer.length,
          fileHash: createHash('sha256').update(buffer).digest('hex'),
          title: String(record.title || record.diagnosis || record.recordType || 'Health record').slice(0, 200),
        },
      },
      { timestamps: false },
    );

    if (result.modifiedCount !== 1) {
      await storage.deleteObject(uploadedKey);
      return { recordId, status: 'SKIPPED', reason: 'Record changed during migration; uploaded object removed' };
    }

    return { recordId, status: 'MIGRATED', fileKey: uploadedKey, contentType, sizeBytes: buffer.length };
  } catch (error) {
    // Avoid leaving an orphaned object if the database update fails.
    if (uploadedKey) await storage.deleteObject(uploadedKey).catch(() => {});
    return { recordId, status: 'FAILED', reason: error.message };
  }
};

const pairKey = (item) => `${item.patient}:${item.doctor}`;
const decidedAt = (entry) =>
  new Date(entry.respondedAt || entry.requestedAt || entry.createdAt || 0).getTime();

/**
 * Decides what happens to each legacy access entry. Only the newest entry for a
 * patient–doctor pair counts, and anything already in AccessGrant wins over legacy data.
 */
export const planAccessMigration = ({ entries, grants, patientIds, doctorIds }) => {
  const migrated = new Set(grants.filter((g) => g.legacyAccessId).map((g) => String(g.legacyAccessId)));
  const pairsInNewSystem = new Set(grants.filter((g) => !g.legacyAccessId).map(pairKey));
  const seenPairs = new Set();

  return [...entries]
    .sort((a, b) => decidedAt(b) - decidedAt(a))
    .map((entry) => {
      const pair = pairKey(entry);
      const superseded = seenPairs.has(pair);
      seenPairs.add(pair);

      const base = {
        legacyAccessId: String(entry._id),
        patientId: String(entry.patient),
        doctorId: String(entry.doctor),
        legacyStatus: entry.status,
      };
      const skip = (action) => ({ ...base, action });

      if (migrated.has(base.legacyAccessId)) return skip('SKIP_ALREADY_MIGRATED');
      if (superseded) return skip('SKIP_SUPERSEDED_BY_NEWER_ENTRY');
      if (!patientIds.has(base.patientId) || !doctorIds.has(base.doctorId)) {
        return skip('SKIP_MISSING_PATIENT_OR_DOCTOR');
      }
      if (pairsInNewSystem.has(pair)) return skip('SKIP_NEW_GRANT_EXISTS');

      const grant = {
        patient: entry.patient,
        doctor: entry.doctor,
        scope: [...VAULT_RECORD_TYPES],
        requestedDays: LEGACY_REQUEST_DAYS,
        reason: LEGACY_REQUEST_REASON,
        legacyAccessId: entry._id,
        status: entry.status === 'Rejected' ? 'denied' : 'pending',
        ...(entry.status === 'Rejected' && entry.respondedAt ? { respondedAt: entry.respondedAt } : {}),
      };
      return { ...base, action: grant.status === 'denied' ? 'CREATE_DENIED' : 'CREATE_PENDING', grant };
    });
};

const migrateAccess = async (deps) => {
  const { MedicalRecordAccess, AccessGrant, Patient, Doctor, Notification, audit, execute, includeAccess } = deps;

  const entries = await MedicalRecordAccess.find({}).lean();
  const patients = await Patient.find({ _id: { $in: entries.map((e) => e.patient) } }).select('_id user').lean();
  const doctors = await Doctor.find({ _id: { $in: entries.map((e) => e.doctor) } }).select('_id').lean();
  const grants = await AccessGrant.find({ patient: { $in: entries.map((e) => e.patient) } })
    .select('patient doctor legacyAccessId')
    .lean();

  const userByPatient = new Map(patients.map((p) => [String(p._id), p.user]));
  const plan = planAccessMigration({
    entries,
    grants,
    patientIds: new Set(userByPatient.keys()),
    doctorIds: new Set(doctors.map((d) => String(d._id))),
  });

  const results = [];
  for (const { grant, ...item } of plan) {
    if (!grant) {
      results.push({ ...item, status: 'SKIPPED' });
      continue;
    }
    if (!execute || !includeAccess) {
      results.push({ ...item, status: 'DRY_RUN_CANDIDATE' });
      continue;
    }

    try {
      // Upsert on legacyAccessId keeps re-runs from creating duplicates.
      const write = await AccessGrant.updateOne(
        { legacyAccessId: grant.legacyAccessId },
        { $setOnInsert: grant },
        { upsert: true },
      );
      if (!write.upsertedCount) {
        results.push({ ...item, status: 'SKIPPED' });
        continue;
      }

      const grantId = write.upsertedId;
      if (grant.status === 'pending') {
        await Notification.create({
          recipient: userByPatient.get(item.patientId),
          message: 'Please review an earlier doctor access entry in Oeja Vault. Nothing is shared until you approve.',
          type: 'RecordAccessRequest',
          relatedId: grantId,
        });
      }
      await audit({
        action: 'VAULT_ACCESS_MIGRATED',
        actorRole: 'System',
        targetPatient: grant.patient,
        details: `Legacy ${item.legacyStatus} access entry migrated as ${grant.status}.`,
        metadata: { grantId, legacyAccessId: item.legacyAccessId },
      });
      results.push({ ...item, status: 'MIGRATED' });
    } catch (error) {
      results.push({ ...item, status: 'FAILED', reason: error.message });
    }
  }
  return results;
};

const summarise = (results) => {
  const count = (status) => results.filter((r) => r.status === status).length;
  return {
    total: results.length,
    migrated: count('MIGRATED'),
    dryRunCandidates: count('DRY_RUN_CANDIDATE'),
    skipped: count('SKIPPED'),
    failed: count('FAILED'),
    results,
  };
};

export const runVaultMigration = async (deps) => {
  const { MedicalRecord, execute = false, includeAccess = false } = deps;

  const records = await MedicalRecord.find({
    $or: [
      { fileUrl: { $exists: true, $nin: EMPTY } },
      { type: { $in: EMPTY } },
      { source: { $in: EMPTY } },
    ],
  }).lean();

  const metadata = [];
  const files = [];
  for (const record of records) {
    metadata.push(await backfillMetadata(record, { ...deps, execute }));
    if (record.fileUrl) files.push(await migrateFile(record, { ...deps, execute }));
  }

  const access = await migrateAccess({ ...deps, execute, includeAccess });

  const report = {
    migration: 'Vault Task 5',
    mode: !execute ? 'DRY_RUN_ONLY' : includeAccess ? 'EXECUTE_ALL' : 'EXECUTE_RECORDS_ONLY',
    generatedAt: new Date().toISOString(),
    recordMetadata: summarise(metadata),
    medicalRecords: summarise(files),
    medicalRecordAccess: {
      ...summarise(access),
      policy:
        `Approved/Pending become pending requests (${LEGACY_REQUEST_DAYS} days, all record types); ` +
        'Rejected becomes denied. No entry becomes active access.',
    },
  };
  report.changesMade = [metadata, files, access].some((list) => list.some((r) => r.status === 'MIGRATED'));
  report.hasFailures = [metadata, files, access].some((list) => list.some((r) => r.status === 'FAILED'));
  return report;
};
