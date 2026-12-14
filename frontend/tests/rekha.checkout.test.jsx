import React from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const services = vi.hoisted(() => ({
  getRekhaHospitals: vi.fn(), getBookablePatients: vi.fn(), getPatientFamilyAccess: vi.fn(), getPublicRekhaPricing: vi.fn(),
  estimateRekhaPricing: vi.fn(), getRekhaSlots: vi.fn(), createRekhaBooking: vi.fn(), getRekhaBooking: vi.fn(), getRekhaPaymentStatus: vi.fn(),
  createRekhaPaymentOrder: vi.fn(), verifyRekhaPayment: vi.fn(), getMyRekhaBookings: vi.fn(), cancelRekhaBooking: vi.fn(),
  getRekhaBookingChat: vi.fn(), postRekhaBookingChat: vi.fn(), uploadRekhaChatFile: vi.fn(), getRekhaChatFileUrl: vi.fn(),
  saveRekhaChatFileToVault: vi.fn(), closeRekhaBookingChat: vi.fn(), confirmDevRekhaPayment: vi.fn(),
  settleRekhaFinalBalance: vi.fn(), submitRekhaRating: vi.fn(), triggerRekhaEmergency: vi.fn(),
  discoverRekhaWorkers: vi.fn(), uploadRekhaCallRecording: vi.fn(), fetchRekhaCallRecordingBlob: vi.fn(),
  confirmRekhaTaskClosure: vi.fn(), disputeRekhaTaskClosure: vi.fn(),
}));
const checkout = vi.hoisted(() => ({ loadRazorpaySdk: vi.fn(), openRazorpayCheckout: vi.fn() }));

vi.mock('../src/services/rekha.service', () => services);
vi.mock('../src/utils/razorpay', () => checkout);

import RekhaBookingPage from '../src/pages/PatientDashboard/RekhaBookingPage.jsx';
import RekhaBookingDetailsPage from '../src/pages/PatientDashboard/RekhaBookingDetailsPage.jsx';
import RekhaBookingsPage from '../src/pages/PatientDashboard/RekhaBookingsPage.jsx';
import authReducer from '../src/store/slices/authSlice.js';
import PrivateRoute from '../src/routes/PrivateRoute.jsx';
import RoleRoute from '../src/routes/RoleRoute.jsx';

const future = new Date(Date.now() + 600_000).toISOString();
const snapshot = { pricingConfigVersion: 3, components: [{ code: 'REKHA_HALF', amountPaise: 14900 }], totalAmountPaise: 14900, currency: 'INR', refundPolicyVersion: 1 };
const pendingBooking = { _id: 'booking-1', status: 'pending_payment', hospital: { _id: 'hospital-1', name: 'Oeja Hospital', address: { city: 'Delhi' } }, department: 'Cardiology', durationCode: 'half_day', date: '2026-12-01', slotStart: '09:00', expiresAt: future, priceSnapshot: snapshot };
const store = () => configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: { user: { _id: 'patient-1', role: 'Patient' }, token: 'patient-token', isAuthenticated: true, role: 'Patient' } } });
const renderFlow = (initialEntry = '/patient/rekha/book') => render(<Provider store={store()}><MemoryRouter initialEntries={[initialEntry]}><Routes>
  <Route path="/patient/rekha/book" element={<RekhaBookingPage />} />
  <Route path="/patient/rekha/bookings" element={<RekhaBookingsPage />} />
  <Route path="/patient/rekha/bookings/:bookingId" element={<RekhaBookingDetailsPage />} />
</Routes></MemoryRouter></Provider>);

