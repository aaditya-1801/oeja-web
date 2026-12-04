import crypto from 'node:crypto';

export const VAULT_RECORD_TYPES = Object.freeze([
  'Report',
  'Prescription',
  'Lab',
  'Discharge',
  'Bill',
  'Photo',
]);

export const VAULT_RECORD_SOURCES = Object.freeze([
  'upload',
  'rekha',
  'scan',
  'care',
  'abdm',
  'partner',
]);

export const VAULT_ALLOWED_MIME_TYPES = Object.freeze({
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
});

export const VAULT_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes strictly
export const VAULT_UPLOAD_INTENT_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const VAULT_MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const VAULT_SHARE_EXPIRY_HOURS = Object.freeze([24, 24 * 7, 24 * 30]);
export const VAULT_GRACE_PERIOD_DAYS = 60;
export const VAULT_GRACE_REMINDER_DAYS = Object.freeze([30, 50, 58]);

export const VAULT_CONSENT_PURPOSES = Object.freeze([
  'vault_keep',
  'abha_share',
]);

export const VAULT_CONSENT_POLICIES = Object.freeze({
  vault_keep: {
    purpose: 'vault_keep',
    version: 'v2.0-2026-12',
    titleEn: 'Oeja Vault Storage & Family Record Cabinet (vault_keep)',
    titleHi: 'ओजा वॉल्ट स्टोरेज और पारिवारिक स्वास्थ्य रिकॉर्ड (vault_keep)',
    summaryEn:
      'Allows Oeja SwasthSetu to privately store your health records, run automated lab-value OCR, and retain files during your active family plan plus a 60-day grace period.',
    summaryHi:
      'ओजा स्वास्थ्यसेतु को आपके स्वास्थ्य रिकॉर्ड निजी रूप से सुरक्षित रखने, लैब रिपोर्ट OCR करने और सक्रिय प्लान तथा 60 दिन के ग्रेस पीरियड तक फाइलें सहेजने की अनुमति देता है।',
  },
  abha_share: {
    purpose: 'abha_share',
    version: 'v2.0-2026-12',
    titleEn: 'ABHA / ABDM Health Record Exchange (abha_share)',
    titleHi: 'ABHA / ABDM स्वास्थ्य रिकॉर्ड साझाकरण (abha_share)',
    summaryEn:
      'Allows Oeja SwasthSetu to register eligible records with ABDM (HIP M2) and share encrypted FHIR bundles with other hospitals when you approve a consent request. Withdrawing immediately stops outbound ABHA sharing.',
    summaryHi:
      'ओजा स्वास्थ्यसेतु को योग्य रिकॉर्ड ABDM (HIP M2) पर पंजीकृत करने और आपकी स्वीकृति पर अन्य अस्पतालों को एन्क्रिप्टेड रूप में भेजने की अनुमति देता है। सहमति वापस लेते ही साझाकरण तुरंत बंद हो जाता है।',
  },
});

export const computeVaultConsentHash = (policy) =>
  crypto
    .createHash('sha256')
    .update(`${policy.purpose}:${policy.version}:${policy.summaryEn}:${policy.summaryHi}`)
    .digest('hex');

export const VAULT_FAMILY_PLANS = Object.freeze({
  family_199: {
    code: 'family_199',
    name: 'Oeja Family Vault Basic',
    priceInr: 199,
    pricePaise: 19900,
    billingPeriodDays: 30,
    gracePeriodDays: VAULT_GRACE_PERIOD_DAYS,
    maxMembers: 2,
    storageLimitBytes: 5 * 1024 * 1024 * 1024, // 5 GB
    features: [
      'Private Vault cabinet for up to 2 family members',
      '5-minute encrypted private file links',
      'Automatic Lab Report OCR extraction',
      'Time-limited Doctor Access & OTP Share Links',
      'ABHA Sandbox link, share (M2), and fetch (M3)',
      '60-day read-only grace period after expiry',
    ],
  },
  family_499: {
    code: 'family_499',
    name: 'Oeja Family Vault Plus',
    priceInr: 499,
    pricePaise: 49900,
    billingPeriodDays: 30,
    gracePeriodDays: VAULT_GRACE_PERIOD_DAYS,
    maxMembers: 6,
    storageLimitBytes: 25 * 1024 * 1024 * 1024, // 25 GB
    features: [
      'Private Vault cabinet for up to 6 family members',
      '25 GB encrypted family storage quota',
      'Automatic Lab OCR + multi-report trend tracking',
      'Priority ABHA M2 auto-registration & M3 hospital fetch',
      'Unlimited OTP Share Links + full access audit trail',
      '60-day grace period with one-click ZIP export',
    ],
  },
});

export const ABDM_FHIR_MAP = Object.freeze({
  scan: { hiType: 'DiagnosticReport', fhirResourceType: 'DiagnosticReport', shareable: true },
  care: { hiType: 'Prescription', fhirResourceType: 'Prescription', shareable: true },
  care_consult: { hiType: 'OPConsultation', fhirResourceType: 'OPConsultation', shareable: true },
  upload: { hiType: 'HealthDocumentRecord', fhirResourceType: 'DocumentReference', shareable: true },
  partner: { hiType: 'HealthDocumentRecord', fhirResourceType: 'DocumentReference', shareable: true },
  rekha: { hiType: null, fhirResourceType: null, shareable: false },
  abdm: { hiType: null, fhirResourceType: null, shareable: false },
});

export const DEFAULT_ABHA_SHARE_TYPES = Object.freeze([
  'Report',
  'Prescription',
  'Lab',
  'Discharge',
]);
