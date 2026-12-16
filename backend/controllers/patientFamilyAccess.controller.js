import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

export const grantPatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const familyUser = await User.findOne({ email: req.body.email.toLowerCase(), role: 'Patient', isActive: true }).select('_id');
    if (!familyUser) {
      return res.status(404).json({ message: 'No registered patient account found with this email address.' });
    }
    if (familyUser._id.equals(req.user._id)) {
      return res.status(400).json({ message: 'You cannot share access with your own account.' });
    }
    if (!await Patient.exists({ user: familyUser._id })) {
      return res.status(404).json({ message: 'No registered patient account found with this email address.' });
    }
    const canBook = Boolean(req.body.canBook);
    const canTrack = Boolean(req.body.canTrack);
    const canView = Boolean(req.body.canView);
    const access = await PatientFamilyAccess.findOneAndUpdate(
      { patient: patient._id, familyUser: familyUser._id },
      { $set: { ownerUser: req.user._id, canBook, canTrack, canView, revokedAt: null }, $setOnInsert: { patient: patient._id, familyUser: familyUser._id, grantedAt: new Date() } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    ).populate('familyUser', 'firstName lastName email').select('familyUser canBook canTrack canView grantedAt');
    res.status(201).json({ access });
  } catch (error) {
    logger.error('grantPatientFamilyAccess failed', { ownerId: req.user?._id, error });
    res.status(500).json({ message: process.env.NODE_ENV === 'production' ? 'Internal Server Error' : error.message });
  }
};

export const updatePatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const updates = {};
    if (req.body.canBook !== undefined) updates.canBook = Boolean(req.body.canBook);
    if (req.body.canTrack !== undefined) updates.canTrack = Boolean(req.body.canTrack);
    if (req.body.canView !== undefined) updates.canView = Boolean(req.body.canView);

    const access = await PatientFamilyAccess.findOneAndUpdate(
      { _id: req.params.accessId, patient: patient._id, revokedAt: null },
      { $set: updates },
      { new: true, runValidators: true },
    ).populate('familyUser', 'firstName lastName email').select('familyUser canBook canTrack canView grantedAt');

    if (!access) return res.status(404).json({ message: 'Active family access not found.' });
    res.json({ access });
  } catch (error) {
    logger.error('updatePatientFamilyAccess failed', { ownerId: req.user?._id, error });
    res.status(500).json({ message: 'Could not update family access.' });
  }
};

export const listPatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const access = await PatientFamilyAccess.find({ patient: patient._id, revokedAt: null }).populate('familyUser', 'firstName lastName email').select('familyUser canBook canTrack canView grantedAt').lean();
    res.json({ access });
  } catch (error) { logger.error('listPatientFamilyAccess failed', { ownerId: req.user?._id, error }); res.status(500).json({ message: 'Could not load family access.' }); }
};

export const revokePatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const access = await PatientFamilyAccess.findOneAndUpdate({ _id: req.params.accessId, patient: patient._id, revokedAt: null }, { $set: { revokedAt: new Date(), canBook: false, canTrack: false, canView: false } }, { new: true });
    if (!access) return res.status(404).json({ message: 'Active family access not found.' });
    res.json({ message: 'Family access revoked.' });
  } catch (error) { logger.error('revokePatientFamilyAccess failed', { ownerId: req.user?._id, error }); res.status(500).json({ message: 'Could not revoke family access.' }); }
};
