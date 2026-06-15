import dotenv from 'dotenv';

dotenv.config({ path: '../backend-.env' });

const API_BASE = process.env.API_BASE_URL || 'http://localhost:5000/api';
const TEST_ID = Date.now().toString();

const results = [];

const push = (name, ok, details = '') => {
  results.push({ name, ok, details });
};

const request = async (path, options = {}) => {
  const response = await fetch(`${API_BASE}${path}`, options);
  const text = await response.text();
  let body;

  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }

  return { status: response.status, body };
};

const authHeaders = (token) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
});

const printSummary = () => {
  console.log('\n=== Emergency Workflow Test Results ===');
  for (const item of results) {
    console.log(`${item.ok ? 'PASS' : 'FAIL'} | ${item.name} | ${item.details}`);
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nTotal=${results.length} | Passed=${results.length - failed} | Failed=${failed}`);
  return failed;
};

const run = async () => {
  const patientEmail = `emg.patient.${TEST_ID}@example.com`;
  const volunteerEmail = `emg.volunteer.${TEST_ID}@example.com`;
  const patientPhone = `90001${TEST_ID.slice(-5)}`;
  const volunteerPhone = `90002${TEST_ID.slice(-5)}`;

  const patientRegister = await request('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Emergency',
      lastName: 'Patient',
      email: patientEmail,
      password: 'Pass1234',
      role: 'Patient',
      phone: patientPhone,
      dateOfBirth: '1997-05-21',
      gender: 'Female',
    }),
  });

  const volunteerRegister = await request('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Emergency',
      lastName: 'Volunteer',
      email: volunteerEmail,
      password: 'Pass1234',
      role: 'Volunteer',
      phone: volunteerPhone,
      skillTags: ['first-aid'],
    }),
  });

  push(
    'Register Patient',
    patientRegister.status === 201 && Boolean(patientRegister.body?.token),
    `status=${patientRegister.status}`,
  );

  push(
    'Register Volunteer',
    volunteerRegister.status === 201 && Boolean(volunteerRegister.body?.token),
    `status=${volunteerRegister.status}`,
  );

  if (!patientRegister.body?.token || !volunteerRegister.body?.token) {
    const failed = printSummary();
    process.exit(failed === 0 ? 0 : 1);
  }

  const patientToken = patientRegister.body.token;
  const volunteerToken = volunteerRegister.body.token;

  const setAvailability = await request('/volunteers/availability', {
    method: 'PUT',
    headers: authHeaders(volunteerToken),
    body: JSON.stringify({ isAvailable: true }),
  });

  push(
    'Volunteer Availability ON',
    setAvailability.status === 200 && setAvailability.body?.isAvailable === true,
    `status=${setAvailability.status}`,
  );

  const setPrefs = await request('/volunteers/preferences', {
    method: 'PUT',
    headers: authHeaders(volunteerToken),
    body: JSON.stringify({ smsEnabled: true, emailEnabled: true, inAppEnabled: true }),
  });

  push(
    'Volunteer Preferences Set',
    setPrefs.status === 200 && setPrefs.body?.notificationPreferences?.inAppEnabled === true,
    `status=${setPrefs.status}`,
  );

  const setLocation = await request('/volunteers/location', {
    method: 'PUT',
    headers: authHeaders(volunteerToken),
    body: JSON.stringify({ type: 'Point', coordinates: [77.5946, 12.9716] }),
  });

  push(
    'Volunteer Location Set',
    setLocation.status === 200 && Array.isArray(setLocation.body?.location?.coordinates),
    `status=${setLocation.status}`,
  );

  const idempotencyKey = `emg-${TEST_ID}`;
  const createEmergency = await request('/emergencies', {
    method: 'POST',
    headers: authHeaders(patientToken),
    body: JSON.stringify({
      actorType: 'user',
      location: { latitude: 12.9717, longitude: 77.5947 },
      resolvedAddress: 'MG Road, Bengaluru, Karnataka',
      manualAddress: 'Near MG Road Metro',
      medicalSummary: 'Severe chest pain and dizziness',
      idempotencyKey,
    }),
  });

  const emergencyId = createEmergency.body?.emergencyId;

  push(
    'Create Emergency (Patient)',
    createEmergency.status === 201 && Boolean(emergencyId),
    `status=${createEmergency.status} emergencyId=${emergencyId || 'N/A'}`,
  );

  if (!emergencyId) {
    const failed = printSummary();
    process.exit(failed === 0 ? 0 : 1);
  }

  const patientStatus = await request(`/emergencies/${emergencyId}/status`, {
    method: 'GET',
    headers: authHeaders(patientToken),
  });

  push(
    'Get Emergency Status (Patient)',
    patientStatus.status === 200 && ['Notified', 'Matched', 'Escalated', 'Accepted'].includes(patientStatus.body?.status),
    `status=${patientStatus.status} flowStatus=${patientStatus.body?.status || 'N/A'}`,
  );

  const volunteerAcknowledge = await request(`/emergencies/${emergencyId}/respond`, {
    method: 'POST',
    headers: authHeaders(volunteerToken),
    body: JSON.stringify({ action: 'acknowledge' }),
  });

  push(
    'Volunteer Acknowledge',
    volunteerAcknowledge.status === 200,
    `status=${volunteerAcknowledge.status}`,
  );

  const volunteerAccept = await request(`/emergencies/${emergencyId}/respond`, {
    method: 'POST',
    headers: authHeaders(volunteerToken),
    body: JSON.stringify({ action: 'accept' }),
  });

  push(
    'Volunteer Accept',
    volunteerAccept.status === 200 && volunteerAccept.body?.status === 'Accepted',
    `status=${volunteerAccept.status} flowStatus=${volunteerAccept.body?.status || 'N/A'}`,
  );

  const patientStatusAfterAccept = await request(`/emergencies/${emergencyId}/status`, {
    method: 'GET',
    headers: authHeaders(patientToken),
  });

  push(
    'Status Reflects Accepted Volunteer',
    patientStatusAfterAccept.status === 200 && patientStatusAfterAccept.body?.status === 'Accepted' && Boolean(patientStatusAfterAccept.body?.acceptedVolunteer),
    `status=${patientStatusAfterAccept.status} flowStatus=${patientStatusAfterAccept.body?.status || 'N/A'}`,
  );

  const guestIdempotency = `guest-${TEST_ID}`;
  const guestCreateEmergency = await request('/emergencies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actorType: 'guest',
      guestName: 'Guest Tester',
      guestPhone: `90003${TEST_ID.slice(-5)}`,
      location: { latitude: 12.9721, longitude: 77.5939 },
      resolvedAddress: 'Brigade Road, Bengaluru',
      medicalSummary: 'Accident nearby',
      idempotencyKey: guestIdempotency,
    }),
  });

  push(
    'Create Emergency (Guest)',
    guestCreateEmergency.status === 201 && Boolean(guestCreateEmergency.body?.emergencyId),
    `status=${guestCreateEmergency.status}`,
  );

  const guestEmergencyId = guestCreateEmergency.body?.emergencyId;
  const trackingKey = guestCreateEmergency.body?.trackingKey;

  if (guestEmergencyId && trackingKey) {
    const guestStatus = await request(`/emergencies/${guestEmergencyId}/status`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'x-emergency-tracking-key': trackingKey,
      },
    });

    push(
      'Guest Status via Tracking Key',
      guestStatus.status === 200,
      `status=${guestStatus.status} flowStatus=${guestStatus.body?.status || 'N/A'}`,
    );
  } else {
    push('Guest Status via Tracking Key', false, 'Guest emergency or tracking key missing');
  }

  const failed = printSummary();
  process.exit(failed === 0 ? 0 : 1);
};

run().catch((error) => {
  console.error('Emergency workflow test failed:', error.message);
  process.exit(1);
});
