import test from 'node:test';
import assert from 'node:assert/strict';
import Partner from '../models/Partner.js';
import User from '../models/User.js';
import Hospital from '../models/Hospital.js';
import RekhaAdminAuditEvent from '../models/RekhaAdminAuditEvent.js';
import { updatePartnerProfile } from '../controllers/partner.controller.js';
import { approvePartner, rejectPartner } from '../controllers/admin.controller.js';

const responseMock = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

const fakePartner = (partnerType, overrides = {}) => {
  const doc = {
    _id: 'partner-1', user: 'user-1', partnerType, isVerified: false, verificationStatus: 'Pending',
    chemistDetails: { homeDeliveryAvailable: false },
    saved: 0,
    async save() { this.saved += 1; return this; },
    ...overrides,
  };
  return doc;
};

async function withStubs(stubs, fn) {
  const originals = stubs.map(([model, key]) => [model, key, model[key]]);
  try {
    for (const [model, key, value] of stubs) model[key] = value;
    await fn();
  } finally {
    for (const [model, key, value] of originals) model[key] = value;
  }
}

for (const partnerType of ['Chemist', 'Pharmacy']) {
  test(`${partnerType} partners can turn home delivery on`, async () => {
    const partner = fakePartner(partnerType);
    await withStubs([[Partner, 'findOne', async () => partner]], async () => {
      const res = responseMock();
      await updatePartnerProfile({ user: { _id: 'user-1' }, body: { chemistDetails: { homeDeliveryAvailable: true } } }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(partner.chemistDetails.homeDeliveryAvailable, true);
    });
  });
}

test('home delivery is not stored for other partner types or non-boolean values', async () => {
  const lab = fakePartner('Lab');
  const pharmacy = fakePartner('Pharmacy');
  let current = lab;
  await withStubs([[Partner, 'findOne', async () => current]], async () => {
    await updatePartnerProfile({ user: { _id: 'user-1' }, body: { chemistDetails: { homeDeliveryAvailable: true } } }, responseMock());
    assert.equal(lab.chemistDetails.homeDeliveryAvailable, false);

    current = pharmacy;
    await updatePartnerProfile({ user: { _id: 'user-1' }, body: { chemistDetails: { homeDeliveryAvailable: 'yes' } } }, responseMock());
    assert.equal(pharmacy.chemistDetails.homeDeliveryAvailable, false);
  });
});

test('approving a partner marks the profile Fully Operational and the user Approved', async () => {
  const partner = fakePartner('Hospital', { clinicName: 'Test Hospital' });
  const facility = new Hospital({ rekhaEnabled: false, bookingConfig: { visitDurations: [{ code: 'half_day', label: 'Half day', minutes: 240 }] } });
  facility.save = async () => facility;
  let userUpdate;
  await withStubs([
    [Partner, 'findById', async () => partner],
    [User, 'findByIdAndUpdate', async (id, update) => { userUpdate = { id, update }; return { firstName: 'Test' }; }],
    [Hospital, 'findOne', () => ({ select: () => ({ session: async () => facility }) })],
    [RekhaAdminAuditEvent, 'exists', () => ({ session: async () => null })],
  ], async () => {
    const res = responseMock();
    await approvePartner({ params: { id: 'partner-1' }, user: { _id: 'admin-1' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(partner.isVerified, true);
    assert.equal(partner.verificationStatus, 'Fully Operational');
    assert.equal(partner.saved, 1);
    assert.deepEqual(userUpdate, { id: 'user-1', update: { status: 'Approved' } });
    assert.equal(facility.rekhaEnabled, true);
    assert.equal(facility.bookingConfig.visitDurations[0].minutes, 240);

    facility.rekhaEnabled = false;
    facility.bookingActivitySeq = 1;
    await approvePartner({ params: { id: 'partner-1' }, user: { _id: 'admin-1' } }, responseMock());
    assert.equal(facility.rekhaEnabled, false);
  });
});

test('rejecting a partner marks the profile Rejected and the user Rejected', async () => {
  const partner = fakePartner('Ambulance', { isVerified: true });
  let userUpdate;
  await withStubs([
    [Partner, 'findById', async () => partner],
    [User, 'findByIdAndUpdate', async (id, update) => { userUpdate = { id, update }; return { firstName: 'Test' }; }],
  ], async () => {
    const res = responseMock();
    await rejectPartner({ params: { id: 'partner-1' }, user: { _id: 'admin-1' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(partner.isVerified, false);
    assert.equal(partner.verificationStatus, 'Rejected');
    assert.equal(partner.saved, 1);
    assert.deepEqual(userUpdate, { id: 'user-1', update: { status: 'Rejected' } });
  });
});
