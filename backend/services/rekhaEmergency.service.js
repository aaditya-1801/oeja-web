import RekhaBooking from '../models/RekhaBooking.js';
import RekhaEmergencyIncident from '../models/RekhaEmergencyIncident.js';
import { recordVisitStepDirect } from './visitStep.service.js';
import { dispatchRekhaNotification, emitRekhaEvent, sendRekhaSmsUpdate } from './rekhaNotification.service.js';

/**
 * Blueprint Slide 3, 7, 11: Emergency Sequence
 *   1. Worker calls 108 first
 *   2. Taps Emergency in app (SOS available on both Worker & Family apps)
 *   3. Family & Ops Safety Desk alerted immediately with live GPS (chat & masked calls stay open)
 *   4. Ops follows up & coordinates till resolved
 */
export const triggerRekhaEmergency = async ({
  bookingId,
  user,
  called108First = false,
  gps = null,
  description = '',
  now = new Date(),
}) => {
  const booking = await RekhaBooking.findById(bookingId).populate({ path: 'helper', select: 'user' });
  if (!booking) throw Object.assign(new Error('Booking not found.'), { status: 404 });

  const role = user.role === 'Helper' ? 'Helper' : 'Patient';
  const incident = await RekhaEmergencyIncident.create({
    booking: booking._id,
    helper: booking.helper?._id || null,
    triggeredByUser: user._id,
    triggeredByRole: role,
    called108First: Boolean(called108First),
    called108At: called108First ? now : null,
    gps: gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)
      ? { lat: gps.lat, lng: gps.lng }
      : (booking.tripTimer?.lastKnownGps || { lat: null, lng: null }),
    description: String(description || 'Emergency triggered during Rekha visit').trim(),
    status: 'active',
    opsTimeline: [{
      note: called108First
        ? '108 called first. Emergency SOS raised with live location.'
        : 'Emergency SOS raised — Ops instructing immediate 108 call.',
      actorUser: user._id,
      actorRole: role,
      occurredAt: now,
    }],
  });

  booking.hasActiveEmergency = true;
  if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lng)) {
    booking.tripTimer.lastKnownGps = { lat: gps.lat, lng: gps.lng, updatedAt: now };
  }
  await booking.save();

  await recordVisitStepDirect({
    bookingId: booking._id,
    step: 'emergency_triggered',
    actorUserId: user._id,
    actorRole: role,
    occurredAt: now,
    gps,
    note: incident.description,
  });

  emitRekhaEvent({
    bookingId: String(booking._id),
    userIds: [booking.bookedBy, booking.helper?.user],
    event: 'rekha:emergency_alert',
    payload: {
      incident: incident.toObject(),
      call108Reminder: !called108First,
    },
    notifyOps: true,
  });

  await dispatchRekhaNotification({
    recipients: [booking.bookedBy, booking.helper?.user].filter(Boolean),
    type: 'RekhaEmergency',
    title: 'URGENT: Oeja Rekha SOS Emergency Alert',
    message: `${incident.description} — 108 ${called108First ? 'called' : 'dispatch coordinated'}. Ops Safety Desk alerted.`,
    bookingId: booking._id,
    actionUrl: `/patient/rekha/bookings/${booking._id}`,
    priority: 'critical',
    notifyAdmins: true,
    meta: { bookingId: String(booking._id), incidentId: String(incident._id) },
  }).catch(() => {});

  await sendRekhaSmsUpdate({
    phone: booking.patientSnapshot?.emergencyContact?.phone || booking.patientSnapshot?.smsUpdatesPhone,
    bookingId: booking._id,
    step: 'emergency_triggered',
    message: `URGENT OEJA REKHA SOS: Emergency triggered for booking #${String(booking._id).slice(-6).toUpperCase()}. 108 ${called108First ? 'called' : 'being coordinated'}. Ops Safety Desk is tracking live.`,
  });

  return incident.toObject();
};

export const updateRekhaEmergencyIncident = async ({
  incidentId,
  adminUserId,
  status,
  note = '',
  heroNominated,
  now = new Date(),
}) => {
  const incident = await RekhaEmergencyIncident.findById(incidentId);
  if (!incident) throw Object.assign(new Error('Emergency incident not found.'), { status: 404 });

  if (status && ['active', 'ops_coordinating', 'ambulance_dispatched', 'resolved'].includes(status)) {
    incident.status = status;
  }
  if (note) {
    incident.opsTimeline.push({ note: String(note).trim(), actorUser: adminUserId, actorRole: 'Admin', occurredAt: now });
  }
  if (heroNominated !== undefined) incident.heroNominated = Boolean(heroNominated);
  if (incident.status === 'resolved') {
    incident.resolvedBy = adminUserId;
    incident.resolvedAt = now;
    await RekhaBooking.updateOne({ _id: incident.booking }, { $set: { hasActiveEmergency: false } });
  }
  await incident.save();

  emitRekhaEvent({
    bookingId: String(incident.booking),
    event: 'rekha:emergency_updated',
    payload: incident.toObject(),
    notifyOps: true,
  });

  return incident.toObject();
};
