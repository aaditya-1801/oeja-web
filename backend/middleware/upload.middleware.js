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
  storage: createCloudinaryUploadStorage({ cloudinary, folder: 'OejaSwasthSetu_Reports' }),
  limits: CLOUDINARY_UPLOAD_LIMITS,
  fileFilter: createCloudinaryUploadFileFilter(),
});

// Identity and licence documents for staff registration are stored privately (authenticated delivery).
export const registrationUpload = multer({
  storage: createCloudinaryUploadStorage({
    cloudinary, folder: 'OejaSwasthSetu_Verification', preserveRawExtension: true, deliveryType: 'authenticated',
  }),
  limits: CLOUDINARY_UPLOAD_LIMITS,
  fileFilter: createCloudinaryUploadFileFilter(),
});

export const handleMulterError = handleCloudinaryUploadError;
export const cleanupUploadedFilesOnFailure = cleanupCloudinaryUploadsOnFailure(cloudinary);
export default upload;
