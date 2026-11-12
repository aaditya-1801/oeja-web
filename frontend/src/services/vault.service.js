
import api from './api';

// Fetch all Vault records
export const getVaultRecords = async () => {
  const response = await api.get('/vault/records');
  return response.data;
};

// Upload a file and save its metadata
export const uploadVaultRecord = async (file, type) => {
  // Step 1: Request a signed upload URL
  const uploadResponse = await api.post(
    '/vault/records/upload-url',
    {
      contentType: file.type,
    }
  );

  const { uploadUrl, intentId } = uploadResponse.data;

  // Step 2: Upload directly to MinIO
  // Do not attach your JWT to this request.
  const fileResponse = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
    },
    body: file,
  });

  if (!fileResponse.ok) {
    throw new Error('File upload to storage failed.');
  }

  // Step 3: Save metadata in MongoDB
  const saveResponse = await api.post('/vault/records', {
    intentId,
    type,
  });

  return saveResponse.data;
};

// Generate a temporary download URL
export const downloadVaultRecord = async (recordId) => {
  const response = await api.get(
    `/vault/records/${recordId}/download`
  );

  return response.data.downloadUrl;
};

// Delete a Vault record
export const deleteVaultRecord = async (recordId) => {
  const response = await api.delete(
    `/vault/records/${recordId}`
  );

  return response.data;
};
