import { notifyRemoved } from '../sockets/index.js';
import mongoose from 'mongoose';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import PatientFamilyInvite from '../models/PatientFamilyInvite.js';
import User from '../models/User.js';
import logger from '../utils/logger.js';

const flagsFor = (body) => ({ canBook: Boolean(body.canBook), canTrack: Boolean(body.canTrack), canView: Boolean(body.canView) });
const nameFor = (user) => [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Family member';

export const grantPatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const email = req.body.email.trim().toLowerCase();
    if (email === req.user.email?.toLowerCase()) return res.status(400).json({ message: 'You cannot add your own account as a family member.' });
    const familyUser = await User.findOne({ email, role: 'Patient', status: 'Approved', isActive: true }).select('_id');
    const registered = familyUser && !familyUser._id.equals(req.user._id) && await Patient.exists({ user: familyUser._id });
    const flags = flagsFor(req.body);

    if (registered && Object.values(flags).some(Boolean)) {
      const access = await PatientFamilyAccess.findOneAndUpdate(
        { patient: patient._id, familyUser: familyUser._id },
        { $set: { ownerUser: req.user._id, ...flags, revokedAt: null }, $setOnInsert: { patient: patient._id, familyUser: familyUser._id, grantedAt: new Date() } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      ).select('-__v');
      // An explicit grant to the registered account replaces its pending invitation.
      await PatientFamilyInvite.deleteOne({ patient: patient._id, email });
      return res.status(201).json({ message: 'Family member added. Your selected permissions are active.', access: { _id: access._id, ...flags, grantedAt: access.grantedAt } });
    }

    if (registered && await PatientFamilyAccess.exists({ patient: patient._id, familyUser: familyUser._id, revokedAt: null })) {
      return res.json({ message: 'This member is already connected to your account.' });
    }

    await PatientFamilyInvite.init();
    const invitation = await PatientFamilyInvite.findOneAndUpdate(
      { patient: patient._id, email },
      { $set: flags, $setOnInsert: { patient: patient._id, ownerUser: req.user._id, email } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.status(202).json({
      message: 'Family member added. They can see the connection when they sign in with this email. Permissions require an explicit grant.',
      invitation: { _id: invitation._id, email, ...flags },
    });
  } catch (error) {
    logger.error('grantPatientFamilyAccess failed', { ownerId: req.user?._id, error });
    res.status(500).json({ message: 'Could not save family access.' });
  }
};

export const listPatientFamilyAccess = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const email = req.user.email?.trim().toLowerCase();
    const [access, invitations, incomingGrants, incomingInvites] = await Promise.all([
      PatientFamilyAccess.find({ patient: patient._id, revokedAt: null }).populate('familyUser', 'firstName lastName email').select('familyUser canBook canTrack canView grantedAt').lean(),
      PatientFamilyInvite.find({ patient: patient._id }).select('email canBook canTrack canView createdAt').lean(),
      PatientFamilyAccess.find({ familyUser: req.user._id, revokedAt: null }).populate('ownerUser', 'firstName lastName email').select('patient ownerUser canBook canTrack canView').lean(),
      email ? PatientFamilyInvite.find({ email, ownerUser: { $ne: req.user._id } }).populate('ownerUser', 'firstName lastName email').select('patient ownerUser').lean() : [],
    ]);
    const familyUsers = access.map((item) => item.familyUser?._id).filter(Boolean);
    const profiles = await Patient.find({ user: { $in: familyUsers } }).select('_id user').lean();
    const profileByUser = new Map(profiles.map((item) => [String(item.user), item._id]));
    const connections = new Map();
    for (const invite of incomingInvites) {
      if (invite.ownerUser) connections.set(String(invite.patient), {
        id: invite.patient, name: nameFor(invite.ownerUser), email: invite.ownerUser.email || '',
        pending: true, canBook: false, canTrack: false, canView: false,
      });
    }
    for (const grant of incomingGrants) {
      if (grant.ownerUser) connections.set(String(grant.patient), {
        id: grant.patient, name: nameFor(grant.ownerUser), email: grant.ownerUser.email || '',
        pending: false, ...flagsFor(grant),
      });
    }
    res.json({
      access: access.map((item) => ({ ...item, patientId: profileByUser.get(String(item.familyUser?._id)) || null })),
      invitations,
      connections: [...connections.values()],
    });
  } catch (error) {
    logger.error('listPatientFamilyAccess failed', { ownerId: req.user?._id, error });
    res.status(500).json({ message: 'Could not load family access.' });
  }
};

