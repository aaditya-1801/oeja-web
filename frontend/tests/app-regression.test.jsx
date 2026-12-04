import React from 'react';
import axios from 'axios';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Link, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';

let respondToRequest;
let capturedRequests;
const testAdapter = async (config) => {
  capturedRequests.push(config);
  return respondToRequest(config);
};
axios.defaults.adapter = testAdapter;

const { default: api } = await import('../src/services/api.js');
const phoneSession = await import('../src/services/phoneSession.js');
const askdoc = await import('../src/services/askdoc.service.js');
const { default: authReducer, logout } = await import('../src/store/slices/authSlice.js');
const { default: Login } = await import('../src/pages/Auth/Login.jsx');
const { default: AdminRekhaBookings } = await import('../src/pages/AdminDashboard/AdminRekhaBookings.jsx');
const { default: AdminRekhaRefunds } = await import('../src/pages/AdminDashboard/AdminRekhaRefunds.jsx');
const { default: HelperHome } = await import('../src/pages/HelperDashboard/HelperHome.jsx');
const { default: RekhaBookingDetailsPage } = await import('../src/pages/PatientDashboard/RekhaBookingDetailsPage.jsx');
const { default: PrivateRoute } = await import('../src/routes/PrivateRoute.jsx');
const { default: RoleRoute } = await import('../src/routes/RoleRoute.jsx');
const { default: AppRoutes } = await import('../src/routes/AppRoutes.jsx');

const successfulResponse = (config, data = { ok: true }) => ({
  data,
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});

const makeStore = (auth = {
  user: null,
  token: null,
  isAuthenticated: false,
  role: null,
}) => configureStore({
  reducer: { auth: authReducer },
  preloadedState: { auth },
});

const PathProbe = () => {
  const location = useLocation();
  return (
    <output data-testid="current-path" data-from={location.state?.from?.pathname || ''}>
      {location.pathname}
    </output>
  );
};

const LocationAttempt = ({ destination }) => {
  const navigate = useNavigate();
  const [error, setError] = React.useState('');
  return (
    <>
      <button onClick={() => {
        try {
          navigate(destination);
        } catch (navigationError) {
          setError(navigationError.message);
        }
      }}>Navigate</button>
      {error && <p role="alert">{error}</p>}
    </>
  );
};

