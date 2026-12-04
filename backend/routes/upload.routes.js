import express from 'express';
import upload, { cleanupUploadedFilesOnFailure, handleMulterError } from '../middleware/upload.middleware.js';
import { protect } from '../middleware/auth.middleware.js';

const router = express.Router();

// @desc    Upload a file (Lab Report or Profile Pic)
// @route   POST /api/upload
router.post('/', protect, upload.single('file'), cleanupUploadedFilesOnFailure, (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'No file uploaded' });
  }
  
  // Return the secure URL provided by Cloudinary
  res.status(200).json({
    message: 'File uploaded successfully',
    url: req.file.path, 
  });
}, handleMulterError);

export default router;
