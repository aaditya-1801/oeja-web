import cloudinary from '../config/cloudinary.js';

const REVIEW_LINK_SECONDS = 10 * 60;

/** Fields persisted for an uploaded registration document. Private uploads keep only an object identifier. */
export function registrationDocumentOf(file) {
  if (file?.delivery_type === 'authenticated' && file.filename && file.resource_type) {
    return {
      publicId: file.filename,
      resourceType: file.resource_type,
      deliveryType: 'authenticated',
      format: file.format,
      uploadedAt: new Date(),
    };
  }
  const url = file?.path || file?.url;
  return url ? { url, uploadedAt: new Date() } : null;
}

/**
 * Parses a legacy public Cloudinary delivery URL into the object it points to, for migration to private delivery.
 * Returns null for anything that is not a plain `upload`-type Cloudinary URL.
 */
export function parseLegacyCloudinaryUrl(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.hostname !== 'res.cloudinary.com') return null;
  const match = parsed.pathname.match(/^\/[^/]+\/(image|raw)\/upload\/(?:v\d+\/)?(.+)$/);
  if (!match) return null;
  const [, resourceType, rest] = match;
  const decoded = decodeURIComponent(rest);
  if (resourceType === 'raw') return { resourceType, publicId: decoded, format: decoded.split('.').pop()?.toLowerCase() };
  const dot = decoded.lastIndexOf('.');
  return {
    resourceType,
    publicId: dot > 0 ? decoded.slice(0, dot) : decoded,
    format: dot > 0 ? decoded.slice(dot + 1).toLowerCase() : undefined,
  };
}

/** A short-lived signed download link for one private document, or the legacy URL for old public records. */
export function reviewUrlFor(document, { client = cloudinary, now = Date.now() } = {}) {
  if (!document) return undefined;
  if (document.deliveryType !== 'authenticated' || !document.publicId) return document.url;
  return client.utils.private_download_url(
    document.publicId,
    document.resourceType === 'raw' ? '' : document.format || '',
    {
      resource_type: document.resourceType,
      type: 'authenticated',
      expires_at: Math.floor(now / 1000) + REVIEW_LINK_SECONDS,
    },
  );
}

/**
 * Returns a plain copy of a profile for an authorized reviewer: each private document gains a short-lived `url`
 * and loses its storage identifiers. Nothing is persisted, so the link cannot be reused after it expires.
 */
export function withReviewLinks(profile, options) {
  const plain = typeof profile?.toJSON === 'function' ? profile.toJSON() : { ...profile };
  const documents = plain.registrationDocuments;
  if (!documents) return plain;
  const reviewed = { ...documents };
  for (const [key, document] of Object.entries(documents)) {
    if (!document || typeof document !== 'object' || Array.isArray(document)) continue;
    const { publicId, resourceType, deliveryType, format, ...visible } = document;
    reviewed[key] = { ...visible, url: reviewUrlFor(document, options) };
  }
  return { ...plain, registrationDocuments: reviewed };
}
