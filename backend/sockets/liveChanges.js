import mongoose from 'mongoose';
import logger from '../utils/logger.js';

// Only invalidation topics leave this process. All content is fetched through the authorized APIs.
const domains = {
  Doctor: 'doctors', Review: 'doctors', Appointment: 'appointments', AskDocCheckout: 'askdoc',
  Helper: 'helpers', Hospital: 'capacity', PricingConfig: 'capacity', PricingConfigState: 'capacity',
  RekhaSlotInventory: 'rekha-slots', RekhaBooking: 'rekha', RekhaAssignmentOffer: 'rekha',
  RekhaPayment: 'rekha-payment', RekhaShift: 'rekha', VisitStep: 'rekha', RekhaChatMessage: 'rekha-chat',
  RekhaInsuranceClaim: 'rekha', RekhaComplaint: 'rekha', RekhaOperationsAlert: 'rekha', RekhaEmergencyIncident: 'rekha',
  RekhaRating: 'rekha', RekhaWorkerPayout: 'rekha', Refund: 'scan', RefundOperation: 'rekha',
  Volunteer: 'emergency', EmergencyRequest: 'emergency',
  FamilySubscription: 'family', Patient: 'family', PatientFamilyAccess: 'family', PatientFamilyInvite: 'family',
  MedicalRecord: 'records', MedicalRecordAccess: 'records', AccessGrant: 'records',
  ShareLink: 'records', Prescription: 'records', Consent: 'records',
  Notification: 'notifications', User: 'account', Partner: 'partner', PharmacyStock: 'partner', PharmacyOrder: 'partner',
  LabBooking: 'partner', LabReport: 'records', Payment: 'appointments', ScanCase: 'scan', ScanItem: 'scan',
  ScanConfig: 'scan', ScanConsentPolicy: 'scan', PriceItem: 'scan',
  ScanOpsTask: 'scan', ScanComplaint: 'scan', RadiologyReport: 'scan', AiRun: 'scan', AiResult: 'scan',
};

const fields = ('appointment hospital user patient patientProfile doctor guestUser bookedBy helper selectedHelper eligibleHelpers ' +
  'replacementHelper booking recipient familyUser ownerUser requesterGuest requesterUser acceptedVolunteer ' +
  'matchedVolunteers partner pharmacy lab assignedRadiologist assignedTo case uploadedBy').split(' ');

export function joinLiveRooms(socket) {
  if (!socket.authenticatedUserId) return;
  socket.join('live:user:' + socket.authenticatedUserId);
  socket.join('live:role:' + (socket.authenticatedUserRole || 'Guest'));
}

export function notifyDirectory(io) {
  io?.to(['live:role:Patient', 'live:role:Guest', 'live:role:Admin']).emit('app:changed', 'doctors');
}

const values = (...refs) => [...new Set(refs.flat().filter(Boolean).map(String))];
const profile = (name, id, keys) => mongoose.models[name].findById(id).select(keys).lean();
const profileUsers = async (name, ids) => ids.length
  ? mongoose.models[name].find({ _id: { $in: ids } }).distinct('user') : [];

