const base = 'http://localhost:5000/api';

const run = async () => {
  const id = Date.now();

  const create = await fetch(`${base}/emergencies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actorType: 'guest',
      guestName: 'Guest Stop',
      guestPhone: `93333${String(id).slice(-5)}`,
      location: { latitude: 12.9716, longitude: 77.5946 },
      resolvedAddress: 'Guest Stop Address, Bengaluru',
      medicalSummary: 'guest stop test',
      idempotencyKey: `gstop-${id}`,
    }),
  });

  const cb = await create.json();

  if (create.status !== 201 || !cb.emergencyId || !cb.trackingKey) {
    console.log('GUEST_STOP_FAIL create', create.status, JSON.stringify(cb));
    throw new Error('guest create failed');
  }

  const stop = await fetch(`${base}/emergencies/${cb.emergencyId}/stop`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-emergency-tracking-key': cb.trackingKey,
    },
  });

  const sb = await stop.json();

  const status = await fetch(`${base}/emergencies/${cb.emergencyId}/status`, {
    headers: {
      'x-emergency-tracking-key': cb.trackingKey,
    },
  });

  const stb = await status.json();

  const ok = stop.status === 200 && sb.status === 'Closed' && status.status === 200 && stb.status === 'Closed';
  console.log(ok ? 'GUEST_STOP_PASS' : 'GUEST_STOP_FAIL', `stopStatus=${stop.status}`, `flowStatus=${stb.status || 'N/A'}`);

  if (!ok) {
    throw new Error('guest stop validation failed');
  }
};

run().catch((error) => {
  console.error('GUEST_STOP_FAIL', error.message);
  process.exitCode = 1;
});
