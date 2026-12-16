import multer from 'multer';

const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const maxFileSize = 10 * 1024 * 1024;

let activeHelperUploads = 0;

export const helperUploadCapacity = (req, res, next) => {
  const configuredMax = Number.parseInt(process.env.REKHA_UPLOAD_MAX_CONCURRENT || '3', 10);
  const maxConcurrent = Number.isInteger(configuredMax) && configuredMax > 0 ? configuredMax : 3;
  if (activeHelperUploads >= maxConcurrent) {
    return res.status(503).json({ message: 'Helper document uploads are temporarily busy. Please retry shortly.' });
  }

  activeHelperUploads += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeHelperUploads = Math.max(0, activeHelperUploads - 1);
    req.off('aborted', release);
    res.off('finish', release);
    res.off('close', release);
  };
  req.once('aborted', release);
  res.once('finish', release);
  res.once('close', release);
  return next();
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize, files: 2, fields: 20 },
  fileFilter: (req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      const error = new Error('Only PDF, JPEG, or PNG verification documents are accepted.');
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

export const helperVerificationUpload = upload.fields([
  { name: 'kycDocument', maxCount: 1 },
  { name: 'policeVerificationDocument', maxCount: 1 },
]);

export const handlePrivateUploadError = (error, req, res, next) => {
  if (error.status === 400) return res.status(400).json({ message: error.message });
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Each verification document must be 10 MB or smaller.' });
    }
    return res.status(400).json({ message: `Verification upload error: ${error.message}` });
  }
  return next(error);
};

export const parseHelperVerificationUpload = (req, res, next) => {
  helperVerificationUpload(req, res, (error) => {
    if (error) return handlePrivateUploadError(error, req, res, next);
    return next();
  });
};

export const HELPER_VERIFICATION_MAX_FILE_SIZE = maxFileSize;
export const isAllowedHelperDocumentMimeType = (mimeType) => allowedTypes.has(mimeType);
