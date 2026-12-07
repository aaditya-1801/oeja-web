import crypto from 'crypto';
import EmergencyRequest from '../models/EmergencyRequest.js';
import Volunteer from '../models/Volunteer.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import { emitEmergencyEventToUser } from '../sockets/emergency.socket.js';
import { sendEmailNotification } from './email.service.js';
import { sendSms } from './sms.service.js';
import logger from '../utils/logger.js';

const TOP_VOLUNTEER_CAP = Number(process.env.EMERGENCY_TOP_VOLUNTEER_CAP || 5);
const TIER_RADII_KM = [5, 10, 20];
export const OPEN_VOLUNTEER_ACTIONS = ['Pending', 'Acknowledged'];

export const createTrackingKey = () => crypto.randomBytes(16).toString('hex');

export const haversineDistanceKm = (fromCoords, toCoords) => {
  const [lon1, lat1] = fromCoords;
  const [lon2, lat2] = toCoords;

  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
};

export const findOpenDuplicateEmergency = async ({ requesterUserId, requesterGuestId, locationCoordinates }) => {
  const createdAfter = new Date(Date.now() - 10 * 60 * 1000);
  const query = {
    createdAt: { $gte: createdAfter },
    status: { $in: ['Created', 'Matched', 'Notified', 'Escalated', 'Accepted'] },
  };

  if (requesterUserId) {
    query.requesterUser = requesterUserId;
  } else if (requesterGuestId) {
    query.requesterGuest = requesterGuestId;
  } else {
    return null;
  }

  const candidates = await EmergencyRequest.find(query)
    .sort({ createdAt: -1 })
    .limit(5);

  for (const candidate of candidates) {
    const distanceKm = haversineDistanceKm(candidate.location.coordinates, locationCoordinates);
    if (distanceKm <= 0.2) {
      return candidate;
    }
  }

  return null;
};

const getApprovedVolunteerUserIds = async () => {
  const users = await User.find({
    role:     'Volunteer',
    status:   'Approved',
    isActive: true,
  }).select('_id');

  return users.map((user) => user._id);
};

export const findNearbyVolunteers = async ({
  locationCoordinates,
  radiusKm,
  limit,
  excludeVolunteerIds,
}) => {
  const approvedUserIds = await getApprovedVolunteerUserIds();

  if (!approvedUserIds.length) {
    return [];
  }

  const volunteers = await Volunteer.find({
    user:          { $in: approvedUserIds },
    isAvailable:   true,
    isOnAssignment: false,
    lastLocationUpdatedAt: { $type: 'date' },
    _id:           { $nin: excludeVolunteerIds || [] },
    location: {
      $nearSphere: {
        $geometry: { type: 'Point', coordinates: locationCoordinates },
        $maxDistance: radiusKm * 1000,
      },
    },
  })
    .populate('user', 'firstName lastName phone email')
    .limit(limit);

  return volunteers.map((volunteer) => ({
    volunteer,
    distanceKm: haversineDistanceKm(locationCoordinates, volunteer.location.coordinates),
  }));
};

const createDispatch = ({ volunteer, distanceKm, tierKm }) => {
  const notifiedAt = new Date();
  return {
    volunteer: volunteer._id,
    distanceKm,
    tierKm,
    channels: {
      inApp: { attempted: false, delivered: false, error: '' },
      sms:   { attempted: false, delivered: false, error: '' },
      email: { attempted: false, delivered: false, error: '' },
    },
    notifiedAt,
    action:     'Pending',
    actionAt:   null,
    pushNotification: { nextAttemptAt: notifiedAt, attempts: 0 },
  };
};

