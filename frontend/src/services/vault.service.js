import api from "./api";

// Core Vault Overview, Consents, Plans & Emergency Card
export const getVaultOverview = async () =>
  (await api.get("/vault/overview")).data;

export const getVaultConsents = async () =>
  (await api.get("/vault/consents")).data;

export const updateVaultConsent = async ({ purpose, granted, language = "en", reason = "" }) =>
  (await api.post("/vault/consents", { purpose, granted, language, reason })).data;

export const getVaultPlans = async () =>
  (await api.get("/vault/plans")).data;

export const createVaultPlanOrder = async (planCode) =>
  (await api.post("/vault/plans/order", { planCode })).data;

export const activateVaultPlan = async (payload) =>
  (await api.post("/vault/plans/activate", payload)).data;

export const simulateVaultGracePeriod = async (graceDaysRemaining = 45) =>
  (await api.post("/vault/plans/simulate-grace", { graceDaysRemaining })).data;

export const getVaultEmergencyCard = async (patientId) =>
  (
    await api.get("/vault/emergency-card", {
      params: patientId ? { patientId } : undefined,
    })
  ).data;

export const getVaultAuditLogs = async (limit = 50) =>
  (await api.get("/vault/audit-logs", { params: { limit } })).data;

export const getVaultLabTrends = async (patientId) =>
  (
    await api.get("/vault/lab-trends", {
      params: patientId ? { patientId } : undefined,
    })
  ).data;

export const exportVaultArchiveBlob = async (patientId) =>
  (
    await api.get("/vault/export", {
      params: patientId ? { patientId } : undefined,
      responseType: "blob",
    })
  ).data;

// Vault record operations
export const getVaultRecords = async (params = {}) =>
  (await api.get("/vault/records", { params })).data;

export const uploadVaultRecord = async (file, type, extra = {}) => {
  const uploadResponse = await api.post("/vault/records/upload-url", {
    contentType: file.type,
    fileSize: file.size,
  });
  const { uploadUrl, intentId } = uploadResponse.data;
  const fileResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!fileResponse.ok) throw new Error("File upload to storage failed.");
  return (
    await api.post("/vault/records", {
      intentId,
      type,
      title: extra.title || file.name,
      notes: extra.notes || "",
      tags: extra.tags || [],
    })
  ).data;
};

export const downloadVaultRecord = async (recordId, { patientId, inline = false } = {}) =>
  (
    await api.get(`/vault/records/${recordId}/download`, {
      params: {
        ...(patientId ? { patientId } : {}),
        ...(inline ? { inline: "true" } : {}),
      },
    })
  ).data.downloadUrl;

export const deleteVaultRecord = async (recordId) =>
  (await api.delete(`/vault/records/${recordId}`)).data;

export const triggerVaultRecordOcr = async (recordId) =>
  (await api.post(`/vault/records/${recordId}/ocr`)).data;

export const updateVaultRecordLabValues = async (recordId, payload) =>
  (await api.put(`/vault/records/${recordId}/extracted-values`, payload)).data;

// Doctor AccessGrant operations
export const requestVaultAccess = async ({ patientId, scope, days, reason = "" }) =>
  (await api.post("/vault/access-requests", { patientId, scope, days, reason })).data;

export const getVaultAccess = async () =>
  (await api.get("/vault/access-requests")).data;

export const respondVaultAccess = async (id, payload) =>
  (await api.put(`/vault/access-requests/${id}`, payload)).data;

export const revokeVaultAccess = async (id) =>
  (await api.delete(`/vault/access-grants/${id}`)).data;

export const getDoctorVaultPatients = async () =>
  (await api.get("/vault/doctor/patients")).data;

export const getDoctorPatientVaultRecords = async (patientId) =>
  (await api.get(`/vault/patients/${patientId}/records`)).data;

export const downloadDoctorPatientVaultRecord = async (
  patientId,
  recordId,
  { inline = false } = {}
) =>
  (
    await api.get(`/vault/patients/${patientId}/records/${recordId}/download`, {
      params: inline ? { inline: "true" } : undefined,
    })
  ).data;

// Family Access (canView / canBook / canTrack)
export const getPatientFamilyAccess = async () =>
  (await api.get("/patients/family-access")).data;

export const grantPatientFamilyAccess = async ({
  email,
  canView = true,
  canBook = false,
  canTrack = false,
}) =>
  (
    await api.post("/patients/family-access", {
      email,
      canView,
      canBook,
      canTrack,
    })
  ).data;

export const revokePatientFamilyAccess = async (accessId) =>
  (await api.delete(`/patients/family-access/${accessId}`)).data;

// OTP ShareLink operations
export const getVaultShareLinks = async () =>
  (await api.get("/vault/share-links")).data;

export const createVaultShareLink = async ({
  recordIds,
  expiresInHours,
  maxOpens,
  label = "",
  allowedPhone = "",
  allowDownload = true,
}) =>
  (
    await api.post("/vault/share-links", {
      recordIds,
      expiresInHours,
      maxOpens,
      label,
      allowedPhone,
      allowDownload,
    })
  ).data;

export const revokeVaultShareLink = async (id) =>
  (await api.delete(`/vault/share-links/${id}`)).data;

export const sendVaultShareOtp = async (token, phone) =>
  (await api.post(`/share/${encodeURIComponent(token)}/otp`, { phone })).data;

export const verifyVaultShareOtp = async (token, phone, otp) =>
  (await api.post(`/share/${encodeURIComponent(token)}/verify`, { phone, otp })).data;

export const getSharedVaultRecords = async (token, shareSession) =>
  (
    await api.get(`/share/${encodeURIComponent(token)}/records`, {
      headers: { Authorization: `Bearer ${shareSession}` },
    })
  ).data;

export const refreshSharedVaultRecordUrl = async (token, recordId, shareSession) =>
  (
    await api.get(
      `/share/${encodeURIComponent(token)}/records/${recordId}/download`,
      {
        headers: { Authorization: `Bearer ${shareSession}` },
      }
    )
  ).data;

// ABHA / ABDM M1, M2, M3 operations
export const getAbdmStatus = async () =>
  (await api.get("/abdm/status")).data;

export const updateAbhaAutoSharePrefs = async (autoShareTypes) =>
  (await api.put("/abdm/preferences", { autoShareTypes })).data;

export const startAbhaLinkM1 = async ({ abhaNumber, abhaAddress }) =>
  (await api.post("/abdm/m1/init", { abhaNumber, abhaAddress })).data;

export const verifyAbhaLinkM1 = async ({ requestId, otp }) =>
  (await api.post("/abdm/m1/verify", { requestId, otp })).data;

export const registerRecordWithAbdmM2 = async (recordId, hiType = "") =>
  (await api.post(`/abdm/m2/register/${recordId}`, { hiType })).data;

export const simulateAbdmM2Share = async (payload = {}) =>
  (await api.post("/abdm/m2/share", payload)).data;

export const requestAbdmM3Fetch = async (payload = {}) =>
  (await api.post("/abdm/m3/fetch", payload)).data;

export const approveAbdmM3Fetch = async (requestId, payload = {}) =>
  (await api.post(`/abdm/m3/fetch/${encodeURIComponent(requestId)}/approve`, payload)).data;