describe('frontend security and dependency regressions', () => {
  beforeEach(() => {
    capturedRequests = [];
    respondToRequest = async (config) => successfulResponse(config);
    localStorage.clear();
    sessionStorage.clear();
    phoneSession.forgetPhoneSession();
  });

  it('attaches the stored bearer token and preserves API error responses', async () => {
    localStorage.setItem('token', 'patient-test-token');
    await api.get('/private/records');
    expect(capturedRequests.at(-1).headers.get('Authorization')).toBe('Bearer patient-test-token');

    respondToRequest = async (config) => {
      throw Object.assign(new Error('request failed'), {
        response: { status: 503, data: { message: 'Service unavailable' }, config },
      });
    };
    await expect(api.get('/private/records')).rejects.toMatchObject({
      response: { status: 503, data: { message: 'Service unavailable' } },
    });
  });

  it('refreshes an expired access token once and retries the protected request', async () => {
    localStorage.setItem('token', 'expired-access-token');
    localStorage.setItem('refreshToken', 'valid-refresh-token');
    const refreshCalls = [];
    const protectedCalls = [];
    respondToRequest = async (config) => {
      if (config.url.endsWith('/auth/refresh')) {
        refreshCalls.push(config);
        return successfulResponse(config, { token: 'renewed-access-token' });
      }
      const authorization = config.headers.get('Authorization');
      protectedCalls.push(authorization);
      if (authorization === 'Bearer expired-access-token') {
        throw Object.assign(new Error('expired'), { config, response: { status: 401, data: { message: 'Not authorized, token failed' }, config } });
      }
      return successfulResponse(config, { ok: true });
    };

    const [first, second] = await Promise.all([api.get('/private/first'), api.get('/private/second')]);
    expect(first.data.ok).toBe(true);
    expect(second.data.ok).toBe(true);
    expect(refreshCalls).toHaveLength(1);
    expect(localStorage.getItem('token')).toBe('renewed-access-token');
    expect(protectedCalls.filter((authorization) => authorization === 'Bearer renewed-access-token')).toHaveLength(2);
  });

  it('does not refresh or retry the original request more than once after a second 401', async () => {
    localStorage.setItem('token', 'expired-access-token');
    localStorage.setItem('refreshToken', 'valid-refresh-token');
    let refreshCalls = 0;
    let protectedCalls = 0;
    respondToRequest = async (config) => {
      if (config.url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return successfulResponse(config, { token: 'renewed-access-token' });
      }
      protectedCalls += 1;
      throw Object.assign(new Error('still unauthorized'), {
        config,
        response: { status: 401, data: { message: 'Not authorized' }, config },
      });
    };

    await expect(api.get('/private/always-unauthorized')).rejects.toMatchObject({
      response: { status: 401, data: { message: 'Not authorized' } },
    });
    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(2);
  });

  it('logout clears access, refresh, and user state without changing other storage', () => {
    localStorage.setItem('token', 'access');
    localStorage.setItem('refreshToken', 'refresh');
    localStorage.setItem('user', JSON.stringify({ _id: 'patient-1', role: 'Patient' }));
    localStorage.setItem('unrelated-preference', 'keep');
    const store = makeStore({
      user: { _id: 'patient-1', role: 'Patient' }, token: 'access', refreshToken: 'refresh',
      isAuthenticated: true, role: 'Patient',
    });

    store.dispatch(logout());
    expect(store.getState().auth).toMatchObject({ user: null, token: null, refreshToken: null, isAuthenticated: false, role: null });
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(localStorage.getItem('unrelated-preference')).toBe('keep');
  });

  it('preserves AskDoc order and verification request payloads', async () => {
    await askdoc.createAskDocPaymentOrder({ token: 'askdoc-token', amount: 25000 });
    const order = capturedRequests.at(-1);
    expect(order.url).toBe('/payments/create-order');
    expect(JSON.parse(order.data)).toEqual({ appointmentId: null, amount: 25000 });
    expect(order.headers.get('Authorization')).toBe('Bearer askdoc-token');

    await askdoc.verifyAskDocPayment({
      token: 'askdoc-token',
      razorpay_order_id: 'order_123',
      razorpay_payment_id: 'pay_123',
      razorpay_signature: 'signature',
      paymentId: 'payment-record-123',
    });
    const verification = capturedRequests.at(-1);
    expect(verification.url).toBe('/payments/verify');
    expect(JSON.parse(verification.data)).toEqual({
      razorpay_order_id: 'order_123',
      razorpay_payment_id: 'pay_123',
      razorpay_signature: 'signature',
      paymentId: 'payment-record-123',
    });
    expect(verification.headers.get('Authorization')).toBe('Bearer askdoc-token');
  });

  it('passes browser-native multipart FormData through the API client unchanged', async () => {
    const body = new FormData();
    body.append('file', new File(['test document'], 'record.pdf', { type: 'application/pdf' }));
    await api.post('/medical-records/upload', body);
    expect(capturedRequests.at(-1).data).toBe(body);
    expect(capturedRequests.at(-1).data.get('file').name).toBe('record.pdf');
  });

  it('authenticates through the existing login flow and redirects by role', async () => {
    respondToRequest = async (config) => successfulResponse(config, {
      token: 'new-session-token',
      refreshToken: 'new-refresh-token',
      user: { _id: 'patient-1', role: 'Patient' },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/patient/dashboard" element={<p>Patient dashboard</p>} />
        </Routes>
        <PathProbe />
      </MemoryRouter>,
      { wrapper: ({ children }) => <ProviderWithStore store={makeStore()}>{children}</ProviderWithStore> }
    );

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'patient@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'safe-password' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Patient dashboard')).toBeTruthy();
    expect(localStorage.getItem('refreshToken')).toBe('new-refresh-token');
    expect(screen.getByTestId('current-path').textContent).toBe('/patient/dashboard');
    expect(localStorage.getItem('token')).toBe('new-session-token');
  });

  it('completes staff password plus OTP sign-in without persisting the access token', async () => {
    sessionStorage.setItem('auth:returnTo', '/admin/dashboard?tab=review');
    const staffRequests = [];
    respondToRequest = async (config) => {
      staffRequests.push(config);
      if (config.url.endsWith('/auth/login')) {
        throw Object.assign(new Error('staff requires second factor'), {
          config,
          response: { status: 403, data: { code: 'STAFF_2FA_REQUIRED', message: 'Staff verification required' }, config },
        });
      }
      if (config.url.endsWith('/auth/phone/staff/login')) {
        return successfulResponse(config, { challengeToken: 'challenge-token' });
      }
      return successfulResponse(config, {
        accessToken: 'short-lived-staff-access-token',
        user: { _id: '507f1f77bcf86cd799439301', role: 'Admin', firstName: 'Admin' },
      });
    };

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/admin/dashboard" element={<p>Admin dashboard</p>} />
        </Routes>
        <PathProbe />
      </MemoryRouter>,
      { wrapper: ({ children }) => <ProviderWithStore store={makeStore()}>{children}</ProviderWithStore> }
    );

    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'staff-password' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/verification code was sent/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /verify and sign in/i }));

    expect(await screen.findByText('Admin dashboard')).toBeTruthy();
    expect(staffRequests.map((request) => request.url)).toEqual([
      '/auth/login', '/auth/phone/staff/login', '/auth/phone/staff/otp',
    ]);
    expect(JSON.parse(staffRequests[2].data)).toEqual({ challengeToken: 'challenge-token', otp: '123456' });
    expect(localStorage.getItem('token')).toBeNull();
    expect(sessionStorage.getItem('oeja:phone-session')).toBe('1');
  });

  it('shows the existing safe login error message when authentication fails', async () => {
    respondToRequest = async (config) => {
      throw Object.assign(new Error('login failed'), {
        response: { status: 401, data: { message: 'Invalid credentials' }, config },
      });
    };
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
      { wrapper: ({ children }) => <ProviderWithStore store={makeStore()}>{children}</ProviderWithStore> }
    );
    fireEvent.change(screen.getByPlaceholderText('name@example.com'), { target: { value: 'patient@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Invalid credentials')).toBeTruthy();
  });

  it('protects deep links and preserves the attempted path for login', async () => {
    render(
      <MemoryRouter initialEntries={['/patient/records?tab=recent']}>
        <ProviderWithStore store={makeStore()}>
          <Routes>
            <Route path="/login" element={<p>Login screen</p>} />
            <Route element={<PrivateRoute />}>
              <Route element={<RoleRoute allowedRoles={['Patient']} />}>
                <Route path="/patient/records" element={<p>Private records</p>} />
              </Route>
            </Route>
          </Routes>
          <PathProbe />
        </ProviderWithStore>
      </MemoryRouter>
    );
    expect(await screen.findByText('Login screen')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/login'));
    expect(screen.getByTestId('current-path').dataset.from).toBe('/patient/records');
  });

  it('keeps role-protected routes closed and sends unknown application routes home', async () => {
    const patientStore = makeStore({
      user: { _id: 'patient-1', role: 'Patient' },
      token: 'patient-token',
      isAuthenticated: true,
      role: 'Patient',
    });
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <ProviderWithStore store={patientStore}>
          <AppRoutes />
          <PathProbe />
        </ProviderWithStore>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/'));
    expect(screen.queryByText('Admin Dashboard')).toBeNull();
    unmount();

    render(
      <MemoryRouter initialEntries={['/unknown/deep/path']}>
        <ProviderWithStore store={makeStore()}>
          <AppRoutes />
          <PathProbe />
        </ProviderWithStore>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByTestId('current-path').textContent).toBe('/'));
  });

  it.each(['\\\\external.example\\path', '//external.example/path'])(
    'does not navigate the browser away for unsafe destination %s', async (destination) => {
      const originalOrigin = window.location.origin;
      render(
        <MemoryRouter initialEntries={['/']}>
          <LocationAttempt destination={destination} />
          <PathProbe />
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('button', { name: 'Navigate' }));
      expect((await screen.findByRole('alert')).textContent).toBe('External navigation is not allowed');
      expect(window.location.origin).toBe(originalOrigin);
      expect(screen.getByTestId('current-path').textContent).toBe('/');
    }
  );

  it('shows server-returned Rekha booking status and snapshot price in the Admin operations view', async () => {
    respondToRequest = async (config) => successfulResponse(config, {
      bookings: [{
        _id: 'booking-1', status: 'pending_payment', date: '2026-11-13', slotStart: '09:00', durationCode: 'half_day',
        department: 'General Medicine', priceSnapshot: { totalAmountPaise: 14900, currency: 'INR' },
        patient: { user: { firstName: 'Demo', lastName: 'Patient' } },
        hospital: { name: 'OejaRekha Local Demo Hospital' },
      }],
    });
    render(<AdminRekhaBookings />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Admin' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    expect(await screen.findByText('OejaRekha Local Demo Hospital')).toBeTruthy();
    expect(screen.getByText('pending payment')).toBeTruthy();
    expect(screen.getByText('₹149.00 INR')).toBeTruthy();
  });

  it('shows assignment actions only after Helper approval and refreshes after a successful acceptance response', async () => {
    let accepted = false;
    const calls = [];
    const assignment = {
      _id: 'booking-1', status: 'confirmed', date: '2026-11-20', slotStart: '09:00', durationCode: 'half_day',
      department: 'General Medicine', hospital: { name: 'Demo Hospital', address: { city: 'Pune' } },
    };
    respondToRequest = async (config) => {
      calls.push({ method: config.method, url: config.url });
      if (config.url.endsWith('/rekha/helpers/me')) return successfulResponse(config, { helper: { verificationStatus: 'Approved', documents: [] } });
      if (config.url.endsWith('/rekha/helpers/jobs')) return successfulResponse(config, { assignments: accepted ? [] : [assignment] });
      if (config.url.endsWith('/rekha/helpers/assignments')) return successfulResponse(config, { assignments: accepted ? [assignment] : [] });
      if (config.url.endsWith('/rekha/helpers/jobs/booking-1/accept')) { accepted = true; return successfulResponse(config, { assignment, accepted: true }); }
      throw new Error(`Unexpected Helper request: ${config.url}`);
    };
    render(<HelperHome />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Helper' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    expect(await screen.findByRole('button', { name: 'Accept offer' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Accept offer' }));
    expect(await screen.findByText(/Assignment accepted/)).toBeTruthy();
    expect(screen.getByText('My assignments')).toBeTruthy();
    expect(calls.some((call) => call.method === 'post' && call.url.endsWith('/jobs/booking-1/accept'))).toBe(true);
  });

  it('lets an approved Helper decline the active offer and refreshes the offer list', async () => {
    let active = true;
    const calls = [];
    const offer = {
      _id: 'booking-decline', status: 'confirmed', sequence: 1,
      expiresAt: new Date(Date.now() + 180000).toISOString(), date: '2026-11-20', slotStart: '09:00',
      durationCode: 'half_day', department: 'General Medicine', hospital: { name: 'Demo Hospital', address: { city: 'Pune' } },
    };
    respondToRequest = async (config) => {
      calls.push({ method: config.method, url: config.url });
      if (config.url.endsWith('/rekha/helpers/me')) return successfulResponse(config, { helper: { verificationStatus: 'Approved', documents: [] } });
      if (config.url.endsWith('/rekha/helpers/jobs')) return successfulResponse(config, { assignments: active ? [offer] : [] });
      if (config.url.endsWith('/rekha/helpers/assignments')) return successfulResponse(config, { assignments: [] });
      if (config.url.endsWith('/rekha/helpers/jobs/booking-decline/decline')) { active = false; return successfulResponse(config, { declined: true, offered: true }); }
      throw new Error(`Unexpected Helper request: ${config.url}`);
    };
    render(<HelperHome />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Helper' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    expect(await screen.findByRole('button', { name: 'Decline' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText(/Offer declined/)).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.method === 'post' && call.url.endsWith('/jobs/booking-decline/decline'))).toBe(true));
    expect(screen.getByText('No active assignment offers right now.')).toBeTruthy();
  });

  it('runs the Helper visit lifecycle in order after entering the Patient-shared code', async () => {
    let visitStatus = 'assigned';
    const calls = [];
    const assignment = { _id: 'visit-1', status: 'confirmed', date: '2026-11-20', slotStart: '09:00', durationCode: 'half_day', department: 'General Medicine', hospital: { name: 'Demo Hospital', address: { city: 'Pune' } } };
    respondToRequest = async (config) => {
      calls.push(config);
      if (config.url.endsWith('/rekha/helpers/me')) return successfulResponse(config, { helper: { verificationStatus: 'Approved', documents: [] } });
      if (config.url.endsWith('/rekha/helpers/jobs')) return successfulResponse(config, { assignments: [] });
      if (config.url.endsWith('/rekha/helpers/assignments')) return successfulResponse(config, { assignments: [{ ...assignment, visitStatus }] });
      if (config.url.endsWith('/rekha/helpers/jobs/visit-1/meeting-code')) { visitStatus = 'checked_in'; return successfulResponse(config, { visitStatus }); }
      if (config.url.endsWith('/rekha/helpers/jobs/visit-1/visit-status')) { visitStatus = JSON.parse(config.data).status; return successfulResponse(config, { visitStatus }); }
      throw new Error(`Unexpected Helper request: ${config.url}`);
    };
    render(<HelperHome />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Helper' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    const input = await screen.findByLabelText('Meeting code for Demo Hospital');
    fireEvent.change(input, { target: { value: '0427' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify code & check in' }));
    expect(await screen.findByRole('button', { name: 'Start visit' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start visit' }));
    expect(await screen.findByRole('button', { name: 'Complete visit' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Complete visit' }));
    expect(await screen.findByText('Visit completed')).toBeTruthy();
    const verifyRequest = calls.find((config) => config.url.endsWith('/meeting-code'));
    expect(JSON.parse(verifyRequest.data)).toEqual({ code: '0427' });
  });

  it('runs meeting-code check-in followed by the ordered start and completion actions', async () => {
    let visitStatus = 'assigned';
    const calls = [];
    const assignment = {
      _id: 'booking-visit', status: 'confirmed', visitStatus, date: '2026-11-20', slotStart: '09:00', durationCode: 'half_day',
      department: 'General Medicine', hospital: { name: 'Demo Hospital', address: { city: 'Pune' } },
    };
    respondToRequest = async (config) => {
      calls.push(config);
      if (config.url.endsWith('/rekha/helpers/me')) return successfulResponse(config, { helper: { verificationStatus: 'Approved', documents: [] } });
      if (config.url.endsWith('/rekha/helpers/jobs')) return successfulResponse(config, { assignments: [] });
      if (config.url.endsWith('/rekha/helpers/assignments')) return successfulResponse(config, { assignments: [{ ...assignment, visitStatus }] });
      if (config.url.endsWith('/rekha/helpers/jobs/booking-visit/meeting-code')) { visitStatus = 'checked_in'; return successfulResponse(config, { visitStatus }); }
      if (config.url.endsWith('/rekha/helpers/jobs/booking-visit/visit-status')) { visitStatus = JSON.parse(config.data).status; return successfulResponse(config, { visitStatus }); }
      throw new Error(`Unexpected Helper request: ${config.url}`);
    };
    render(<HelperHome />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Helper' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    const codeInput = await screen.findByLabelText('Meeting code for Demo Hospital');
    fireEvent.change(codeInput, { target: { value: '0427' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify code & check in' }));
    expect(await screen.findByRole('button', { name: 'Start visit' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start visit' }));
    expect(await screen.findByRole('button', { name: 'Complete visit' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Complete visit' }));
    expect(await screen.findByText('Visit completed')).toBeTruthy();
    const checkInRequest = calls.find((config) => config.url.endsWith('/meeting-code'));
    expect(JSON.parse(checkInRequest.data)).toEqual({ code: '0427' });
  });

  it('loads the meeting code for a confirmed assigned booking using visitStatus from the API', async () => {
    const bookingId = 'booking-assigned';
    respondToRequest = async (config) => {
      if (config.url.endsWith(`/rekha/bookings/${bookingId}`)) return successfulResponse(config, { booking: {
        _id: bookingId, status: 'confirmed', visitStatus: 'assigned', helper: { user: { firstName: 'Approved', lastName: 'Helper' } },
        hospital: { name: 'Demo Hospital' }, department: 'General Medicine', date: '2026-11-20', slotStart: '09:00', durationCode: 'half_day',
        priceSnapshot: { totalAmountPaise: 14900, currency: 'INR' },
      } });
      if (config.url.endsWith(`/rekha/bookings/${bookingId}/payment-status`)) return successfulResponse(config, { bookingStatus: 'confirmed', payments: [] });
      if (config.url.endsWith(`/rekha/bookings/${bookingId}/meeting-code`)) return successfulResponse(config, { meetingCode: '0427', visitStatus: 'assigned' });
      throw new Error(`Unexpected Patient Rekha request: ${config.url}`);
    };

    render(
      <MemoryRouter initialEntries={[`/patient/rekha/bookings/${bookingId}`]}>
        <Routes><Route path="/patient/rekha/bookings/:bookingId" element={<RekhaBookingDetailsPage />} /></Routes>
      </MemoryRouter>,
      { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Patient' })}>{children}</ProviderWithStore> }
    );

    expect(await screen.findByText('0427')).toBeTruthy();
    expect(capturedRequests.some((config) => config.url.endsWith(`/rekha/bookings/${bookingId}/meeting-code`))).toBe(true);
  });

  it('does not request Helper job APIs while verification is pending', async () => {
    respondToRequest = async (config) => successfulResponse(config, { helper: { verificationStatus: 'Pending', documents: [] } });
    render(<HelperHome />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Helper' })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    expect(await screen.findByText('Under Admin review')).toBeTruthy();
    expect(capturedRequests.some((config) => config.url.includes('/rekha/helpers/jobs'))).toBe(false);
  });

  it('shows Admin refund operation state and audit history without exposing provider response bodies', async () => {
    respondToRequest = async (config) => {
      if (config.url.endsWith('/admin/rekha-refunds')) return successfulResponse(config, { refunds: [{
        _id: 'refund-admin-1', amountPaise: 7450, reason: 'cancellation_late', state: 'provider_pending',
        providerRefundId: 'rfnd_demo_1', providerRefundStatus: 'pending', providerPaymentId: 'pay_demo_1',
        payment: { capturedAmountPaise: 14900, refundedAmountPaise: 0 }, booking: { date: '2026-12-01', hospital: { name: 'Demo Hospital' } },
        attempts: 2, nextAttemptAt: '2026-11-13T12:00:00.000Z', auditEvents: [{ _id: 'refund-audit-1', action: 'RETRY_SCHEDULED', attempt: 2, occurredAt: '2026-11-13T11:00:00.000Z', outcomeCode: 'PROVIDER_OUTCOME_AMBIGUOUS' }],
      }] });
      throw new Error(`Unexpected Admin refund request: ${config.url}`);
    };
    render(<AdminRekhaRefunds />, { wrapper: ({ children }) => <ProviderWithStore store={makeStore({ role: 'Admin', isAuthenticated: true })}><MemoryRouter>{children}</MemoryRouter></ProviderWithStore> });
    expect(await screen.findByText('Demo Hospital · 2026-12-01')).toBeTruthy();
    expect(screen.getByText('₹74.50 INR')).toBeTruthy();
    expect(screen.getByText('rfnd_demo_1')).toBeTruthy();
    fireEvent.click(screen.getByText('Audit history (1)'));
    expect(await screen.findByText(/PROVIDER_OUTCOME_AMBIGUOUS/)).toBeTruthy();
    expect(capturedRequests.some((config) => config.url.endsWith('/admin/rekha-refunds'))).toBe(true);
  });
});

const ProviderWithStore = ({ store, children }) => <Provider store={store}>{children}</Provider>;
