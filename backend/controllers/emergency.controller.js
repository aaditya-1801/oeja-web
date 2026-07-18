import Volunteer from '../models/Volunteer.js';
import EmergencyRequest from '../models/EmergencyRequest.js';
import { sendRealTimeNotification } from '../sockets/notification.socket.js';
import {
  appendAuditForActor,
  createTrackingKey,
  dispatchEmergency,
  findOpenDuplicateEmergency,
  markVolunteerAction,
  notifyRequesterAccepted,
} from '../services/emergency.service.js';
import logger from '../utils/logger.js';

const clientMessage = (err) =>
  process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message;

const canAccessEmergencyStatus = (req, emergency, trackingKey) => {
  if (req.user?.role === 'Admin') return true;

  if (req.user && emergency.requesterUser?.toString() === req.user._id.toString()) {
    return true;
  }

  if (req.guest && emergency.requesterGuest?.toString() === req.guest._id.toString()) {
    return true;
  }

  if (trackingKey && emergency.trackingKey && trackingKey === emergency.trackingKey) {
    return true;
  }

  // Allow the accepted volunteer to view the status of this emergency
  const acceptedVolUser = emergency.acceptedVolunteer?.user?._id || emergency.acceptedVolunteer?.user;
  if (req.user && acceptedVolUser?.toString() === req.user._id.toString()) {
    return true;
  }

  return false;
};

const canStopEmergency = (req, emergency, trackingKey) => {
  if (req.user && emergency.requesterUser?.toString() === req.user._id.toString()) {
    return true;
  }

  if (req.guest && emergency.requesterGuest?.toString() === req.guest._id.toString()) {
    return true;
  }

  if (trackingKey && emergency.trackingKey && trackingKey === emergency.trackingKey) {
    return true;
  }

  return false;
};

const statusResponse = (emergency) => ({
  emergencyId:    emergency._id,
  status:         emergency.status,
  resolvedAddress: emergency.resolvedAddress,
  currentTier:    emergency.currentTier,
  notifiedCount:  emergency.dispatchLogs.length,
  acceptedVolunteer: emergency.acceptedVolunteer?.user
    ? {
        id:        emergency.acceptedVolunteer._id,
        firstName: emergency.acceptedVolunteer.user.firstName,
        lastName:  emergency.acceptedVolunteer.user.lastName,
        phone:     emergency.acceptedVolunteer.user.phone,
      }
    : null,
  timeline: emergency.timeline,
});

