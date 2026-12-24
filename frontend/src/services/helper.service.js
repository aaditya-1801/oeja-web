import api from './api';

export const registerHelper = (formData, config) => api.post('/auth/register-helper', formData, config);

export const getMyHelperProfile = () => api.get('/rekha/helpers/me');
export const updateMyHelperProfile = (payload) => api.put('/rekha/helpers/me/profile', payload);
export const toggleMyHelperAvailability = (payload) => api.put('/rekha/helpers/me/availability', payload);
export const getMyHelperEarnings = () => api.get('/rekha/helpers/me/earnings');

export const getAvailableRekhaAssignments = () => api.get('/rekha/helpers/jobs');
export const getMyRekhaAssignments = () => api.get('/rekha/helpers/assignments');
export const acceptRekhaAssignment = (bookingId, offerId) => api.post(`/rekha/helpers/jobs/${bookingId}/accept`, { offerId });
export const declineRekhaAssignment = (bookingId, offerId) => api.post(`/rekha/helpers/jobs/${bookingId}/decline`, { offerId });
export const cancelAcceptedRekhaAssignment = (bookingId, reason = '') => api.post(`/rekha/helpers/jobs/${bookingId}/cancel-accepted`, { reason });
export const verifyRekhaMeetingCode = (bookingId, code) => api.post(`/rekha/helpers/jobs/${bookingId}/meeting-code`, { code });
export const updateRekhaVisitStatus = (bookingId, statusOrPayload) => api.post(
  `/rekha/helpers/jobs/${bookingId}/visit-status`,
  typeof statusOrPayload === 'string' ? { status: statusOrPayload } : statusOrPayload,
);
export const pushRekhaTripLocation = (bookingId, { lat, lng }) => api.post(`/rekha/helpers/jobs/${bookingId}/location`, { lat, lng });
export const startRekhaShiftOverlap = (bookingId) => api.post(`/rekha/helpers/jobs/${bookingId}/shifts/start-overlap`);

export const getPendingHelpers = (status = 'Pending') => api.get('/admin/rekha-helpers', { params: { status } });
export const getHelperApplication = (helperId) => api.get(`/admin/rekha-helpers/${helperId}`);
export const getHelperDocumentUrl = (helperId, documentType) => api.get(`/admin/rekha-helpers/${helperId}/documents/${documentType}`);
export const approveHelper = (helperId, payload = {}) => api.put(`/admin/rekha-helpers/${helperId}/approve`, payload);
export const updateHelperApprovedServices = (helperId, payload) => api.put(`/admin/rekha-helpers/${helperId}/services`, payload);
export const updateHelperHeroBadge = (helperId, payload) => api.put(`/admin/rekha-helpers/${helperId}/hero`, payload);
export const rejectHelper = (helperId, reason) => api.put(`/admin/rekha-helpers/${helperId}/reject`, { reason });