/** Channel failures are independent and recorded in the dispatch log. */
const notifyVolunteer = async ({ emergency, volunteer, dispatch }) => {
  const { distanceKm } = dispatch;
  const roundedDistance  = Math.max(0.1, Number(distanceKm.toFixed(1)));
  const limitedMessage   = `Emergency alert ${roundedDistance} km away.`;

  // ── In-app notification ───────────────────────────────────────────────────
  if (volunteer.notificationPreferences.inAppEnabled && volunteer.user?._id) {
    dispatch.channels.inApp.attempted = true;
    try {
      await Notification.create({
        recipient: volunteer.user._id,
        message:   `${limitedMessage} Open the app to acknowledge or accept.`,
        type:      'Emergency',
        relatedId: emergency._id,
      });
      sendRealTimeNotification(volunteer.user._id.toString(), `${limitedMessage} Open the app to acknowledge or accept.`);
      dispatch.channels.inApp.delivered = true;
      logger.info('Emergency in-app notification delivered', {
        volunteerId: volunteer._id,
        emergencyId: emergency._id,
      });
    } catch (error) {
      dispatch.channels.inApp.error = error.message;
      // Log so engineers can see channel-level failures in server logs, not just
      // in the dispatch log embedded in the MongoDB document.
      logger.warn('Emergency in-app notification failed', {
        volunteerId: volunteer._id,
        emergencyId: emergency._id,
        error,
      });
    }
  }

  // ── SMS notification ──────────────────────────────────────────────────────
  if (volunteer.notificationPreferences.smsEnabled && volunteer.contact?.phone) {
    dispatch.channels.sms.attempted = true;
    try {
      await sendSms(volunteer.contact.phone, `${limitedMessage} Reply in app to respond.`);
      dispatch.channels.sms.delivered = true;
    } catch (error) {
      dispatch.channels.sms.error = error.message;
      logger.warn('Emergency SMS notification failed', {
        volunteerId: volunteer._id,
        emergencyId: emergency._id,
        error,
      });
    }
  }

  // ── Email notification ────────────────────────────────────────────────────
  if (volunteer.notificationPreferences.emailEnabled && volunteer.contact?.email) {
    dispatch.channels.email.attempted = true;
    try {
      await sendEmailNotification(
        volunteer.contact.email,
        'Emergency Volunteer Alert',
        `${limitedMessage} Please open OejaSwasthSetu and respond if you can assist.`
      );
      dispatch.channels.email.delivered = true;
    } catch (error) {
      dispatch.channels.email.error = error.message;
      logger.warn('Emergency email notification failed', {
        volunteerId: volunteer._id,
        emergencyId: emergency._id,
        error,
      });
    }
  }

  await EmergencyRequest.updateOne(
    { _id: emergency._id, 'dispatchLogs.volunteer': volunteer._id },
    { $set: { 'dispatchLogs.$.channels': dispatch.channels } },
  );
};

const pushTimelineEvent = (emergency, event, metadata = {}) => {
  emergency.timeline.push({
    event,
    metadata,
    occurredAt: new Date(),
  });
};

const pushAuditEvent = (emergency, event, actorType, actorRef, actorRole, details) => {
  emergency.auditTrail.push({
    event,
    actorType,
    actorRef,
    actorRole,
    details,
    createdAt: new Date(),
  });
};

const emitStatusToRequester = (emergency, event, details = {}) => {
  if (!emergency.requesterUser) return;

  emitEmergencyEventToUser(emergency.requesterUser.toString(), 'emergency.status', {
    emergencyId:            emergency._id,
    event,
    status:                 emergency.status,
    currentTier:            emergency.currentTier,
    estimatedNotifiedCount: emergency.estimatedNotifiedCount,
    details,
  });
};

export const notifyVolunteerAssignmentChanged = async (emergency) => {
  const volunteerIds = emergency.dispatchLogs.map(({ volunteer }) => volunteer);
  if (emergency.acceptedVolunteer) volunteerIds.push(emergency.acceptedVolunteer);
  if (!volunteerIds.length) return;

  try {
    const volunteers = await Volunteer.find({ _id: { $in: volunteerIds } }).select('user').lean();
    for (const volunteer of volunteers) {
      emitEmergencyEventToUser(String(volunteer.user), 'volunteer.assignment-changed', {});
    }
  } catch (error) {
    logger.warn('Volunteer assignment update could not be broadcast', { emergencyId: emergency._id, error });
  }
};

