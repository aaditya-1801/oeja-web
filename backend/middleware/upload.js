
import multer from 'multer';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import cloudinary from '../config/cloudinary.js';

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const isPDF = file.mimetype === 'application/pdf';
    const originalName = file.originalname.replace(/\s+/g, '-');
    return{
    folder: 'swasthsetu/medical-records',
    allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
    resource_type: isPDF ? 'raw' : 'image',
    format: isPDF ? 'pdf' : undefined,
    public_id: `${Date.now()}-${originalName}`,
    };
  },
});

const upload = multer({ storage });
export default upload;