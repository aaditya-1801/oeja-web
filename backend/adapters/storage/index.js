import { S3StorageAdapter } from './s3StorageAdapter.js';
import { LocalVaultStorageAdapter } from './localVaultStorageAdapter.js';

const s3Adapter = new S3StorageAdapter();
const localAdapter = new LocalVaultStorageAdapter();

const resolveActiveAdapter = () => {
  const mode = (process.env.VAULT_STORAGE_MODE || '').trim().toLowerCase();
  if (mode === 'local') return localAdapter;
  if (mode === 's3' || mode === 'minio') return s3Adapter;
  if (s3Adapter.isConfigured()) return s3Adapter;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'MinIO/S3 environment variables are missing in production (set VAULT_STORAGE_MODE=local only for local testing).'
    );
  }
  return localAdapter;
};

const storage = {
  get backendName() {
    return resolveActiveAdapter().backendName;
  },
  get localAdapter() {
    return localAdapter;
  },
  get s3Adapter() {
    return s3Adapter;
  },
  checkConnection: (...args) => resolveActiveAdapter().checkConnection(...args),
  putObject: (...args) => resolveActiveAdapter().putObject(...args),
  putUrl: (...args) => resolveActiveAdapter().putUrl(...args),
  getUrl: (...args) => resolveActiveAdapter().getUrl(...args),
  getObjectBuffer: (...args) => resolveActiveAdapter().getObjectBuffer(...args),
  headObject: (...args) => resolveActiveAdapter().headObject(...args),
  deleteObject: (...args) => resolveActiveAdapter().deleteObject(...args),
};

export default storage;