export const createEmergencyRequest = async (req, res) => {
  try {
    const requesterUserId  = req.user?._id || null;
    const requesterGuestId = req.guest?._id || null;

    if (!requesterUserId && !requesterGuestId && (!req.body.guestName || !req.body.guestPhone)) {
      return res.status(400).json({
        message: 'Guest name and phone are required when not authenticated.',
      });
    }

    const existingByKey = await EmergencyRequest.findOne({
      idempotencyKey: req.body.idempotencyKey,
      ...(requesterUserId  ? { requesterUser:  requesterUserId  } : {}),
      ...(requesterGuestId ? { requesterGuest: requesterGuestId } : {}),
      ...(!requesterUserId && !requesterGuestId ? { requesterPhone: req.body.guestPhone } : {}),
    }).populate({ path: 'acceptedVolunteer', populate: { path: 'user', select: 'firstName lastName phone' } });

    if (existingByKey) {
      return res.status(200).json({
        ...statusResponse(existingByKey),
        duplicate: true,
      });
    }

    const duplicate = await findOpenDuplicateEmergency({
      requesterUserId,
      requesterGuestId,
      locationCoordinates: [req.body.location.longitude, req.body.location.latitude],
    });

    if (duplicate) {
      return res.status(200).json({
        ...statusResponse(duplicate),
        duplicate: true,
      });
    }

    const emergency = await EmergencyRequest.create({
      requesterType:   requesterUserId ? 'User' : 'Guest',
      requesterUser:   requesterUserId,
      requesterGuest:  requesterGuestId,
      requesterName:   req.user
        ? `${req.user.firstName} ${req.user.lastName}`.trim()
        : req.guest?.name || req.body.guestName,
      requesterPhone:  req.user?.phone || req.guest?.phone || req.body.guestPhone,
      location: {
        type:        'Point',
        coordinates: [req.body.location.longitude, req.body.location.latitude],
      },
      resolvedAddress: req.body.resolvedAddress,
      manualAddress:   req.body.manualAddress || '',
      medicalSummary:  req.body.medicalSummary || '',
      idempotencyKey:  req.body.idempotencyKey,
      trackingKey:     req.user || req.guest ? '' : createTrackingKey(),
      timeline:        [{ event: 'emergency.created', metadata: {}, occurredAt: new Date() }],
      auditTrail:      [],
    });

    appendAuditForActor(emergency, 'emergency.created', req, 'Emergency request created');
    await emergency.save();

    const dispatched = await dispatchEmergency(emergency);

    return res.status(201).json({
      emergencyId:            dispatched._id,
      status:                 dispatched.status,
      resolvedAddress:        dispatched.resolvedAddress,
      currentTier:            dispatched.currentTier,
      estimatedNotifiedCount: dispatched.estimatedNotifiedCount,
      trackingKey:            dispatched.trackingKey || undefined,
    });
  } catch (error) {
    logger.error('createEmergencyRequest failed', {
      userId:  req.user?._id,
      guestId: req.guest?._id,
      error,
    });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const getEmergencyStatus = async (req, res) => {
  try {
    const emergency = await EmergencyRequest.findById(req.params.id)
      .populate({ path: 'acceptedVolunteer', populate: { path: 'user', select: 'firstName lastName phone email' } });

    if (!emergency) {
      return res.status(404).json({ message: 'Emergency request not found' });
    }

    const trackingKey = req.headers['x-emergency-tracking-key'];

    if (!canAccessEmergencyStatus(req, emergency, trackingKey)) {
      return res.status(403).json({ message: 'Not authorized to view this emergency status' });
    }

    appendAuditForActor(emergency, 'emergency.status_viewed', req, 'Emergency status viewed');
    await emergency.save();

    return res.json(statusResponse(emergency));
  } catch (error) {
    logger.error('getEmergencyStatus failed', { emergencyId: req.params.id, error });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const respondToEmergency = async (req, res) => {
  try {
    const volunteer = await Volunteer.findOne({ user: req.user._id }).populate('user', 'firstName lastName phone email');
    if (!volunteer) {
      return res.status(404).json({ message: 'Volunteer profile not found' });
    }

    const emergency = await EmergencyRequest.findById(req.params.id)
      .populate({ path: 'acceptedVolunteer', populate: { path: 'user', select: 'firstName lastName phone email' } });

    if (!emergency) {
      return res.status(404).json({ message: 'Emergency request not found' });
    }

    const dispatchLog = emergency.dispatchLogs.find(
      (entry) => entry.volunteer.toString() === volunteer._id.toString()
    );

    if (!dispatchLog && req.body.action !== 'close') {
      return res.status(403).json({ message: 'You are not part of this emergency dispatch' });
    }

    if (req.body.action === 'acknowledge') {
      markVolunteerAction(emergency, volunteer._id, 'acknowledge');
      appendAuditForActor(emergency, 'emergency.acknowledged', req, 'Volunteer acknowledged request');
      await emergency.save();

      return res.json({
        status:     emergency.status,
        assignment: 'acknowledged',
      });
    }

    if (req.body.action === 'decline') {
      markVolunteerAction(emergency, volunteer._id, 'decline');
      appendAuditForActor(emergency, 'emergency.declined', req, 'Volunteer declined request');
      await emergency.save();

      return res.json({
        status:     emergency.status,
        assignment: 'declined',
      });
    }

    if (req.body.action === 'accept') {
      if (emergency.acceptedVolunteer && emergency.acceptedVolunteer._id.toString() !== volunteer._id.toString()) {
        return res.status(409).json({ message: 'Emergency already accepted by another volunteer' });
      }

      emergency.acceptedVolunteer = volunteer._id;
      emergency.acceptedAt        = new Date();
      emergency.status            = 'Accepted';
      markVolunteerAction(emergency, volunteer._id, 'accept');
      emergency.timeline.push({ event: 'emergency.accepted', metadata: { volunteerId: volunteer._id }, occurredAt: new Date() });
      appendAuditForActor(emergency, 'emergency.accepted', req, 'Volunteer accepted emergency');

      volunteer.isOnAssignment  = true;
      volunteer.activeEmergency = emergency._id;
      volunteer.isAvailable     = false;
      await volunteer.save();
      await emergency.save();

      await notifyRequesterAccepted(emergency, volunteer.user);

      // Full details are released in-app only after acceptance.
      sendRealTimeNotification(volunteer.user._id.toString(), `Emergency accepted. Full details: ${emergency.resolvedAddress}. ${emergency.medicalSummary || ''}`.trim());

      return res.json({
        status:     emergency.status,
        emergencyId: emergency._id,
        assignment: 'accepted',
        details: {
          resolvedAddress: emergency.resolvedAddress,
          location:        emergency.location,
          medicalSummary:  emergency.medicalSummary,
        },
      });
    }

    if (req.body.action === 'close') {
      if (!emergency.acceptedVolunteer || emergency.acceptedVolunteer._id.toString() !== volunteer._id.toString()) {
        return res.status(403).json({ message: 'Only the accepted volunteer can close this emergency' });
      }

      emergency.status   = 'Closed';
      emergency.closedAt = new Date();
      emergency.timeline.push({ event: 'emergency.closed', metadata: { volunteerId: volunteer._id }, occurredAt: new Date() });
      appendAuditForActor(emergency, 'emergency.closed', req, 'Emergency closed by volunteer');
      await emergency.save();

      volunteer.isOnAssignment  = false;
      volunteer.activeEmergency = null;
      await volunteer.save();

      if (emergency.requesterUser) {
        sendRealTimeNotification(emergency.requesterUser.toString(), 'Your emergency request has been marked as closed.');
      }

      return res.json({
        status:      emergency.status,
        emergencyId: emergency._id,
      });
    }

    return res.status(400).json({ message: 'Unsupported action' });
  } catch (error) {
    logger.error('respondToEmergency failed', {
      emergencyId: req.params.id,
      userId:      req.user?._id,
      action:      req.body?.action,
      error,
    });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const stopEmergencyRequest = async (req, res) => {
  try {
    const emergency = await EmergencyRequest.findById(req.params.id)
      .populate({ path: 'acceptedVolunteer', populate: { path: 'user', select: 'firstName lastName phone email' } });

    if (!emergency) {
      return res.status(404).json({ message: 'Emergency request not found' });
    }

    const trackingKey = req.headers['x-emergency-tracking-key'];

    if (!canStopEmergency(req, emergency, trackingKey)) {
      return res.status(403).json({ message: 'Not authorized to stop this emergency' });
    }

    if (emergency.status === 'Closed') {
      return res.status(200).json({
        message:     'Emergency is already closed',
        emergencyId: emergency._id,
        status:      emergency.status,
      });
    }

    if (emergency.acceptedVolunteer?._id) {
      const volunteer = await Volunteer.findById(emergency.acceptedVolunteer._id);
      if (volunteer) {
        volunteer.isOnAssignment  = false;
        volunteer.activeEmergency = null;
        await volunteer.save();

        if (volunteer.user) {
          sendRealTimeNotification(
            volunteer.user.toString(),
            'Emergency request was stopped by the requester.'
          );
        }
      }
    }

    emergency.status   = 'Closed';
    emergency.closedAt = new Date();
    emergency.timeline.push({
      event:    'emergency.closed',
      metadata: { closedBy: req.user ? 'Patient' : 'Requester', reason: 'Stopped by requester' },
      occurredAt: new Date(),
    });
    appendAuditForActor(emergency, 'emergency.closed', req, 'Emergency stopped by requester');
    await emergency.save();

    return res.json({
      message:     'Emergency stopped successfully',
      emergencyId: emergency._id,
      status:      emergency.status,
    });
  } catch (error) {
    logger.error('stopEmergencyRequest failed', {
      emergencyId: req.params.id,
      userId:      req.user?._id,
      error,
    });
    return res.status(500).json({ message: clientMessage(error) });
  }
};
