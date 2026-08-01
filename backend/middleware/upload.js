import multer from 'multer';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import cloudinary from '../config/cloudinary.js';


const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const isPDF = file.mimetype === 'application/pdf';
    const originalName = file.originalname.replace(/\s+/g, '-');
    return {
      folder: 'oejaswasthsetu/medical-records',
      allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
      resource_type: isPDF ? 'raw' : 'image',
      format: isPDF ? 'pdf' : undefined,
      public_id: `${Date.now()}-${originalName}`,
    };
  },
});

const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

/**
 * Multer error handler middleware.
 *
 * Multer errors (e.g. LIMIT_FILE_SIZE, LIMIT_UNEXPECTED_FILE) bypass the
 * try/catch in controllers and go directly to next(err). Without this handler
 * they would be caught by the global errorHandler and returned as a 500.
 * This converts them to descriptive 400/413 responses.
 *
 * Mount this *after* the route handler that uses multer:
 *   router.post('/upload', upload.single('file'), myController, handleMulterError);
 */
export const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'File is too large. Please upload a smaller file.' });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ message: `Unexpected file field: "${err.field}". Check your upload form.` });
    }
    return res.status(400).json({ message: `File upload error: ${err.message}` });
  }
  next(err);
};

export default upload;