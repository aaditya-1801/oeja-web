import Volunteer from '../models/Volunteer.js';
import EmergencyRequest from '../models/EmergencyRequest.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const getOrCreateVolunteerProfile = async (req) => {
  let volunteer = await Volunteer.findOne({ user: req.user._id });

  if (!volunteer) {
    volunteer = await Volunteer.create({
      user: req.user._id,
      contact: {
        phone: req.user.phone || '',
        email: req.user.email || '',
      },
    });
  }

  return volunteer;
};

export const updateVolunteerAvailability = async (req, res) => {
  try {
    const volunteer = await getOrCreateVolunteerProfile(req);

    volunteer.isAvailable            = req.body.isAvailable;
    volunteer.availabilityUpdatedAt  = new Date();

    await volunteer.save();

    return res.json({
      isAvailable:           volunteer.isAvailable,
      availabilityUpdatedAt: volunteer.availabilityUpdatedAt,
    });
  } catch (error) {
    logger.error('updateVolunteerAvailability failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const getVolunteerProfile = async (req, res) => {
  try {
    const volunteer = await getOrCreateVolunteerProfile(req);

    return res.json({
      volunteer: {
        id:                    volunteer._id,
        isAvailable:           volunteer.isAvailable,
        availabilityUpdatedAt: volunteer.availabilityUpdatedAt,
        notificationPreferences: volunteer.notificationPreferences,
        location:              volunteer.location,
        lastLocationUpdatedAt: volunteer.lastLocationUpdatedAt,
        isOnAssignment:        volunteer.isOnAssignment,
        activeEmergency:       volunteer.activeEmergency,
      },
    });
  } catch (error) {
    logger.error('getVolunteerProfile failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const updateVolunteerPreferences = async (req, res) => {
  try {
    const volunteer = await getOrCreateVolunteerProfile(req);

    volunteer.notificationPreferences = {
      smsEnabled:   req.body.smsEnabled,
      emailEnabled: req.body.emailEnabled,
      inAppEnabled: req.body.inAppEnabled,
    };

    await volunteer.save();

    return res.json({
      notificationPreferences: volunteer.notificationPreferences,
    });
  } catch (error) {
    logger.error('updateVolunteerPreferences failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const updateVolunteerLocation = async (req, res) => {
  try {
    const volunteer = await getOrCreateVolunteerProfile(req);

    volunteer.location = {
      type:        'Point',
      coordinates: req.body.coordinates,
    };
    volunteer.lastLocationUpdatedAt = new Date();

    await volunteer.save();

    return res.json({
      location:  volunteer.location,
      updatedAt: volunteer.lastLocationUpdatedAt,
    });
  } catch (error) {
    logger.error('updateVolunteerLocation failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const getVolunteerActiveAssignment = async (req, res) => {
  try {
    const volunteer = await getOrCreateVolunteerProfile(req);

    if (!volunteer.activeEmergency) {
      return res.json({ assignment: null });
    }

    const emergency = await EmergencyRequest.findById(volunteer.activeEmergency)
      .populate({ path: 'acceptedVolunteer', populate: { path: 'user', select: 'firstName lastName phone email' } });

    if (!emergency) {
      volunteer.activeEmergency = null;
      volunteer.isOnAssignment  = false;
      await volunteer.save();
      return res.json({ assignment: null });
    }

    return res.json({
      assignment: {
        emergencyId:     emergency._id,
        status:          emergency.status,
        resolvedAddress: emergency.resolvedAddress,
        location:        emergency.location,
        medicalSummary:  emergency.medicalSummary,
        acceptedAt:      emergency.acceptedAt,
      },
    });
  } catch (error) {
    logger.error('getVolunteerActiveAssignment failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};
