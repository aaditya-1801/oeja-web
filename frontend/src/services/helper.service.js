import api from './api';

export const registerHelper = (formData) => api.post('/auth/register-helper', formData);
export const getMyHelperProfile = () => api.get('/rekha/helpers/me');
export const getAvailableRekhaAssignments = () => api.get('/rekha/helpers/jobs');
export const getMyRekhaAssignments = () => api.get('/rekha/helpers/assignments');
export const acceptRekhaAssignment = (bookingId) => api.post(`/rekha/helpers/jobs/${bookingId}/accept`);
export const declineRekhaAssignment = (bookingId) => api.post(`/rekha/helpers/jobs/${bookingId}/decline`);
export const verifyRekhaMeetingCode = (bookingId, code) => api.post(`/rekha/helpers/jobs/${bookingId}/meeting-code`, { code });
export const updateRekhaVisitStatus = (bookingId, status) => api.post(`/rekha/helpers/jobs/${bookingId}/visit-status`, { status });
export const getPendingHelpers = () => api.get('/admin/rekha-helpers');
export const getHelperReview = (helperId) => api.get(`/admin/rekha-helpers/${helperId}`);
export const getHelperDocumentUrl = (helperId, documentType) =>
  api.get(`/admin/rekha-helpers/${helperId}/documents/${documentType}`);
export const approveHelper = (helperId) => api.put(`/admin/rekha-helpers/${helperId}/approve`);
export const rejectHelper = (helperId, reason) =>
  api.put(`/admin/rekha-helpers/${helperId}/reject`, { reason });
