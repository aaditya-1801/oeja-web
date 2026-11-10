import api from './api';

export const oejaScanService = {
  // Patient APIs
  createCase: (data) => api.post('/scan/cases', data),
  uploadFiles: (caseId, formData) =>
    api.post(`/scan/cases/${caseId}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  markUploadComplete: (caseId) => api.post(`/scan/cases/${caseId}/upload-complete`),
  getMyCases: () => api.get('/scan/cases'),
  getCaseById: (caseId) => api.get(`/scan/cases/${caseId}`),
  acceptQuote: (caseId) => api.post(`/scan/cases/${caseId}/accept-quote`),
  verifyPayment: (caseId, data) => api.post(`/scan/cases/${caseId}/verify-payment`, data),
  saveToVault: (caseId) => api.post(`/scan/cases/${caseId}/save-to-vault`),
  getReport: (caseId) => api.get(`/scan/cases/${caseId}/report`),
  downloadReportPdf: (caseId) =>
    api.get(`/scan/cases/${caseId}/report/download`, { responseType: 'blob' }),

  // Reviewer / Radiologist APIs
  getWorklist: () => api.get('/radiology/worklist'),
  getRadiologyCase: (caseId) => api.get(`/radiology/cases/${caseId}`),
  getViewerToken: (caseId) => api.get(`/radiology/cases/${caseId}/viewer-token`),
  updateDraftReport: (caseId, data) => api.put(`/radiology/cases/${caseId}/draft`, data),
  signReport: (caseId, data) => api.post(`/radiology/cases/${caseId}/sign`, data),
  flagUrgent: (caseId, data) => api.post(`/radiology/cases/${caseId}/urgent`, data),

  // Admin Console APIs
  getAiServices: () => api.get('/admin/ai-services'),
  registerAiService: (manifest) => api.post('/admin/ai-services', manifest),
  updateAiService: (code, data) => api.put(`/admin/ai-services/${code}`, data),
  testAiService: (code) => api.post(`/admin/ai-services/${code}/test`),
  activateAiService: (code) => api.post(`/admin/ai-services/${code}/activate`),
  disableAiService: (code) => api.post(`/admin/ai-services/${code}/disable`),
  getRoutingRules: () => api.get('/admin/routing-rules'),
  createRoutingRule: (data) => api.post('/admin/routing-rules', data),
  updateRoutingRule: (id, data) => api.put(`/admin/routing-rules/${id}`, data),
  deleteRoutingRule: (id) => api.delete(`/admin/routing-rules/${id}`),
  getUnroutableQueue: () => api.get('/admin/scan/unroutable'),
  adminOverrideRoute: (caseId, data) => api.post(`/admin/scan/cases/${caseId}/route`, data),
  getAiRuns: () => api.get('/admin/scan/runs'),
};

export default oejaScanService;
