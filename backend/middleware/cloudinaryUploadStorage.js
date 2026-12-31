import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import multer from 'multer';
import logger from '../utils/logger.js';

const FORMATS = Object.freeze({
  'application/pdf': { extension: 'pdf', resourceType: 'raw', signatureLength: 5 },
  'image/jpeg': { extension: 'jpeg', resourceType: 'image', signatureLength: 3 },
  'image/png': { extension: 'png', resourceType: 'image', signatureLength: 8 },
});

const UNSAFE_FILENAME = /[&\u0000-\u001f\u007f]/;

export class CloudinaryUploadValidationError extends Error {
  constructor(message = 'The uploaded file is invalid.') {
    super(message);
    this.name = 'CloudinaryUploadValidationError';
    this.code = 'CLOUDINARY_UPLOAD_VALIDATION';
  }
}

export class CloudinaryUploadProviderError extends Error {
  constructor(cause) {
    super('Cloudinary file upload failed.');
    this.name = 'CloudinaryUploadProviderError';
    this.cause = cause;
  }
}

const safeDisplayFilename = (filename) => filename
  .replace(/[\\/]/g, '_')
  .replace(/[\u0000-\u001f\u007f]/g, '')
  .slice(0, 180);

const extensionOf = (filename) => filename.split('.').pop()?.toLowerCase() || '';

const detectFormat = (prefix, mimeType, filename) => {
  const format = FORMATS[mimeType];
  if (!format) throw new CloudinaryUploadValidationError('Unsupported file type.');

  const extension = extensionOf(filename);
  const extensionMatches = mimeType === 'image/jpeg'
    ? ['jpg', 'jpeg'].includes(extension)
    : extension === format.extension;
  if (!extensionMatches) throw new CloudinaryUploadValidationError('File extension does not match its content type.');

  const validSignature = mimeType === 'application/pdf'
    ? prefix.subarray(0, 5).toString('ascii') === '%PDF-'
    : mimeType === 'image/jpeg'
      ? prefix[0] === 0xff && prefix[1] === 0xd8 && prefix[2] === 0xff
      : prefix.length >= 8 && prefix.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 0, 8, 0, 8);

  if (!validSignature) throw new CloudinaryUploadValidationError('File signature does not match its declared type.');
  return format;
};

const cleanupCloudinaryObject = async (cloudinary, publicId, resourceType, deliveryType) => {
  if (typeof cloudinary?.uploader?.destroy !== 'function') return;
  return new Promise((resolve) => {
    cloudinary.uploader.destroy(
      publicId,
      { resource_type: resourceType, invalidate: true, ...(deliveryType ? { type: deliveryType } : {}) },
      (error, result) => resolve({ error, result }),
    );
  });
};

const requestFiles = (req) => [
  ...(req.file ? [req.file] : []),
  ...(Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat()),
].filter((file) => file?.filename && file?.resource_type);

export const cleanupCloudinaryUploadsOnFailure = (cloudinary) => (req, res, next) => {
  const files = requestFiles(req);
  if (files.length) {
    res.once('finish', () => {
      if (res.statusCode < 400) return;
      void Promise.all(files.map(async (file) => {
        try {
          const cleanup = await cleanupCloudinaryObject(cloudinary, file.filename, file.resource_type, file.delivery_type);
          if (cleanup?.error) throw cleanup.error;
        } catch (error) {
          logger.warn('Failed Cloudinary upload cleanup after rejected request', {
            requestId: req.id || req.headers['x-request-id'],
            errorName: error?.name || 'Error',
          });
        }
      }));
    });
  }
  next();
};

export const createCloudinaryUploadFileFilter = () => (_req, file, callback) => {
  const filename = typeof file.originalname === 'string' ? file.originalname : '';
  if (!filename || UNSAFE_FILENAME.test(filename)) {
    return callback(new CloudinaryUploadValidationError('Filename contains unsupported characters.'));
  }
  if (!FORMATS[file.mimetype]) {
    return callback(new CloudinaryUploadValidationError('Only PDF, JPEG and PNG files are allowed.'));
  }
  file.originalname = safeDisplayFilename(filename);
  callback(null, true);
};

