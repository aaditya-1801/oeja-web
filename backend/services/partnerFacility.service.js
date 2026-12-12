import Hospital from '../models/Hospital.js';
import RekhaAdminAuditEvent from '../models/RekhaAdminAuditEvent.js';
import logger from '../utils/logger.js';

// Partner types whose facility is offered for Rekha hospital visits once an admin approves the partner.
const REKHA_TYPES = new Set(['Hospital', 'Clinic']);

// Standard operating setup for a newly approved Hospital / Clinic. Admins can change all of it afterwards in the
// Admin portal (PUT /api/admin/rekha-hospitals/:id); an existing facility's configuration is never overwritten.
const defaultSetup = () => ({
  timeZone: 'Asia/Kolkata',
  departments: [{ name: 'General OPD', enabled: true }],
  opdHours: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, intervals: dayOfWeek === 0 ? [] : [{ start: '09:00', end: '17:00' }] })),
  gates: ['Main Gate'],
  bookingConfig: {
    slotIntervalMinutes: 60,
    defaultSlotCapacity: 3,
    visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 240 }, { code: 'full_day', label: 'Full day', minutes: 480 }],
  },
});

const addressOf = (partner) => ({
  line1: partner.address?.street || partner.address?.landmark || 'Address not provided',
  line2: partner.address?.street ? (partner.address?.landmark || '') : '',
  city: partner.address?.city || 'Not provided',
  state: partner.address?.state || 'Not provided',
  pinCode: partner.address?.zipCode || '-',
  country: partner.address?.country || 'India',
});

export async function needsRekhaApprovalSync(partner, facility, session = null) {
  if (partner.verificationStatus !== 'Fully Operational' || partner.isVerified !== true || !REKHA_TYPES.has(partner.partnerType)) return false;
  if (!facility) return true;
  // Admin edits and bookings advance this counter. Creation events cover facilities
  // added by an admin before their first edit, including events waiting in the outbox.
  if (facility.rekhaEnabled || facility.bookingActivitySeq || facility.auditOutbox?.length) return false;
  return !(await RekhaAdminAuditEvent.exists({ hospitalId: facility._id }).session(session));
}

/**
 * Keeps one `hospitals` record per partner, whatever its type (found by the `partner` link).
 * - Created when the partner registers (not offered for Rekha yet).
 * - Name, address and type follow the partner profile afterwards.
 * - On approval, a Hospital / Clinic is also switched on for Rekha with the standard setup when it has none yet;
 *   a Rejected partner is switched off.
 * Returns false on failure outside a transaction so registration and approval can continue.
 */
export async function syncPartnerFacility(partner, { session = null } = {}) {
  try {
    const existing = await Hospital.findOne({ partner: partner._id }).select('+bookingActivitySeq +auditOutbox').session(session);
    const synced = {
      name: partner.clinicName,
      address: addressOf(partner),
      partnerType: partner.partnerType,
    };

    if (!existing) {
      const setup = defaultSetup();
      await Hospital.create([{
        ...synced,
        ...setup,
        departments: REKHA_TYPES.has(partner.partnerType) ? setup.departments : [],
        rekhaEnabled: await needsRekhaApprovalSync(partner, null),
        partner: partner._id,
      }], { session });
      return true;
    }

    Object.assign(existing, synced);
    if (partner.verificationStatus === 'Rejected') existing.rekhaEnabled = false;
    else if (await needsRekhaApprovalSync(partner, existing, session)) {
      if (!existing.bookingConfig?.visitDurations?.length) existing.set(defaultSetup());
      existing.rekhaEnabled = true;
      // If an admin edits the facility during approval, keep their newer decision.
      existing.$where = {
        rekhaEnabled: { $ne: true },
        'auditOutbox.0': { $exists: false },
        $or: [{ bookingActivitySeq: 0 }, { bookingActivitySeq: { $exists: false } }],
      };
    }
    await existing.save({ session });
    return true;
  } catch (error) {
    if (session) throw error;
    logger.error('syncPartnerFacility failed', { partnerId: String(partner?._id), error });
    return false;
  }
}
