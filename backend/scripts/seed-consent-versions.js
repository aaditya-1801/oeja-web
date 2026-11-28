import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import ConsentVersion from '../models/ConsentVersion.js';
import logger from '../utils/logger.js';

/**
 * Seeded v1 bilingual legal consent copy (Assumption A1 / [OPEN-2]).
 * Placeholder wording clearly marked for legal review; `llm_chat` is seeded
 * for v2 schema compatibility and remains inactive in v0.2 flows.
 */
export const DEFAULT_CONSENT_VERSIONS = [
  {
    type: 'scan_review',
    version: 1,
    isActive: true,
    textEn:
      '[PLACEHOLDER v1] I consent to OejaSwasthSetu processing my uploaded medical scans and reports for automated AI-assisted review and clinician support. I understand I may withdraw this consent at any time without affecting prior signed reports.',
    textHi:
      '[प्लेसहोल्डर v1] मैं अपनी अपलोड की गई मेडिकल स्कैन और रिपोर्ट को AI-सहायक समीक्षा और चिकित्सक सहायता के लिए OejaSwasthSetu द्वारा प्रोसेस किए जाने की सहमति देता/देती हूँ। मैं किसी भी समय यह सहमति वापस ले सकता/सकती हूँ।',
    guardianTextEn:
      '[PLACEHOLDER v1 — Guardian] As an authorized parent/guardian or family representative, I consent on behalf of this patient to OejaSwasthSetu processing their uploaded medical scans and reports for AI-assisted review and clinician support.',
    guardianTextHi:
      '[प्लेसहोल्डर v1 — अभिभावक] एक अधिकृत माता-पिता/अभिभावक या पारिवारिक प्रतिनिधि के रूप में, मैं इस रोगी की ओर से उनकी मेडिकल स्कैन और रिपोर्ट की AI-सहायक समीक्षा के लिए सहमति देता/देती हूँ।',
  },
  {
    type: 'vault_keep',
    version: 1,
    isActive: true,
    textEn:
      '[PLACEHOLDER v1] I consent to OejaSwasthSetu securely storing and indexing my personal health records in my Health Vault. Withdrawing this consent stops new uploads while preserving my right to view, export, or delete existing records.',
    textHi:
      '[प्लेसहोल्डर v1] मैं अपने स्वास्थ्य रिकॉर्ड को OejaSwasthSetu हेल्थ वॉल्ट में सुरक्षित रूप से संग्रहीत करने की सहमति देता/देती हूँ। सहमति वापस लेने पर नए अपलोड रुक जाएंगे, लेकिन मौजूदा रिकॉर्ड देखने, निर्यात करने या हटाने का अधिकार बना रहेगा।',
    guardianTextEn:
      '[PLACEHOLDER v1 — Guardian] As an authorized parent/guardian or family representative, I consent on behalf of this patient to securely storing their health records in the OejaSwasthSetu Health Vault.',
    guardianTextHi:
      '[प्लेसहोल्डर v1 — अभिभावक] एक अधिकृत अभिभावक या पारिवारिक प्रतिनिधि के रूप में, मैं इस रोगी की ओर से उनके स्वास्थ्य रिकॉर्ड को हेल्थ वॉल्ट में सुरक्षित रखने की सहमति देता/देती हूँ।',
  },
  {
    type: 'abha_share',
    version: 1,
    isActive: true,
    textEn:
      '[PLACEHOLDER v1] I consent to linking and sharing my health records with the Ayushman Bharat Health Account (ABHA) ecosystem as requested by me. Withdrawing this consent immediately halts future ABHA sync and sharing.',
    textHi:
      '[प्लेसहोल्डर v1] मैं अपने स्वास्थ्य रिकॉर्ड को आयुष्मान भारत हेल्थ अकाउंट (ABHA) के साथ जोड़ने और साझा करने की सहमति देता/देती हूँ। सहमति वापस लेने पर भविष्य का ABHA सिंक तुरंत रुक जाएगा।',
    guardianTextEn:
      '[PLACEHOLDER v1 — Guardian] As an authorized parent/guardian or family representative, I consent on behalf of this patient to linking and sharing their records with the ABHA ecosystem.',
    guardianTextHi:
      '[प्लेसहोल्डर v1 — अभिभावक] एक अधिकृत अभिभावक या पारिवारिक प्रतिनिधि के रूप में, मैं इस रोगी की ओर से उनके रिकॉर्ड को ABHA के साथ साझा करने की सहमति देता/देती हूँ।',
  },
  {
    type: 'research',
    version: 1,
    isActive: true,
    textEn:
      '[PLACEHOLDER v1] I consent to my de-identified health data being used for approved medical research and quality improvement. Withdrawing this consent removes my profile from future research cohort exports.',
    textHi:
      '[प्लेसहोल्डर v1] मैं अपने पहचान-रहित (de-identified) स्वास्थ्य डेटा का उपयोग स्वीकृत चिकित्सा अनुसंधान के लिए किए जाने की सहमति देता/देती हूँ। सहमति वापस लेने पर मुझे भविष्य के अनुसंधान निर्यात से हटा दिया जाएगा।',
    guardianTextEn:
      '[PLACEHOLDER v1 — Guardian] As an authorized parent/guardian or family representative, I consent on behalf of this patient to their de-identified health data being included in approved medical research.',
    guardianTextHi:
      '[प्लेसहोल्डर v1 — अभिभावक] एक अधिकृत अभिभावक या पारिवारिक प्रतिनिधि के रूप में, मैं इस रोगी की ओर से उनके पहचान-रहित डेटा को चिकित्सा अनुसंधान में शामिल करने की सहमति देता/देती हूँ।',
  },
  {
    type: 'llm_chat',
    version: 1,
    isActive: true,
    textEn:
      '[PLACEHOLDER v1 — v2 Reserved] I consent to my health questions being processed by OejaSwasthSetu AI assistant features for informational guidance only (not a medical diagnosis).',
    textHi:
      '[प्लेसहोल्डर v1 — v2 आरक्षित] मैं केवल सामान्य जानकारी (चिकित्सा निदान नहीं) के लिए OejaSwasthSetu AI सहायक द्वारा अपने स्वास्थ्य प्रश्नों को प्रोसेस किए जाने की सहमति देता/देती हूँ।',
    guardianTextEn:
      '[PLACEHOLDER v1 — Guardian / v2 Reserved] As an authorized parent/guardian or family representative, I consent on behalf of this patient to using OejaSwasthSetu AI assistant features for informational guidance only.',
    guardianTextHi:
      '[प्लेसहोल्डर v1 — अभिभावक / v2 आरक्षित] एक अधिकृत अभिभावक या पारिवारिक प्रतिनिधि के रूप में, मैं इस रोगी की ओर से केवल जानकारी हेतु AI सहायक उपयोग की सहमति देता/देती हूँ।',
  },
];

/**
 * Idempotently seeds v1 consent versions using `$setOnInsert` so running the
 * script multiple times never overwrites modified copy or creates duplicates.
 */
export const seedConsentVersions = async () => {
  let inserted = 0;
  let existing = 0;

  for (const entry of DEFAULT_CONSENT_VERSIONS) {
    const result = await ConsentVersion.updateOne(
      { type: entry.type, version: entry.version },
      { $setOnInsert: entry },
      { upsert: true }
    );

    if (result.upsertedCount > 0) {
      inserted += 1;
    } else {
      existing += 1;
    }
  }

  return { inserted, existing, total: DEFAULT_CONSENT_VERSIONS.length };
};

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  try {
    await connectDB();
    const summary = await seedConsentVersions();
    logger.info('Consent versions v1 seed completed', summary);
  } catch (error) {
    logger.error('Consent versions v1 seed failed', { error });
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