// deliveryType 'authenticated' stores the object privately: its URL is useless without a signature,
// which is issued only when an authorized reviewer opens the document.
export const createCloudinaryUploadStorage = ({ cloudinary, folder, preserveRawExtension = false, deliveryType }) => ({
  _handleFile(_req, file, callback) {
    const filename = typeof file.originalname === 'string' ? file.originalname : '';
    if (!filename || UNSAFE_FILENAME.test(filename) || !FORMATS[file.mimetype]) {
      callback(new CloudinaryUploadValidationError());
      return;
    }

    let publicId = randomUUID();
    let prefix = Buffer.alloc(0);
    let format;
    let cloudinaryStream;
    let uploadError;
    let resolveUpload;
    let rejectUpload;
    const uploadResult = new Promise((resolve, reject) => {
      resolveUpload = resolve;
      rejectUpload = reject;
    });
    uploadResult.catch(() => {});

    const sink = new Writable({
      write(chunk, _encoding, done) {
        if (format) {
          cloudinaryStream.write(chunk, (error) => done(error || undefined));
          return;
        }
        if (!format) {
          prefix = Buffer.concat([prefix, chunk]);
          const needed = FORMATS[file.mimetype].signatureLength;
          if (prefix.length < needed) {
            done();
            return;
          }

          try {
            format = detectFormat(prefix, file.mimetype, filename);
          } catch (error) {
            done(error);
            return;
          }

          if (preserveRawExtension && format.resourceType === 'raw') publicId += `.${format.extension}`;
          const options = {
            folder,
            public_id: publicId,
            overwrite: false,
            unique_filename: false,
            use_filename: false,
            resource_type: format.resourceType,
            ...(deliveryType ? { type: deliveryType } : {}),
            allowed_formats: [format.extension, ...(format.extension === 'jpeg' ? ['jpg'] : [])],
            ...(format.resourceType === 'raw' ? { format: format.extension } : {}),
          };
          cloudinaryStream = cloudinary.uploader.upload_stream(options, (error, response) => {
            if (error) {
              uploadError = error;
              rejectUpload(error);
              return;
            }
            resolveUpload(response);
          });
          cloudinaryStream.once('error', (error) => {
            uploadError = error;
            rejectUpload(error);
          });
        }

        const data = prefix;
        prefix = Buffer.alloc(0);
        cloudinaryStream.write(data, (error) => done(error || undefined));
      },
      final(done) {
        if (!format || !cloudinaryStream) {
          done(new CloudinaryUploadValidationError('File is empty or too small.'));
          return;
        }
        cloudinaryStream.end();
        done();
      },
    });

    pipeline(file.stream, sink)
      .then(() => uploadResult)
      .then((response) => {
        if (!response?.secure_url || !Number.isFinite(response.bytes)) {
          throw new Error('Cloudinary returned an incomplete upload result.');
        }
        callback(null, {
          path: response.secure_url,
          size: response.bytes,
          filename: response.public_id || publicId,
          url: response.secure_url,
          resource_type: format.resourceType,
          format: format.extension,
          ...(deliveryType ? { delivery_type: deliveryType } : {}),
        });
      })
      .catch(async (error) => {
        cloudinaryStream?.destroy();
        if (cloudinaryStream) {
          await cleanupCloudinaryObject(cloudinary, publicId, format?.resourceType || 'image', deliveryType);
        }
        if (error instanceof CloudinaryUploadValidationError) callback(error);
        else callback(new CloudinaryUploadProviderError(uploadError || error));
      });
  },

  _removeFile(_req, file, callback) {
    const resourceType = file.resource_type || (file.mimetype === 'application/pdf' ? 'raw' : 'image');
    cloudinary.uploader.destroy(file.filename, { resource_type: resourceType, invalidate: true, ...(deliveryType ? { type: deliveryType } : {}) }, (error, result) => {
      if (error) callback(error);
      else callback(null, result);
    });
  },
});

export const CLOUDINARY_UPLOAD_LIMITS = Object.freeze({
  fileSize: 10 * 1024 * 1024,
  files: 3,
  fields: 40,
  parts: 43,
});

export const handleCloudinaryUploadError = (error, _req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'File is too large. Please upload a smaller file.' });
    }
    if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_PART_COUNT') {
      return res.status(400).json({ message: 'Too many files or form fields were submitted.' });
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FIELD_COUNT' || error.code === 'LIMIT_FIELD_KEY' || error.code === 'LIMIT_FIELD_VALUE') {
      return res.status(400).json({ message: 'Malformed or unsupported upload form.' });
    }
  }

  if (error instanceof CloudinaryUploadValidationError) {
    return res.status(400).json({ message: error.message });
  }

  if (/^(Multipart:|Unexpected end of form|Malformed part header|Invalid boundary)/i.test(error?.message || '')) {
    return res.status(400).json({ message: 'Malformed multipart upload.' });
  }

  if (error instanceof CloudinaryUploadProviderError || error?.name === 'CloudinaryError' || error?.http_code || error?.message?.includes('Cloudinary')) {
    return res.status(502).json({ message: 'File upload failed. Please try again.' });
  }
  return next(error);
};