export const revokePatientFamilyAccess = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.accessId)) return res.status(404).json({ message: 'Family member not found.' });
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const access = await PatientFamilyAccess.findOneAndUpdate({ _id: req.params.accessId, patient: patient._id, revokedAt: null }, { $set: { revokedAt: new Date(), canBook: false, canTrack: false, canView: false } }, { new: true });
    if (access) return res.json({ message: 'Family access revoked.' });
    const invitation = await PatientFamilyInvite.deleteOne({ _id: req.params.accessId, patient: patient._id });
    if (invitation.deletedCount) {
      notifyRemoved('PatientFamilyInvite', { ownerUser: req.user._id, patient: patient._id });
      return res.json({ message: 'Family invitation removed.' });
    }
    return res.status(404).json({ message: 'Family member not found.' });
  } catch (error) {
    logger.error('revokePatientFamilyAccess failed', { ownerId: req.user?._id, error });
    res.status(500).json({ message: 'Could not revoke family access.' });
  }
};

// An explicit reciprocal permission grant can target a connected account even
// when the inviter originally signed up by phone and has no email address.
export const allowFamilyBooking = async (req, res) => {
  try {
    const connectionId = req.params.patientId;
    if (!mongoose.isValidObjectId(connectionId)) return res.status(404).json({ message: 'Family connection not found.' });
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient || patient._id.equals(connectionId)) return res.status(404).json({ message: 'Family connection not found.' });
    const existing = await PatientFamilyAccess.findOne({ patient: connectionId, familyUser: req.user._id, revokedAt: null }).select('ownerUser');
    const email = req.user.email?.trim().toLowerCase();
    const invite = !existing && email ? await PatientFamilyInvite.findOne({ patient: connectionId, email }).select('ownerUser') : null;
    const connected = existing || invite;
    if (!connected || !await User.exists({ _id: connected.ownerUser, role: 'Patient', status: 'Approved', isActive: true })
      || !await Patient.exists({ _id: connectionId, user: connected.ownerUser })) {
      return res.status(404).json({ message: 'Family connection not found.' });
    }
    await PatientFamilyAccess.findOneAndUpdate(
      { patient: patient._id, familyUser: connected.ownerUser },
      { $set: { ownerUser: req.user._id, canBook: true, canTrack: true, revokedAt: null },
        $setOnInsert: { patient: patient._id, familyUser: connected.ownerUser, canView: false, grantedAt: new Date() } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
    const other = await User.findById(connected.ownerUser).select('email');
    if (other?.email) await PatientFamilyInvite.deleteOne({ patient: patient._id, email: other.email.toLowerCase() });
    return res.json({ message: 'Your family member can now book and track Rekha visits for you.' });
  } catch (error) {
    logger.error('allowFamilyBooking failed', { ownerId: req.user?._id, error });
    return res.status(500).json({ message: 'Could not authorize family booking.' });
  }
};

export const updatePatientFamilyAccess = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.accessId)) return res.status(404).json({ message: 'Family member not found.' });
    const patient = await Patient.findOne({ user: req.user._id }).select('_id');
    if (!patient) return res.status(404).json({ message: 'Patient profile not found.' });
    const flags = flagsFor(req.body);
    if (Object.values(flags).some(Boolean)) {
      const updated = await PatientFamilyAccess.findOneAndUpdate({ _id: req.params.accessId, patient: patient._id, revokedAt: null },
        { $set: flags }, { new: true, runValidators: true });
      if (updated) return res.json({ message: 'Family permissions updated.' });
    } else if (await PatientFamilyAccess.exists({ _id: req.params.accessId, patient: patient._id, revokedAt: null })) {
      return res.status(400).json({ message: 'Use Revoke access to remove all permissions.' });
    }
    const invite = await PatientFamilyInvite.findOneAndUpdate({ _id: req.params.accessId, patient: patient._id }, { $set: flags }, { new: true, runValidators: true });
    if (!invite) return res.status(404).json({ message: 'Family member not found.' });
    return res.json({ message: 'Invitation preferences saved. No access has been activated.' });
  } catch (error) {
    logger.error('updatePatientFamilyAccess failed', { ownerId: req.user?._id, error });
    return res.status(500).json({ message: 'Could not update family permissions.' });
  }
};
