import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import transporter from '../../config/emailConfig.js';
import User from '../../models/User.js';
import Doctor from '../../models/Doctor.js';
import Helper from '../../models/Helper.js';
import { registerDoctor, loginUser } from '../../controllers/auth.controller.js';
import { registerHelper } from '../../controllers/helperAuth.controller.js';
import { approveDoctor, rejectDoctor } from '../../controllers/admin.controller.js';
import { approveHelper, rejectHelper } from '../../controllers/adminHelper.controller.js';

const call = async (handler, request) => {
  const response = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler(request, response);
  return response;
};

const uri = process.env.MONGO_REGISTRATION_TEST_URI;
test('Doctor and Helper registration, restricted login, decisions and email', { skip: !uri }, async t => {
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/oeja_registration_test\?/);
  await mongoose.connect(uri);
  t.after(() => mongoose.disconnect());
  // Local storage only. No real document uploads, mail or OTP delivery.
  process.env.NODE_ENV = 'development';
  process.env.JWT_SECRET = 'registration-test-only-access';
  process.env.JWT_REFRESH_SECRET = 'registration-test-only-refresh';
  process.env.AUTH_LEGACY_PHONE_COUNTRY_CODE = '91';
  delete process.env.REKHA_PRIVATE_BUCKET;
  const sent = [];
  t.mock.method(transporter, 'sendMail', async mail => { sent.push(mail); });
  const admin = { _id: new mongoose.Types.ObjectId() };
  const pdf = Buffer.from('%PDF-1.7 test');
  const file = { buffer: pdf, mimetype: 'application/pdf', originalname: 'test.pdf', size: pdf.length };
  const document = [{ path: 'https://example.test/test.pdf' }];
  let index = 0;
  for (const doctor of [true, false]) {
    for (const approval of [true, false]) {
      const role = doctor ? 'Doctor' : 'Helper';
      const decision = approval ? 'Approved' : 'Rejected';
      const credentials = { email: 'review-' + (++index) + '@example.com', password: 'Password123!' };
      const body = { ...credentials, firstName: 'Test', lastName: 'Applicant', phone: '987654320' + index };
      const submission = doctor ? await call(registerDoctor, {
        body: { ...body, specialization: 'Cardiology', medicalRegistrationNumber: 'MED-123' + index,
          qualifications: [{ degree: 'MBBS', institution: 'Medical College', yearCompleted: 2015 }],
          experienceYears: 8, clinicName: 'Heart Clinic', clinicAddress: '12 Main Road', consultationFee: 500 },
        files: { medicalLicense: document, degreeCertificate: document, governmentIdProof: document },
      }) : await call(registerHelper, { body, files: { kycDocument: [file], policeVerificationDocument: [file] } });
      assert.equal(submission.statusCode, 201, JSON.stringify(submission.body));
      assert.equal(submission.body.token, undefined);
      assert.equal(submission.body.refreshToken, undefined);
      assert.equal((submission.body.user ?? submission.body).status, 'Pending');
      assert.equal(sent.length, (index - 1) * 2 + 1);
      assert.equal(sent.at(-1).to, credentials.email);
      assert.match(sent.at(-1).subject, new RegExp(role + ' application is under review'));
      assert.match(sent.at(-1).text, /email you the decision/);
      const user = await User.findOne({ email: credentials.email });
      const profile = await (doctor ? Doctor : Helper).findOne({ user: user._id });
      const signIn = () => call(loginUser, { body: credentials });
      const pending = await signIn();
      assert.equal(pending.statusCode, 403);
      assert.equal(pending.body.code, 'APPLICATION_PENDING');
      assert.equal(pending.body.token, undefined);
      const reviewer = doctor ? (approval ? approveDoctor : rejectDoctor) : (approval ? approveHelper : rejectHelper);
      const review = () => call(reviewer, {
        user: admin, params: { [doctor ? 'doctorId' : 'helperId']: profile.id },
        body: { reason: 'Test note', rejectionReason: 'Test note' },
      });
      const reviewed = await review();
      assert.equal(reviewed.statusCode, 200, JSON.stringify(reviewed.body));
      assert.equal((await User.findById(user.id)).status, decision);
      assert.equal((await (doctor ? Doctor : Helper).findById(profile.id)).verificationStatus, decision);
      assert.equal((await review()).statusCode, 409);
      assert.equal(sent.length, index * 2);
      assert.equal(sent.at(-1).to, credentials.email);
      assert.match(sent.at(-1).subject, new RegExp(decision.toLowerCase()));
      assert.doesNotMatch(sent.at(-1).text, /Test note/);
      const login = await signIn();
      if (approval) {
        assert.match(sent.at(-1).text, /can now sign in/);
        if (doctor) assert.equal(login.body.code, 'STAFF_2FA_REQUIRED');
        else assert.ok(login.body.token && login.body.refreshToken);
      } else {
        assert.equal(login.statusCode, 403);
        assert.equal(login.body.code, 'APPLICATION_REJECTED');
        assert.equal(login.body.token, undefined);
        assert.match(sent.at(-1).text, /cannot sign in/);
      }
    }
  }
});
