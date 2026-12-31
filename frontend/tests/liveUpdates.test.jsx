import React from 'react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import VolunteerHome from '../src/pages/VolunteerDashboard/VolunteerHome';
import { rememberPhoneSession, forgetPhoneSession } from '../src/services/phoneSession';
import BookAppointment from '../src/pages/PatientDashboard/BookAppointment';
import DoctorHome from '../src/pages/DoctorDashboard/DoctorHome';
import DoctorSchedule from '../src/pages/DoctorDashboard/DoctorSchedule';
import MyPatients from '../src/pages/DoctorDashboard/MyPatients';
import { useLiveRevision } from '../src/services/useLiveRevision';

const mocks = vi.hoisted(() => ({ get: vi.fn(), clients: [] }));
vi.mock('../src/services/api', () => ({ default: { get: mocks.get } }));
vi.mock('../src/components/common/Sidebar', () => ({ default: () => null }));
vi.mock('socket.io-client', () => ({
  io: (_, options) => {
    const listeners = {};
    const socket = {
      on: (name, cb) => { listeners[name] = cb; },
      listeners, emit: vi.fn(), active: true,
      removeAllListeners: vi.fn(), disconnect: vi.fn(), options,
    };
    mocks.clients.push(socket);
    return socket;
  },
}));
afterEach(() => {
  cleanup();
  forgetPhoneSession();
  localStorage.removeItem('token');
  mocks.clients.length = 0;
  vi.useRealTimers();
});

it('updates the rendered doctor option in both directions without navigation or a form submit', async () => {
  localStorage.setItem('token', 'test-session');
  let online = false;
  mocks.get.mockImplementation(async () => ({ data: [{
    _id: 'test-doctor', user: { firstName: 'Alex', lastName: 'Test' },
    consultationModes: ['Online'], specialization: 'Cardiology', isOnline: online,
  }] }));
  render(<BookAppointment />);
  await screen.findByRole('option', { name: /Offline now/ });
  const socket = mocks.clients[0];
  for (const state of [true, false]) {
    online = state;
    act(() => {
      socket.listeners['app:changed']('doctors');
      socket.listeners['app:changed']('doctors');
      socket.listeners['app:changed']('records');
    });
    await screen.findByRole('option', { name: state ? /Online now/ : /Offline now/ });
  }
  expect(mocks.get).toHaveBeenCalledTimes(3);
});

it.each([
  ['doctor dashboard', DoctorHome, ['/doctors/my-patients', '/appointments/doctor-schedule']],
  ['patient list', MyPatients, ['/doctors/my-patients']],
  ['schedule', DoctorSchedule, ['/appointments/doctor-schedule', '/doctors/schedule']],
])('refreshes the %s on appointment changes and stays idle between events', async (_, Page, endpoints) => {
  vi.useFakeTimers();
  rememberPhoneSession('doctor-token');
  mocks.get.mockReset().mockResolvedValue({ data: [] });
  const store = configureStore({ reducer: () => ({ auth: { user: {} } }) });
  await act(async () => {
    render(<Provider store={store}><MemoryRouter><Page /></MemoryRouter></Provider>);
  });
  for (const endpoint of endpoints) expect(mocks.get).toHaveBeenCalledWith(endpoint);
  mocks.get.mockClear();
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
  expect(mocks.get).not.toHaveBeenCalled();

  await act(async () => {
    mocks.clients[0].listeners['app:changed']('appointments');
    await vi.advanceTimersByTimeAsync(200);
  });
  for (const endpoint of endpoints) expect(mocks.get).toHaveBeenCalledWith(endpoint);
});

it('uses the guest session for AskDoc and resumes safely after reconnect', async () => {
  vi.useFakeTimers();
  localStorage.setItem('token', 'different-session');
  function Guest() {
    return <output>{useLiveRevision('doctors', { guestToken: 'test-guest' })}</output>;
  }
  const { unmount } = render(<Guest />);
  const socket = mocks.clients[0];
  socket.options.auth(auth => expect(auth.token).toEqual('test-guest'));
  act(() => {
    socket.listeners.connect();
    socket.listeners['app:changed']('rekha');
    vi.advanceTimersByTime(200);
  });
  expect(screen.getByText('0')).toBeTruthy();
  act(() => { socket.listeners.connect(); vi.advanceTimersByTime(200); });
  expect(screen.getByText('1')).toBeTruthy();
  act(() => { socket.listeners['app:changed']('doctors'); vi.advanceTimersByTime(200); });
  expect(screen.getByText('2')).toBeTruthy();
  unmount();
  expect(socket.disconnect).toHaveBeenCalledTimes(1);
  expect(socket.removeAllListeners).toHaveBeenCalledTimes(1);
});

it('receives live emergency alerts with an in-memory staff token after the legacy dashboard retires', async () => {
  rememberPhoneSession('staff-token');
  let alerts = [];
  mocks.get.mockImplementation(async url => {
    if (url.startsWith('/volunteers/')) throw { response: { status: 410 } };
    if (url === '/notifications') return { data: alerts };
    throw new Error('Unexpected URL');
  });
  render(<VolunteerHome />);
  await screen.findByText('No recent emergency alerts.');
  const socket = mocks.clients[0];
  expect(localStorage.getItem('token')).toBeNull();
  socket.options.auth(auth => expect(auth.token).toEqual('staff-token'));
  alerts = [{ _id: 'event', type: 'Emergency', message: 'Dispatch update' },
    { _id: 'other', type: 'System', message: 'Other message' }];
  act(() => socket.listeners['app:changed']('notifications'));
  expect(await screen.findByText('Dispatch update')).toBeTruthy();
  expect(screen.queryByText('Other message')).toBeNull();
});
