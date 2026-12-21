import mongoose from 'mongoose';
import logger from '../utils/logger.js';

// Only invalidation topics leave this process. All content is fetched through the authorized APIs.
const domains = {
  Doctor: 'doctors', Review: 'doctors', Appointment: 'appointments', AskDocCheckout: 'askdoc',
  Helper: 'helpers', Hospital: 'capacity', PricingConfig: 'capacity', PricingConfigState: 'capacity',
  RekhaSlotInventory: 'capacity', RekhaBooking: 'rekha', RekhaAssignmentOffer: 'rekha',
  RekhaPayment: 'rekha', RekhaShift: 'rekha', VisitStep: 'rekha', RekhaChatMessage: 'rekha',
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

const fields = ('user patient patientProfile doctor guestUser bookedBy helper selectedHelper eligibleHelpers ' +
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
  const topic = domains[model];
  if (!topic) return;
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
    if (rooms.size) io.to([...rooms]).emit('app:changed', topic);
  };
  if (topic === 'capacity' || ['ScanConfig', 'ScanConsentPolicy', 'PriceItem'].includes(model)) {
    role('Patient');
    role('Admin');
    return broadcast();
  }
  if (topic === 'doctors') {
    notifyDirectory(io);
    if (model === 'Doctor') {
      io.to('booking:slots:' + id).emit('booking.slots-changed');
      users(row?.user);
    } else await profiles('Doctor', row?.doctor);
    return broadcast();
  }
  if (model === 'Helper') {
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
    if (model === 'Appointment' && changed?.length &&
      changed.every(k => /^(zoomCheckAt|zoomWatchUntil|confirmation(DueAt|SentAt|Attempts)|approval(DueAt|SentAt|Attempts))$/.test(k))) return;
    // Reservations and immediate visits also change the public AskDoc directory.
    if (topic === 'askdoc' || row.instant) notifyDirectory(io);
    users(row.guestUser);
    if (row.doctor) io.to('booking:slots:' + row.doctor).emit('booking.slots-changed');
    await Promise.all([profiles('Patient', row.patient), profiles('Doctor', row.doctor)]);
  } else if (topic === 'rekha') {
    role('Admin');
    const booking = model === 'RekhaBooking' ? row : row.booking
      ? await profile('RekhaBooking', row.booking, 'bookedBy patient helper selectedHelper') : null;
    users(booking?.bookedBy, row.bookedBy);
    await Promise.all([
      profiles('Patient', booking?.patient),
      family(booking?.patient, 'canTrack'),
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
      ? await profile('ScanCase', row.case, 'patient bookedBy assignedRadiologist') : null;
    users(scan?.patient, scan?.bookedBy, scan?.assignedRadiologist, row.assignedTo);
  } else {
    users(row.user, row.familyUser, row.ownerUser, row.uploadedBy);
    if (model === 'Consent') users(row.patient);
    const patient = model === 'Patient' ? id : row.patientProfile || row.patient;
    await Promise.all([profiles('Patient', patient), profiles('Doctor', row.doctor)]);
    if (topic === 'records' && patient) {
      await family(patient, 'canView');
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
  let stream, retry, stopped = false;
  function open() {
    if (stopped) return;
    const cursor = mongoose.connection.db.watch([
      { $match: { 'ns.coll': { $in: Object.keys(models) }, operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } },
      { $project: { ...projection, 'ns.coll': 1, documentKey: 1, operationType: 1,
        instant: { $eq: ['$fullDocument.testName', 'AskDoc consultation'] },
        changed: { $map: { input: { $objectToArray: '$updateDescription.updatedFields' }, as: 'item', in: '$$item.k' } } } },
    ], { fullDocument: 'updateLookup' });
    stream = cursor;
    cursor.on('change', event => {
      if (stopped || !io.engine.clientsCount) return;
      void publishChange(io, models[event.ns.coll], event.fullDocument && { ...event.fullDocument, instant: event.instant }, event.documentKey._id, event.changed)
        .catch(error => logger.warn('Live invalidation failed', { errorName: error.name }));
    });
    const reconnect = error => {
      if (stopped || stream !== cursor) return;
      stream = null;
      void cursor.close().catch(() => {});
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
