import mongoose from 'mongoose';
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
  notifyVolunteerAssignmentChanged,
  OPEN_VOLUNTEER_ACTIONS,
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

const emergencyResponse = (statusCode, message) => ({ statusCode, body: { message } });

const acceptedAssignment = (emergency) => ({
  status: emergency.status,
  emergencyId: emergency._id,
  assignment: 'accepted',
  details: {
    resolvedAddress: emergency.resolvedAddress,
    location: emergency.location,
    medicalSummary: emergency.medicalSummary,
  },
});

const recordClosure = async (emergency, volunteer, req, session, metadata, details) => {
  emergency.status = 'Closed';
  emergency.closedAt = new Date();
  emergency.timeline.push({ event: 'emergency.closed', metadata, occurredAt: new Date() });
  appendAuditForActor(emergency, 'emergency.closed', req, details);
  await emergency.save({ session });

  if (volunteer) {
    await Volunteer.updateOne(
      { _id: volunteer, activeEmergency: emergency._id },
      { $set: { isOnAssignment: false, activeEmergency: null } },
      { session },
    );
  }
};

export const respondToEmergency = async (req, res) => {
  const { action } = req.body;
  try {
    // Claiming an emergency and marking the volunteer busy must succeed together.
    // A concurrent accept or cancellation retries against the committed records.
    const result = await mongoose.connection.transaction(async (session) => {
      const volunteer = await Volunteer.findOne({ user: req.user._id }).session(session);
      if (!volunteer) return emergencyResponse(404, 'Volunteer profile not found');

      const emergency = await EmergencyRequest.findById(req.params.id).session(session);
      if (!emergency) return emergencyResponse(404, 'Emergency request not found');

      const isAcceptedVolunteer = emergency.acceptedVolunteer?.equals(volunteer._id);
      if (action === 'close') {
        if (!isAcceptedVolunteer) return emergencyResponse(403, 'Only the accepted volunteer can close this emergency');
        if (emergency.status === 'Closed') {
          return { statusCode: 200, body: { status: emergency.status, emergencyId: emergency._id } };
        }
        if (emergency.status !== 'Accepted') return emergencyResponse(409, 'This assignment is no longer active');

        await recordClosure(emergency, volunteer._id, req, session, { volunteerId: volunteer._id }, 'Emergency closed by volunteer');
        return { statusCode: 200, body: { status: emergency.status, emergencyId: emergency._id }, changed: emergency };
      }

      const dispatch = emergency.dispatchLogs.find((entry) => entry.volunteer.equals(volunteer._id));
      if (!dispatch) return emergencyResponse(403, 'You are not part of this emergency dispatch');

      if (action === 'accept' && isAcceptedVolunteer && emergency.status === 'Accepted') {
        return { statusCode: 200, body: acceptedAssignment(emergency) };
      }
      if (emergency.status !== 'Notified' || emergency.acceptedVolunteer) {
        return emergencyResponse(409, 'This emergency offer is no longer available');
      }

      const completedAction = action === 'acknowledge' ? 'Acknowledged' : 'Declined';
      if (action !== 'accept' && dispatch.action === completedAction) {
        return { statusCode: 200, body: { status: emergency.status, assignment: completedAction.toLowerCase() } };
      }
      if (!OPEN_VOLUNTEER_ACTIONS.includes(dispatch.action)) {
        return emergencyResponse(409, 'This emergency offer is no longer available');
      }

      if (action === 'accept') {
        if (volunteer.isOnAssignment || volunteer.activeEmergency) {
          return emergencyResponse(409, 'Close your active assignment before accepting another offer');
        }

        emergency.acceptedVolunteer = volunteer._id;
        emergency.acceptedAt = new Date();
        emergency.status = 'Accepted';
        markVolunteerAction(emergency, volunteer._id, action);
        emergency.timeline.push({ event: 'emergency.accepted', metadata: { volunteerId: volunteer._id }, occurredAt: new Date() });
        appendAuditForActor(emergency, 'emergency.accepted', req, 'Volunteer accepted emergency');

        volunteer.isOnAssignment = true;
        volunteer.activeEmergency = emergency._id;
        volunteer.isAvailable = false;
        await volunteer.save({ session });
        await emergency.save({ session });
        return { statusCode: 200, body: acceptedAssignment(emergency), changed: emergency };
      }

      markVolunteerAction(emergency, volunteer._id, action);
      const response = completedAction.toLowerCase();
      appendAuditForActor(emergency, `emergency.${response}`, req, `Volunteer ${response} request`);
      await emergency.save({ session });
      return { statusCode: 200, body: { status: emergency.status, assignment: response }, changed: emergency };
    });

    if (result.changed) {
      await notifyVolunteerAssignmentChanged(result.changed);
      if (action === 'accept') {
        // Deliver notifications after commit, without turning a committed acceptance into an error.
        await notifyRequesterAccepted(result.changed, req.user).catch((error) => {
          logger.warn('Could not notify requester of accepted emergency', { emergencyId: result.changed._id, error });
        });
      } else if (action === 'close' && result.changed.requesterUser) {
        sendRealTimeNotification(result.changed.requesterUser.toString(), 'Your emergency request has been marked as closed.');
      }
    }

    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    logger.error('respondToEmergency failed', {
      emergencyId: req.params.id,
      userId: req.user?._id,
      action,
      error,
    });
    return res.status(500).json({ message: clientMessage(error) });
  }
};

export const stopEmergencyRequest = async (req, res) => {
  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const emergency = await EmergencyRequest.findById(req.params.id).session(session);
      if (!emergency) return emergencyResponse(404, 'Emergency request not found');

      if (!canStopEmergency(req, emergency, req.headers['x-emergency-tracking-key'])) {
        return emergencyResponse(403, 'Not authorized to stop this emergency');
      }
      if (emergency.status === 'Closed') {
        return {
          statusCode: 200,
          body: { message: 'Emergency is already closed', emergencyId: emergency._id, status: emergency.status },
        };
      }

      const volunteer = emergency.acceptedVolunteer
        ? await Volunteer.findById(emergency.acceptedVolunteer).select('user').session(session)
        : null;
      await recordClosure(emergency, volunteer?._id, req, session, {
        closedBy: req.user ? 'Patient' : 'Requester',
        reason: 'Stopped by requester',
      }, 'Emergency stopped by requester');

      return {
        statusCode: 200,
        body: { message: 'Emergency stopped successfully', emergencyId: emergency._id, status: emergency.status },
        changed: emergency,
        notifyUser: volunteer?.user,
      };
    });

    if (result.changed) await notifyVolunteerAssignmentChanged(result.changed);
    if (result.notifyUser) sendRealTimeNotification(String(result.notifyUser), 'Emergency request was stopped by the requester.');
    return res.status(result.statusCode).json(result.body);
  } catch (error) {
    logger.error('stopEmergencyRequest failed', {
      emergencyId: req.params.id,
      userId: req.user?._id,
      error,
    });
    return res.status(500).json({ message: clientMessage(error) });
  }
};