export async function publishChange(io, model, row, id, changed) {
  const internal = model === 'RekhaBooking' ? ['assignmentNextActionAt', 'reservationLeaseUntil'] : [];
  const visible = changed?.filter(key => key !== 'updatedAt' && key !== '__v' && !internal.includes(key));
  if (visible?.length === 0) return;
  if (model === 'Hospital' && visible?.every(key => key === 'bookingActivitySeq' || key.startsWith('bookingReservations'))) return;
  const location = model === 'RekhaBooking' && visible?.every(key => key.startsWith('tripTimer.lastKnownGps'));
  const topic = location ? 'rekha-location' : model === 'Consent' && row?.case ? 'scan' : domains[model];
  if (!topic) return;
  let resourceId;
  const rooms = new Set();
  const users = (...ids) => values(...ids).forEach(user => rooms.add('live:user:' + user));
  const role = name => rooms.add('live:role:' + name);
  const profiles = async (name, ...ids) => users(await profileUsers(name, values(...ids)));
  const family = async (patient, permission) => {
    if (!patient || !mongoose.models.PatientFamilyAccess) return;
    users(await mongoose.models.PatientFamilyAccess.distinct('familyUser', {
      patient, revokedAt: null, [permission]: true,
    }));
  };
  const broadcast = () => {
    if (!rooms.size) return;
    const recipients = io.to([...rooms]);
    // Older clients consume the first argument. Mobile can narrow the same event.
    if (topic === 'rekha-slots' || topic === 'rekha-payment') {
      const legacy = topic === 'rekha-slots' ? 'capacity' : 'rekha';
      recipients.emit('app:changed', legacy, resourceId ?? null, topic);
      return;
    }
    recipients.emit('app:changed', topic, ...(resourceId ? [resourceId] : []));
  };
  if (topic === 'rekha-slots') {
    resourceId = row?.hospital ? String(row.hospital) : undefined;
    role('Patient');
    role('Admin');
    return broadcast();
  }
  if (topic === 'capacity' || ['ScanConfig', 'ScanConsentPolicy', 'PriceItem'].includes(model)) {
    role('Patient');
    role('Admin');
    return broadcast();
  }
  if (topic === 'doctors') {
    notifyDirectory(io);
    if (model === 'Doctor') {
      const slots = io.to('booking:slots:' + id);
      slots.emit('app:changed', 'slots', String(id));
      slots.emit('booking.slots-changed');
      users(row?.user);
    } else await profiles('Doctor', row?.doctor);
    return broadcast();
  }
  if (model === 'Helper') {
    if (visible?.every(key => key.startsWith('currentLocation'))) return;
    // A public worker search needs updates on availability, not every location ping.
    if (!changed || changed.some(k => /^(isOnline|verificationStatus|approvedServices|activeShiftBooking|city|locality|trainingCompleted|isHero)/.test(k))) role('Patient');
    role('Admin');
    users(row?.user);
    return broadcast();
  }
  if (!row) return; // Deleted private resources have no safe audience without a pre-image.
  if (model === 'User') {
    if (changed && !changed.some(k => ['firstName', 'lastName', 'status', 'isActive', 'role', 'phone', 'email'].includes(k))) return;
    users(id);
    role('Admin');
  } else if (topic === 'notifications') {
    users(row.recipient);
  } else if (topic === 'appointments' || topic === 'askdoc') {
    if (model === 'Payment' && !row.appointment) return;
    if (model === 'Appointment' && visible?.length &&
      visible.every(k => /^(zoomCheckAt|zoomWatchUntil|zoomProvisioningUntil|reminderSentAt|clinicReminder[14]hSentAt|confirmation(DueAt|SentAt|Attempts)|approval(DueAt|SentAt|Attempts)|completion(DueAt|SentAt|Attempts))$/.test(k))) return;
    // Reservations and immediate visits also change the public AskDoc directory.
    if (topic === 'askdoc' || row.instant) notifyDirectory(io);
    users(row.guestUser);
    // Only appointment changes that affect the slot should refresh the availability grid.
    const slotChanged = !visible || visible.some(key => ['date', 'timeSlot', 'status', 'doctor', 'mode', 'durationMinutes'].includes(key));
    if (model === 'Appointment' && row.doctor && slotChanged) {
      const slots = io.to('booking:slots:' + row.doctor);
      slots.emit('app:changed', 'slots', String(row.doctor));
      slots.emit('booking.slots-changed');
    }
    await Promise.all([profiles('Patient', row.patient), profiles('Doctor', row.doctor)]);
  } else if (topic === 'rekha' || topic === 'rekha-chat' || topic === 'rekha-location' || topic === 'rekha-payment') {
    role('Admin');
    const booking = model === 'RekhaBooking' ? row : row.booking
      ? await profile('RekhaBooking', row.booking, 'bookedBy patient helper selectedHelper') : null;
    const bookingId = model === 'RekhaBooking' ? id : row.booking;
    resourceId = bookingId ? String(bookingId) : undefined;
    users(booking?.bookedBy, row.bookedBy);
    await Promise.all([
      profiles('Patient', booking?.patient),
      (topic === 'rekha' || topic === 'rekha-location') && family(booking?.patient, 'canTrack'),
      profiles('Helper', row.helper, row.eligibleHelpers, row.replacementHelper, booking?.helper, booking?.selectedHelper),
    ]);
  } else if (topic === 'emergency') {
    role('Admin');
    users(row.user, row.requesterUser, row.requesterGuest);
    await profiles('Volunteer', row.matchedVolunteers, row.acceptedVolunteer);
  } else if (topic === 'partner') {
    users(row.user);
    role('Admin');
    await profiles('Partner', row.partner, row.pharmacy, row.lab);
  } else if (topic === 'scan') {
    role('Admin');
    const scan = model === 'ScanCase' ? row : row.case
      ? await profile('ScanCase', row.case, 'patient assignedRadiologist') : null;
    const caseId = model === 'ScanCase' ? id : row.case;
    resourceId = caseId ? String(caseId) : undefined;
    users(scan?.patient, scan?.assignedRadiologist, row.assignedTo);
  } else {
    users(row.user, row.familyUser, row.ownerUser, row.uploadedBy);
    if (model === 'Consent') users(row.patient);
    const patient = model === 'Patient' ? id : row.patientProfile || row.patient;
    await Promise.all([profiles('Patient', patient), profiles('Doctor', row.doctor)]);
    if (topic === 'records' && patient) {
      if (['MedicalRecord', 'Prescription', 'LabReport'].includes(model) && mongoose.models.AccessGrant) {
        const grants = await mongoose.models.AccessGrant.distinct('doctor', {
          patient, status: 'active', revokedAt: null, expiresAt: { $gt: new Date() },
        });
        await profiles('Doctor', grants);
      }
    }
  }
  broadcast();
}