export const dispatchEmergency = async (emergency) => {
  let targets = [];
  const matchedSet   = new Set((emergency.matchedVolunteers || []).map((id) => id.toString()));

  for (const tierKm of TIER_RADII_KM) {
    const excludeIds = Array.from(matchedSet);
    const nearby     = await findNearbyVolunteers({
      locationCoordinates: emergency.location.coordinates,
      radiusKm:            tierKm,
      limit:               TOP_VOLUNTEER_CAP,
      excludeVolunteerIds: excludeIds,
    });

    emergency.currentTier = tierKm;

    if (!nearby.length) {
      emergency.status = 'Escalated';
      emergency.escalationHistory.push({
        event:    'emergency.escalated',
        metadata: { tierKm, reason: 'No volunteers found' },
        occurredAt: new Date(),
      });
      pushTimelineEvent(emergency, 'emergency.escalated', { tierKm, reason: 'No volunteers found' });
      emitStatusToRequester(emergency, 'emergency.escalated', { tierKm });
      continue;
    }

    emergency.status = 'Matched';
    pushTimelineEvent(emergency, 'emergency.matched', { tierKm, count: nearby.length });

    targets = nearby.map((item) => {
      matchedSet.add(item.volunteer._id.toString());
      return { volunteer: item.volunteer, dispatch: createDispatch({ ...item, tierKm }) };
    });

    emergency.dispatchLogs.push(...targets.map(({ dispatch }) => dispatch));
    emergency.matchedVolunteers         = Array.from(matchedSet);
    emergency.estimatedNotifiedCount    = emergency.dispatchLogs.length;
    emergency.status                    = 'Notified';

    pushTimelineEvent(emergency, 'emergency.notified', {
      tierKm,
      notifiedCount: targets.length,
    });

    emitStatusToRequester(emergency, 'emergency.notified', {
      tierKm,
      notifiedCount: targets.length,
    });

    logger.info('Emergency dispatched successfully', {
      emergencyId:   emergency._id,
      tierKm,
      notifiedCount: targets.length,
    });

    break;
  }

  if (!targets.length) {
    pushTimelineEvent(emergency, 'emergency.closed', { reason: 'No available volunteers' });
    logger.warn('Emergency dispatch exhausted all tiers — no volunteers available', {
      emergencyId: emergency._id,
    });
  }

  // Publish the offer before sending alerts so the phone can open it immediately.
  emergency.$where = { status: 'Created' };
  try {
    await emergency.save();
  } catch (error) {
    if (error.name === 'DocumentNotFoundError' || error.name === 'VersionError') {
      const latest = await EmergencyRequest.findById(emergency._id);
      if (latest?.status === 'Closed') return latest;
    }
    throw error;
  }
  await notifyVolunteerAssignmentChanged(emergency);
  await Promise.all(targets.map(({ volunteer, dispatch }) =>
    notifyVolunteer({ emergency, volunteer, dispatch }).catch((error) => {
      logger.warn('Could not save volunteer notification results', { emergencyId: emergency._id, errorName: error.name });
    })
  ));
  return emergency;
};

export const markVolunteerAction = (emergency, volunteerId, action) => {
  const log = emergency.dispatchLogs.find(
    (entry) => entry.volunteer.toString() === volunteerId.toString()
  );

  if (log) {
    if (action === 'acknowledge') {
      log.action = 'Acknowledged';
    }
    if (action === 'accept') {
      log.action = 'Accepted';
    }
    if (action === 'decline') {
      log.action = 'Declined';
    }
    log.actionAt = new Date();
  }
};

export const notifyRequesterAccepted = async (emergency, volunteerUser) => {
  const message = `A volunteer has accepted your emergency request. ${volunteerUser.firstName} ${volunteerUser.lastName} is on the way.`;

  if (emergency.requesterUser) {
    await Notification.create({
      recipient: emergency.requesterUser,
      message,
      type:      'Emergency',
      relatedId: emergency._id,
    });

    sendRealTimeNotification(emergency.requesterUser.toString(), message);
    emitStatusToRequester(emergency, 'emergency.accepted', {
      volunteerName: `${volunteerUser.firstName} ${volunteerUser.lastName}`,
    });
  }
};

export const appendAuditForActor = (emergency, event, req, details) => {
  if (req.user) {
    pushAuditEvent(emergency, event, 'User', req.user._id, req.user.role, details);
    return;
  }

  if (req.guest) {
    pushAuditEvent(emergency, event, 'Guest', req.guest._id, 'Guest', details);
    return;
  }

  pushAuditEvent(emergency, event, 'System', null, 'System', details);
};
