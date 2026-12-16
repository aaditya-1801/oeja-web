import api from './api';

export const getRekhaHospitals = () => api.get('/hospitals');
export const getPublicRekhaPricing = () => api.get('/rekha/pricing');
export const estimateRekhaPricing = (payload) => api.post('/rekha/pricing/estimate', payload);
export const discoverRekhaWorkers = (params) => api.get('/rekha/workers', { params });
export const getRekhaSlots = (params) => api.get('/rekha/slots', { params });
export const getBookablePatients = () => api.get('/rekha/patients');
export const createRekhaBooking = (payload, idempotencyKey) => api.post('/rekha/bookings', payload, { headers: { 'Idempotency-Key': idempotencyKey } });
export const getRekhaBooking = (id) => api.get(`/rekha/bookings/${id}`);
export const getRekhaMeetingCode = (id) => api.get(`/rekha/bookings/${id}/meeting-code`);
export const getMyRekhaBookings = () => api.get('/rekha/bookings');
export const cancelRekhaBooking = (id) => api.post(`/rekha/bookings/${id}/cancel`);
export const createRekhaPaymentOrder = (bookingId, idempotencyKey) => api.post(`/rekha/bookings/${bookingId}/payment-orders`, {}, { headers: { 'Idempotency-Key': idempotencyKey } });
export const verifyRekhaPayment = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/payments/verify`, payload);
export const getRekhaPaymentStatus = (bookingId) => api.get(`/rekha/bookings/${bookingId}/payment-status`);

// Blueprint live timeline, chat, QR approvals, masked calls, shifts, emergency, ABHA, ratings, complaints, claims
export const getRekhaBookingTimeline = (bookingId) => api.get(`/rekha/bookings/${bookingId}/timeline`);
export const settleRekhaFinalBalance = (bookingId) => api.post(`/rekha/bookings/${bookingId}/settle-balance`);
export const syncRekhaReportsToAbha = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/sync-abha`, payload);
export const getRekhaBookingChat = (bookingId) => api.get(`/rekha/bookings/${bookingId}/chat`);
export const postRekhaBookingChat = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/chat`, payload);
export const uploadRekhaChatFile = (bookingId, formData) => api.post(`/rekha/bookings/${bookingId}/chat/upload`, formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
export const getRekhaChatFileUrl = (bookingId, messageId, inline = true) => api.get(`/rekha/bookings/${bookingId}/chat/${messageId}/file`, { params: { inline } });
export const saveRekhaChatFileToVault = (bookingId, messageId, recordType = 'Report') => api.post(`/rekha/bookings/${bookingId}/chat/${messageId}/save-to-vault`, { recordType });
export const closeRekhaBookingChat = (bookingId) => api.post(`/rekha/bookings/${bookingId}/chat/close`);
export const confirmDevRekhaPayment = (bookingId) => api.post(`/rekha/bookings/${bookingId}/confirm-dev-payment`);
export const actOnRekhaQrPayment = (bookingId, messageId, payload) => api.post(`/rekha/bookings/${bookingId}/chat/${messageId}/qr-action`, payload);
export const requestRekhaMaskedCall = (bookingId) => api.post(`/rekha/bookings/${bookingId}/masked-call`);
export const uploadRekhaCallRecording = (bookingId, formData) => api.post(`/rekha/bookings/${bookingId}/calls/recording`, formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
export const fetchRekhaCallRecordingBlob = (bookingId, messageId) => api.get(`/rekha/bookings/${bookingId}/calls/${messageId}/audio`, {
  responseType: 'blob',
});
export const confirmRekhaTaskClosure = (bookingId) => api.post(`/rekha/bookings/${bookingId}/confirm-closure`);
export const disputeRekhaTaskClosure = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/dispute-closure`, payload);
export const markAllNotificationsRead = () => api.put('/notifications/read-all');
export const getRekhaBookingShifts = (bookingId) => api.get(`/rekha/bookings/${bookingId}/shifts`);
export const chooseRekhaShiftReplacement = (bookingId, replacementHelperId) => api.post(`/rekha/bookings/${bookingId}/shifts/replacement`, { replacementHelperId });
export const completeRekhaShiftHandover = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/shifts/handover`, payload);
export const triggerRekhaEmergency = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/emergency`, payload);
export const submitRekhaRating = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/ratings`, payload);
export const createRekhaComplaint = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/complaints`, payload);
export const fileRekhaInsuranceClaim = (bookingId, payload) => api.post(`/rekha/bookings/${bookingId}/insurance-claims`, payload);

// Admin & Ops Safety Desk
export const getAdminRekhaHospitals = () => api.get('/admin/rekha-hospitals');
export const createAdminRekhaHospital = (payload) => api.post('/admin/rekha-hospitals', payload);
export const updateAdminRekhaHospital = (id, payload) => api.put(`/admin/rekha-hospitals/${id}`, payload);
export const getAdminRekhaBookings = () => api.get('/admin/rekha-bookings');
export const getAdminRekhaAuditChat = (bookingId) => api.get(`/admin/rekha-bookings/${bookingId}/audit-chat`);
export const getAdminRekhaRefunds = () => api.get('/admin/rekha-refunds');
export const getAdminRekhaLiveDesk = () => api.get('/admin/rekha-live-desk');
export const getAdminRekhaEmergencies = () => api.get('/admin/rekha-emergencies');
export const updateAdminRekhaEmergency = (incidentId, payload) => api.put(`/admin/rekha-emergencies/${incidentId}`, payload);
export const getAdminRekhaComplaints = () => api.get('/admin/rekha-complaints');
export const resolveAdminRekhaComplaint = (complaintId, payload) => api.put(`/admin/rekha-complaints/${complaintId}`, payload);
export const getAdminInsuranceClaims = () => api.get('/admin/rekha-insurance-claims');
export const updateAdminInsuranceClaim = (claimId, payload) => api.put(`/admin/rekha-insurance-claims/${claimId}`, payload);
export const getAdminWorkerPayouts = () => api.get('/admin/rekha-payouts');
export const createAdminWorkerPayout = (payload) => api.post('/admin/rekha-payouts', payload);
export const markAdminWorkerPayoutPaid = (payoutId, payload) => api.put(`/admin/rekha-payouts/${payoutId}/paid`, payload);
export const getAdminRekhaPricing = () => api.get('/admin/rekha/pricing-config');
export const publishAdminRekhaPricing = (payload) => api.post('/admin/rekha/pricing-config', payload);

// Family access
export const grantPatientFamilyAccess = (payload) => api.post('/patients/family-access', payload);
export const getPatientFamilyAccess = () => api.get('/patients/family-access');
export const updatePatientFamilyAccess = (id, payload) => api.patch(`/patients/family-access/${id}`, payload);
export const revokePatientFamilyAccess = (id) => api.delete(`/patients/family-access/${id}`);