// A single post-commit change stream covers HTTP controllers, payment callbacks and background jobs.
export function watchLiveChanges(io) {
  const models = Object.fromEntries(Object.keys(domains).filter(name => mongoose.models[name])
    .map(name => [mongoose.models[name].collection.name, name]));
  const projection = Object.fromEntries(fields.map(key => ['fullDocument.' + key, 1]));
  let stream, retry, resumeToken, needsResync = false, stopped = false;
  function open() {
    if (stopped) return;
    const cursor = mongoose.connection.db.watch([
      { $match: { 'ns.coll': { $in: Object.keys(models) }, operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } },
      { $project: { ...projection, 'ns.coll': 1, documentKey: 1, operationType: 1,
        instant: { $eq: ['$fullDocument.testName', 'AskDoc consultation'] },
        changed: { $cond: [{ $eq: ['$operationType', 'update'] }, { $concatArrays: [
          { $map: { input: { $objectToArray: '$updateDescription.updatedFields' }, as: 'item', in: '$$item.k' } },
          { $ifNull: ['$updateDescription.removedFields', []] },
        ] }, null] } } },
    ], { fullDocument: 'updateLookup', ...(resumeToken && { resumeAfter: resumeToken }) });
    stream = cursor;
    cursor.on('resumeTokenChanged', token => {
      resumeToken = token;
      if (needsResync && stream === cursor) {
        needsResync = false;
        io.emit('app:resync');
      }
    });
    cursor.on('change', event => {
      resumeToken = event._id ?? resumeToken;
      if (stopped || !io.engine.clientsCount) return;
      void publishChange(io, models[event.ns.coll], event.fullDocument && { ...event.fullDocument, instant: event.instant }, event.documentKey._id, event.changed)
        .catch(error => logger.warn('Live invalidation failed', { errorName: error.name }));
    });
    const reconnect = error => {
      if (stopped || stream !== cursor) return;
      stream = null;
      void cursor.close().catch(() => {});
      if (error?.code === 40573) {
        logger.error('Live updates require a MongoDB replica set or sharded cluster.');
        return;
      }
      if (error?.code === 286 || error?.codeName === 'ChangeStreamHistoryLost') resumeToken = undefined;
      needsResync ||= !resumeToken;
      logger.warn('Live database updates interrupted, retrying', { code: error?.code });
      retry = setTimeout(open, 15000);
      retry.unref();
    };
    cursor.on('error', reconnect);
    cursor.on('close', () => reconnect());
  }
  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    return stream?.close();
  };
}
