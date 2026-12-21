export const MAX_ACCESS_HOURS = 365 * 24;

// Old records may only contain requestedDays. All new approvals explicitly select IDs.
export const requestedHoursFor = (grant) => {
  const hours = grant.requestedHours ?? grant.requestedDays * 24;
  return Number.isInteger(hours) && hours > 0 ? Math.min(hours, MAX_ACCESS_HOURS) : MAX_ACCESS_HOURS;
};
export const hasDocumentSelection = (grant) => Boolean(grant.recordIds?.length || grant.prescriptionIds?.length);

export const activeGrantFilter = (doctor, patient) => ({
  doctor, patient, status: 'active', expiresAt: { $gt: new Date() }, revokedAt: null,
  $or: [{ 'recordIds.0': { $exists: true } }, { 'prescriptionIds.0': { $exists: true } }],
});

export const recordTypeFor = (record) => record.type || ({
  Prescription: 'Prescription', 'Uploaded Document': 'Report', 'Visit Note': 'Report', 'Lab Result': 'Lab',
}[record.recordType]);

export function scopedMedicalRecords(patientId, scope, recordIds) {
  const legacyTypes = [];
  if (scope.includes('Prescription')) legacyTypes.push('Prescription');
  if (scope.includes('Report')) legacyTypes.push('Uploaded Document', 'Visit Note');
  if (scope.includes('Lab')) legacyTypes.push('Lab Result');
  return { patient: patientId, _id: { $in: recordIds || [] }, $or: [
    { type: { $in: scope } }, { type: null, recordType: { $in: legacyTypes } },
  ] };
}
