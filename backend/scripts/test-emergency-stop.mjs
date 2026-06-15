const base = 'http://localhost:5000/api';

const run = async () => {
  const id = Date.now();
  const email = `stop.patient.${id}@example.com`;

  const reg = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: 'Stop',
      lastName: 'Patient',
      email,
      password: 'Pass1234',
      role: 'Patient',
      phone: `91111${String(id).slice(-5)}`,
      dateOfBirth: '1995-01-01',
      gender: 'Male',
    }),
  });

  const rb = await reg.json();
  if (reg.status !== 201 || !rb.token) {
    console.log('STOP_TEST_FAIL register', reg.status, JSON.stringify(rb));
    throw new Error('register failed');
  }

  const token = rb.token;

  const em = await fetch(`${base}/emergencies`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      actorType: 'user',
      location: { latitude: 12.9716, longitude: 77.5946 },
      resolvedAddress: 'Test Address, Bengaluru',
      medicalSummary: 'test',
      idempotencyKey: `stop-${id}`,
    }),
  });

  const eb = await em.json();
  if (em.status !== 201 || !eb.emergencyId) {
    console.log('STOP_TEST_FAIL create', em.status, JSON.stringify(eb));
    throw new Error('create emergency failed');
  }

  const stop = await fetch(`${base}/emergencies/${eb.emergencyId}/stop`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const sb = await stop.json();

  const gs = await fetch(`${base}/emergencies/${eb.emergencyId}/status`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  const gb = await gs.json();

  const ok = stop.status === 200 && sb.status === 'Closed' && gs.status === 200 && gb.status === 'Closed';
  console.log(ok ? 'STOP_TEST_PASS' : 'STOP_TEST_FAIL', `stopStatus=${stop.status}`, `flowStatus=${gb.status || 'N/A'}`);
  if (!ok) {
    throw new Error('stop validation failed');
  }
};

run().catch((error) => {
  console.error('STOP_TEST_FAIL', error.message);
  process.exitCode = 1;
});
