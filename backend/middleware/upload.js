import multer from 'multer';
import cloudinary from '../config/cloudinary.js';
import {
  CLOUDINARY_UPLOAD_LIMITS,
  createCloudinaryUploadFileFilter,
  createCloudinaryUploadStorage,
  cleanupCloudinaryUploadsOnFailure,
  handleCloudinaryUploadError,
} from './cloudinaryUploadStorage.js';

const upload = multer({
  storage: createCloudinaryUploadStorage({ cloudinary, folder: 'oejaswasthsetu/medical-records', preserveRawExtension: true }),
  limits: CLOUDINARY_UPLOAD_LIMITS,
  fileFilter: createCloudinaryUploadFileFilter(),
});

export const handleMulterError = handleCloudinaryUploadError;
export const cleanupUploadedFilesOnFailure = cleanupCloudinaryUploadsOnFailure(cloudinary);
export default upload;
