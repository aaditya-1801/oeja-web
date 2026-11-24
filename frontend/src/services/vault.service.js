import api from "./api";

// Task 2: Vault record operations
export const getVaultRecords = async () =>
  (await api.get("/vault/records")).data;
export const uploadVaultRecord = async (file, type) => {
  const uploadResponse = await api.post("/vault/records/upload-url", {
    contentType: file.type,
  });
  const { uploadUrl, intentId } = uploadResponse.data;
  const fileResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!fileResponse.ok) throw new Error("File upload to storage failed.");
  return (await api.post("/vault/records", { intentId, type })).data;
};
export const downloadVaultRecord = async (recordId) =>
  (await api.get(`/vault/records/${recordId}/download`)).data.downloadUrl;
export const deleteVaultRecord = async (recordId) =>
  (await api.delete(`/vault/records/${recordId}`)).data;

// Task 3: AccessGrant operations
export const requestVaultAccess = async ({ patientId, scope, days }) =>
  (await api.post("/vault/access-requests", { patientId, scope, days })).data;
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
