
import { randomUUID } from 'crypto';
import Patient from '../models/Patient.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import { consent, ConsentRequiredError } from '../services/consent.service.js';

// Allowed file types for the initial Vault upload flow
const ALLOWED_FILE_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export const createUploadUrl = async (req, res, next) => {
  try {
    // 1. Validate the authenticated user's role
    if (req.user?.role !== 'Patient') {
      return res.status(403).json({
        message: 'Only patients can upload Vault records.',
      });
    }

    // 2. Get content type from the request
    const { contentType } = req.body;

    if (!ALLOWED_FILE_TYPES[contentType]) {
      return res.status(400).json({
        message: 'Only PDF, JPEG and PNG files are allowed.',
      });
    }

    // 3. Resolve the acting patient profile (set by actingFor middleware, or fallback to self)
    const patient = req.patient || (await Patient.findOne({
      user: req.user._id,
    }));

    if (!patient) {
      return res.status(404).json({
        message: 'Patient profile not found.',
      });
    }

    // 4. Enforce active versioned vault_keep consent before issuing upload URL
    await consent.require(patient._id, 'vault_keep');

    // 4. Generate a unique storage key on the server
    const fileKey =
      `patients/${patient._id}/${randomUUID()}.${ALLOWED_FILE_TYPES[contentType]}`;

    // 5. Generate a signed URL valid for five minutes
    const expiresIn = 300;

    const uploadUrl = await storage.putUrl(
      fileKey,
      contentType,
      expiresIn
    );

    // 6. Return the URL and key to the frontend
    return res.status(200).json({
      message: 'Upload URL generated successfully.',
      uploadUrl,
      fileKey,
      expiresIn,
      requiredHeaders: {
        'Content-Type': contentType,
      },
    });

  } catch (error) {
    // Forward ConsentRequiredError to global errorHandler for 409 CONSENT_REQUIRED mapping
    if (error instanceof ConsentRequiredError) {
      return next(error);
    }

    logger.error('Vault createUploadUrl failed', {
      userId: req.user?._id,
      error,
    });

    return res.status(500).json({
      message: 'Unable to generate upload URL.',
    });
  }
};
