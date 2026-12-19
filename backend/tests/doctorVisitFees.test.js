import assert from 'node:assert/strict';
import test from 'node:test';
import { doctorRegistrationValidation } from '../validations/doctor.validation.js';
import { appointmentPricing } from '../utils/appointmentPricing.js';

const registration = {
  firstName: 'Test', lastName: 'Doctor', email: 'doctor@example.com',
  phone: '9876543210', password: 'TestOnly123!', specialization: 'Cardiology',
  medicalRegistrationNumber: 'TEST-001', experienceYears: 3,
  qualifications: [{ degree: 'MD', institution: 'Medical College', yearCompleted: 2020 }],
  clinicName: 'Test Clinic', clinicAddress: 'Sector 62, Noida',
};

test('registration requires a positive fee for each selected visit type', () => {
  const validate = (consultationMode, fees) => doctorRegistrationValidation({ ...registration, consultationMode, ...fees });
  const clinic = { clinicConsultationFee: '650.50' };
  const online = { onlineConsultationFee: '300' };
  assert.ifError(validate('Offline', clinic).error);
  assert.ifError(validate('Online', online).error);
  assert.ok(validate('Offline', online).error);
  assert.ok(validate('Online', clinic).error);
  assert.ok(validate('Both', clinic).error);
  assert.ok(validate('Both', online).error);
  const both = validate('Both', { ...online, ...clinic });
  assert.ifError(both.error);
  assert.equal(both.value.clinicConsultationFee, 650.5);
  assert.equal(both.value.onlineConsultationFee, 300);
  for (const invalid of [0, -1, '20.003', '12abc', '']) {
    assert.ok(validate('Both', { ...online, clinicConsultationFee: invalid }).error);
    assert.ok(validate('Both', { ...clinic, onlineConsultationFee: invalid }).error);
  }
});

test('booking uses the chosen rate and falls back to a shared fee for existing doctors', () => {
  const doctor = { consultationFee: 300, clinicConsultationFee: 650.5, appointmentExtra5Fee: 125 };
  assert.equal(appointmentPricing(doctor, 30, 'Offline')[0].totalFee, 650.5);
  assert.equal(appointmentPricing(doctor, 30, 'Online')[0].totalFee, 300);
  assert.equal(appointmentPricing(doctor, 30, 'Online')[1].totalFee, 425);
  assert.equal(appointmentPricing({ consultationFee: 500 }, 30, 'Offline')[0].totalFee, 500);
});