import Volunteer from '../models/Volunteer.js';
import EmergencyRequest from '../models/EmergencyRequest.js';
import { OPEN_VOLUNTEER_ACTIONS } from '../services/emergency.service.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const getOrCreateVolunteerProfile = async (req) => {
  const query = { user: req.user._id };
  const volunteer = await Volunteer.findOne(query);

  return volunteer || Volunteer.findOneAndUpdate(query, {
    $setOnInsert: {
      contact: {
        phone: req.user.phone || '',
        email: req.user.email || '',
      },
    },
  }, { upsert: true, new: true, setDefaultsOnInsert: true });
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

    if (volunteer.activeEmergency) {
      const emergency = await EmergencyRequest.findOne({
        _id: volunteer.activeEmergency,
        acceptedVolunteer: volunteer._id,
        status: 'Accepted',
      }).select('status resolvedAddress location medicalSummary acceptedAt').lean();

      if (emergency) {
        const { _id, status, resolvedAddress, location, medicalSummary, acceptedAt } = emergency;
        return res.json({
          assignment: { emergencyId: _id, status, resolvedAddress, location, medicalSummary, acceptedAt },
          offers: [],
        });
      }

      await Volunteer.updateOne(
        { _id: volunteer._id, activeEmergency: volunteer.activeEmergency },
        { $set: { activeEmergency: null, isOnAssignment: false } },
      );
    }

    const dispatch = { volunteer: volunteer._id, action: { $in: OPEN_VOLUNTEER_ACTIONS } };
    const requests = await EmergencyRequest.find({
      status: 'Notified',
      acceptedVolunteer: null,
      dispatchLogs: { $elemMatch: dispatch },
    }, { dispatchLogs: { $elemMatch: dispatch } }).sort({ createdAt: -1 }).limit(25).lean();

    // Only the accepted volunteer receives the exact location and medical summary.
    const offers = requests.map(({ _id, dispatchLogs: [offer] }) => ({
      emergencyId: _id,
      action: offer.action,
      distanceKm: offer.distanceKm,
      notifiedAt: offer.notifiedAt,
    }));
    return res.json({ assignment: null, offers });
  } catch (error) {
    logger.error('getVolunteerActiveAssignment failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};