describe('OejaRekha family booking and checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    services.getRekhaHospitals.mockResolvedValue({ data: { hospitals: [{ _id: 'hospital-1', name: 'Oeja Hospital', address: { city: 'Delhi', line1: 'Main Road' }, timeZone: 'Asia/Kolkata', departments: [{ name: 'Cardiology', enabled: true }], bookingConfig: { visitDurations: [{ code: 'half_day', label: 'Half day' }] } }] } });
    services.getBookablePatients.mockResolvedValue({ data: { patients: [{ _id: 'patient-record-1', name: 'Asha Patient' }] } });
    services.getPatientFamilyAccess.mockResolvedValue({ data: { access: [] } });
    services.getPublicRekhaPricing.mockResolvedValue({ data: { pricing: { version: 3, currency: 'INR', components: { REKHA_HALF: { amountPaise: 14900, availableForBooking: true }, REKHA_FULL: { amountPaise: 24900, availableForBooking: true }, REKHA_EXTRA_30: { amountPaise: 4000, availableForBooking: false } } } } });
    services.estimateRekhaPricing.mockResolvedValue({ data: { quote: { dayRatePaise: 10000, upfrontHours: 2, upfrontServiceFeePaise: 20000, tripProtectionFeePaise: 1500, upfrontTotalPaise: 21500, estimatedFullTotalPaise: 21500 } } });
    services.getRekhaSlots.mockResolvedValue({ data: { slots: [{ slotId: 'slot-1', start: '09:00', end: '10:00', offsetMinutes: 330, offsetLabel: 'UTC+05:30', remainingCapacity: 2 }] } });
    services.createRekhaBooking.mockResolvedValue({ data: { booking: pendingBooking } });
    services.getRekhaBooking.mockResolvedValue({ data: { booking: pendingBooking } });
    services.getRekhaPaymentStatus.mockResolvedValue({ data: { bookingStatus: 'pending_payment', payments: [] } });
    services.createRekhaPaymentOrder.mockResolvedValue({ data: { payment: { id: 'payment-1' }, order: { id: 'order-1', amount: 14900, currency: 'INR' }, keyId: 'rzp_test_public' } });
    services.verifyRekhaPayment.mockResolvedValue({ data: { payment: { state: 'captured', captureState: 'captured' } } });
    services.getMyRekhaBookings.mockResolvedValue({ data: { bookings: [] } });
    services.getRekhaBookingChat.mockResolvedValue({ data: { messages: [], chatSession: { status: 'open' } } });
    services.discoverRekhaWorkers.mockResolvedValue({ data: { workers: [], fallbackWorkers: [], filterMatched: true, hasActiveFilters: false, totalAvailableCount: 0 } });
    checkout.loadRazorpaySdk.mockResolvedValue(true);
    checkout.openRazorpayCheckout.mockResolvedValue({ razorpay_order_id: 'order-1', razorpay_payment_id: 'pay-1', razorpay_signature: 'signed-callback' });
  });

  it('creates a server-priced booking, opens checkout with the order amount, and confirms only from backend status', async () => {
    let statusCall = 0;
    services.getRekhaPaymentStatus.mockImplementation(async () => ({ data: statusCall++ === 0
      ? { bookingStatus: 'pending_payment', payments: [] }
      : { bookingStatus: 'confirmed', payments: [{ state: 'captured', captureState: 'captured', amountPaise: 14900, currency: 'INR' }] } }));
    services.getRekhaBooking.mockImplementation(async () => ({ data: { booking: services.getRekhaBooking.mock.calls.length > 1 ? { ...pendingBooking, status: 'confirmed' } : pendingBooking } }));

    renderFlow();
    await screen.findByText('Asha Patient');
    fireEvent.change(screen.getByLabelText(/Hospital \/ Clinic Name/i), { target: { value: 'Oeja Hospital' } });
    fireEvent.change(screen.getByLabelText(/Pickup Area \/ Locality/i), { target: { value: 'Lajpat Nagar, Delhi' } });
    fireEvent.click(screen.getByRole('checkbox'));
    await screen.findByText('₹215.00');
    fireEvent.click(screen.getByRole('button', { name: /Continue to Payment & Chat/i }));
    await screen.findByRole('heading', { name: 'Booking details' });

    expect(services.createRekhaBooking).toHaveBeenCalledWith(expect.not.objectContaining({ amount: expect.anything(), amountPaise: expect.anything() }), expect.any(String));
    fireEvent.click(await screen.findByRole('button', { name: 'Pay securely' }));
    await screen.findByText('Payment and booking are confirmed by the server.');
    expect(services.createRekhaPaymentOrder).toHaveBeenCalledWith('booking-1', expect.any(String));
    expect(checkout.openRazorpayCheckout).toHaveBeenCalledWith(expect.objectContaining({ key: 'rzp_test_public', order_id: 'order-1', amount: 14900, currency: 'INR' }));
    expect(services.verifyRekhaPayment).toHaveBeenCalledWith('booking-1', { razorpay_order_id: 'order-1', razorpay_payment_id: 'pay-1', razorpay_signature: 'signed-callback' });
  });

  it('keeps an uncertain checkout on the same payment identity and waits for backend status', async () => {
    let statusCall = 0;
    services.getRekhaPaymentStatus.mockImplementation(async () => {
      const call = statusCall++;
      return { data: call === 0 ? { bookingStatus: 'pending_payment', payments: [] }
        : call === 1 ? { bookingStatus: 'pending_payment', payments: [{ state: 'captured', captureState: 'captured', amountPaise: 14900, currency: 'INR' }] }
          : { bookingStatus: 'confirmed', payments: [{ state: 'captured', captureState: 'captured', amountPaise: 14900, currency: 'INR' }] } };
    });
    services.verifyRekhaPayment.mockRejectedValueOnce(new Error('network timeout'));
    services.getRekhaBooking.mockResolvedValue({ data: { booking: pendingBooking } });
    renderFlow('/patient/rekha/bookings/booking-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Pay securely' }));
    await screen.findByText('Payment and booking are confirmed by the server.', {}, { timeout: 5000 });
    expect(services.createRekhaPaymentOrder).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('oeja-rekha-payment-idempotency:booking-1')).toBeTruthy();
  });

  it('does not offer payment for expired holds or bookings without a server price snapshot', async () => {
    services.getRekhaBooking.mockResolvedValue({ data: { booking: { ...pendingBooking, expiresAt: new Date(Date.now() - 1000).toISOString(), priceSnapshot: undefined } } });
    renderFlow('/patient/rekha/bookings/booking-1');
    await screen.findByText('This older booking has no price snapshot and cannot be paid online.');
    expect(screen.queryByRole('button', { name: 'Pay securely' })).toBeNull();
    expect(services.createRekhaPaymentOrder).not.toHaveBeenCalled();
  });

  it('treats checkout dismissal as uncertain and stops checkout when the backend says the hold expired', async () => {
    let statusCall = 0;
    services.getRekhaPaymentStatus.mockImplementation(async () => ({ data: statusCall++ === 0
      ? { bookingStatus: 'pending_payment', payments: [] }
      : { bookingStatus: 'expired', payments: [] } }));
    services.getRekhaBooking.mockImplementation(async () => ({ data: { booking: statusCall > 1 ? { ...pendingBooking, status: 'expired', expiresAt: null } : pendingBooking } }));
    checkout.openRazorpayCheckout.mockRejectedValueOnce(new Error('Payment was cancelled.'));
    renderFlow('/patient/rekha/bookings/booking-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Pay securely' }));
    await screen.findByText('This booking can no longer be paid.');
    expect(services.createRekhaPaymentOrder).toHaveBeenCalledTimes(1);
    expect(services.verifyRekhaPayment).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /payment|pay securely/i })).toBeNull();
  });

  it('retries a failed payment on the same per-booking order identity', async () => {
    let statusCall = 0;
    services.getRekhaPaymentStatus.mockImplementation(async () => ({ data: statusCall++ === 0
      ? { bookingStatus: 'pending_payment', payments: [{ state: 'failed', captureState: 'failed', amountPaise: 14900, currency: 'INR' }] }
      : { bookingStatus: 'confirmed', payments: [{ state: 'captured', captureState: 'captured', amountPaise: 14900, currency: 'INR' }] } }));
    services.getRekhaBooking.mockResolvedValue({ data: { booking: pendingBooking } });
    renderFlow('/patient/rekha/bookings/booking-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Retry payment with same order' }));
    await screen.findByText('Payment and booking are confirmed by the server.');
    expect(services.createRekhaPaymentOrder).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('oeja-rekha-payment-idempotency:booking-1')).toBeTruthy();
  });

  it('does not expose payment controls when payment status ownership is denied', async () => {
    services.getRekhaPaymentStatus.mockRejectedValue({ response: { status: 404 } });
    renderFlow('/patient/rekha/bookings/booking-1');
    await screen.findByText('Booking details');
    expect(screen.queryByRole('button', { name: 'Pay securely' })).toBeNull();
  });

  it('does not reopen checkout for an order whose outcome is still unknown', async () => {
    services.getRekhaPaymentStatus.mockResolvedValue({ data: { bookingStatus: 'pending_payment', payments: [{ state: 'order_created', captureState: 'pending', amountPaise: 14900, currency: 'INR' }] } });
    renderFlow('/patient/rekha/bookings/booking-1');
    expect(await screen.findByRole('button', { name: 'Check payment status' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /pay securely|retry payment|continue payment/i })).toBeNull();
    expect(services.createRekhaPaymentOrder).not.toHaveBeenCalled();
  });

  it('protects the Rekha booking deep link from unauthenticated users', async () => {
    const unauthenticatedStore = configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: { user: null, token: null, isAuthenticated: false, role: null } } });
    render(<Provider store={unauthenticatedStore}><MemoryRouter initialEntries={['/patient/rekha/bookings/booking-1']}><Routes>
      <Route path="/login" element={<p>Sign in to continue</p>} />
      <Route element={<PrivateRoute />}><Route element={<RoleRoute allowedRoles={['Patient']} />}><Route path="/patient/rekha/bookings/:bookingId" element={<RekhaBookingDetailsPage />} /></Route></Route>
    </Routes></MemoryRouter></Provider>);
    expect(await screen.findByText('Sign in to continue')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay securely' })).toBeNull();
    expect(services.getRekhaPaymentStatus).not.toHaveBeenCalled();
  });
});
