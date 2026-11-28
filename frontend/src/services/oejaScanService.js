import api from './api';

export const oejaScanService = {
  // Step 1-4 Patient & Family APIs
  getBootstrap: () => api.get('/scan/bootstrap'),
  createCase: (data) => api.post('/scan/cases', data),
  authorizePaymentHold: (caseId, data = {}) => api.post(`/scan/cases/${caseId}/payment-hold`, data),
  uploadFiles: (caseId, formData) =>
    api.post(`/scan/cases/${caseId}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  submitCentreLink: (caseId, data) => api.post(`/scan/cases/${caseId}/centre-link`, data),
  submitConsents: (caseId, data) => api.post(`/scan/cases/${caseId}/consents`, data),
  resolveIdentityMismatch: (caseId, data) => api.post(`/scan/cases/${caseId}/identity-confirm`, data),
  markUploadComplete: (caseId) => api.post(`/scan/cases/${caseId}/upload-complete`),
  getMyCases: () => api.get('/scan/cases'),
  getCaseById: (caseId) => api.get(`/scan/cases/${caseId}`),

  // Step 10 Report, Vault & ABHA APIs
  getReport: (caseId) => api.get(`/scan/cases/${caseId}/report`),
  downloadReportPdf: (caseId) =>
    api.get(`/scan/cases/${caseId}/report/download`, { responseType: 'blob' }),
  getMyConsents: () => api.get('/scan/consents/my'),
  withdrawResearchConsent: (data = {}) => api.post('/scan/consents/research/withdraw', data),
  revokeAbhaLink: (caseId, data = {}) => api.post(`/scan/cases/${caseId}/abha/revoke`, data),
  respondAbhaDoctorApproval: (caseId, data) => api.post(`/scan/cases/${caseId}/abha/doctor-approval`, data),

  // Step 11 Patient Complaints
  createComplaint: (data) => api.post('/scan/complaints', data),
  getMyComplaints: () => api.get('/scan/complaints'),

  // Legacy patient compatibility
  acceptQuote: (caseId) => api.post(`/scan/cases/${caseId}/accept-quote`),
  verifyPayment: (caseId, data) => api.post(`/scan/cases/${caseId}/verify-payment`, data),
  saveToVault: (caseId) => api.post(`/scan/cases/${caseId}/save-to-vault`),

  // Steps 8 & 9 Partner Radiologist Blind-Read & Comparison APIs
  getWorklist: () => api.get('/radiology/worklist'),
  claimCase: (caseId) => api.post(`/radiology/cases/${caseId}/claim`),
  getRadiologyCase: (caseId) => api.get(`/radiology/cases/${caseId}`),
  getCentreReportForComparison: (caseId) => api.get(`/radiology/cases/${caseId}/centre-report`),
  getViewerToken: (caseId) => api.get(`/radiology/cases/${caseId}/viewer-token`),
  updateDraftReport: (caseId, data) => api.put(`/radiology/cases/${caseId}/draft`, data),
  requestSignOffOtp: (caseId) => api.post(`/radiology/cases/${caseId}/sign/request-otp`),
  signReport: (caseId, data) => api.post(`/radiology/cases/${caseId}/sign`, data),
  submitCentreComparison: (caseId, data) => api.post(`/radiology/cases/${caseId}/compare`, data),
  flagUrgent: (caseId, data) => api.post(`/radiology/cases/${caseId}/urgent`, data),

  // Step 7, 9, 11 Ops, Clinical Lead, QA, Complaints, Break-Glass, Audit & Research Export APIs
  getOpsOverview: () => api.get('/admin/scan/overview'),
  searchScanCases: (params = {}) => api.get('/admin/scan/cases', { params }),
  reassignCaseRadiologist: (caseId, data) => api.post(`/admin/scan/cases/${caseId}/reassign`, data),
  opsRefundCase: (caseId, data) => api.post(`/admin/scan/cases/${caseId}/refund`, data),
  getScanConfig: () => api.get('/admin/scan/config'),
  updateScanConfig: (data) => api.put('/admin/scan/config', data),
  runLifecycleWorkers: () => api.post('/admin/scan/lifecycle/run'),
  getOpsTasks: () => api.get('/admin/scan/ops-tasks'),
  resolveOpsTask: (taskId, data) => api.put(`/admin/scan/ops-tasks/${taskId}`, data),
  getClinicalLeadQueue: () => api.get('/admin/scan/clinical-lead/queue'),
  reviewMajorDifference: (caseId, data) => api.post(`/admin/scan/clinical-lead/${caseId}/review`, data),
  listRadiologists: () => api.get('/admin/scan/radiologists'),
  upsertRadiologist: (data) => api.post('/admin/scan/radiologists', data),
  listSpotChecks: () => api.get('/admin/scan/spot-checks'),
  sampleSpotChecks: (data) => api.post('/admin/scan/spot-checks/sample', data),
  reviewSpotCheck: (id, data) => api.put(`/admin/scan/spot-checks/${id}/review`, data),
  listAdminComplaints: () => api.get('/admin/scan/complaints'),
  updateAdminComplaint: (id, data) => api.put(`/admin/scan/complaints/${id}`, data),
  breakGlassLookup: (data) => api.post('/admin/scan/identity-vault/lookup', data),
  getAuditLogs: (params = {}) => api.get('/admin/scan/audit-logs', { params }),
  listResearchDatasets: () => api.get('/admin/scan/research/datasets'),
  exportResearchDataset: (data) => api.post('/admin/scan/research/export', data),

  // Isolated Legacy / Future-AI Admin APIs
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
