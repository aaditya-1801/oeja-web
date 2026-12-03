import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';

export const getAuthorizedPatientIds = async ({ userId, permission, patientModel = Patient, accessModel = PatientFamilyAccess }) => {
  if (!['canBook', 'canTrack', 'canView'].includes(permission)) throw new Error('Unsupported patient access permission.');
  const own = await patientModel.findOne({ user: userId }).select('_id').lean();
  const grants = await accessModel.find({ familyUser: userId, revokedAt: null, [permission]: true }).select('patient').lean();
  return [...new Set([...(own ? [own._id.toString()] : []), ...grants.map((entry) => entry.patient.toString())])];
};

export const canUserViewPatientVault = async ({ userId, targetPatientId, patientModel = Patient, accessModel = PatientFamilyAccess }) => {
  const authorizedIds = await getAuthorizedPatientIds({
    userId,
    permission: 'canView',
    patientModel,
    accessModel,
  });
  return authorizedIds.includes(String(targetPatientId));
};
