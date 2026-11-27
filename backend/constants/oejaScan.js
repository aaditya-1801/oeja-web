import crypto from 'crypto';

export const OEJA_SCAN_CASE_STATUSES = Object.freeze([
  // Build Plan 11-step canonical statuses
  'started',
  'uploaded',
  'ops_download_pending',
  'consented',
  'mismatch_paused',
  'checked',
  'queued',
  'reading',
  'signed',
  'clinical_lead_review',
  'delivered',
  'rejected',
  'refunded',
  // Legacy statuses kept for backward compatibility with existing records/tests
  'created',
  'uploading',
  'detected',
  'unroutable',
  'needs_more',
  'quoted',
  'paid',
  'expired',
  'preparing',
  'prep_failed',
  'ready',
  'ai_running',
  'ai_done',
  'ai_failed',
  'in_review',
]);

export const OEJA_SCAN_ELEVEN_STEPS = Object.freeze([
  { step: 1, key: 'login', label: 'Login & Case Start' },
  { step: 2, key: 'upload', label: 'Upload Scan' },
  { step: 3, key: 'consent', label: 'DPDP Consent' },
  { step: 4, key: 'safety', label: 'Safety & Identity Check' },
  { step: 5, key: 'three_copies', label: 'Three Copies & Codes' },
  { step: 6, key: 'clean', label: 'PS3.15 Cleaning & Leak Check' },
  { step: 7, key: 'store', label: 'India Storage & RBAC' },
  { step: 8, key: 'read', label: 'Blind Radiologist Read' },
  { step: 9, key: 'compare', label: 'Centre Report Comparison' },
  { step: 10, key: 'return', label: 'Report & Vault Delivery' },
  { step: 11, key: 'audit', label: 'Audit, QA & Support' },
]);

export const OEJA_SCAN_UPLOAD_CHANNELS = Object.freeze([
  'phone_file',
  'cd_web_folder',
  'centre_link',
  'film_photo',
]);

export const OEJA_SCAN_ITEM_ROLES = Object.freeze([
  'scan_dicom',
  'centre_report',
  'patient_document',
  'film_photo',
]);

export const OEJA_SCAN_COPY_TYPES = Object.freeze([
  'clinical',
  'radiologist',
  'research',
]);

export const OEJA_SCAN_TURNAROUND_TIERS = Object.freeze({
  normal_24h: { code: 'normal_24h', label: 'Standard (24 Hours)', slaMinutes: 1440, surchargeInr: 0 },
  urgent_1h: { code: 'urgent_1h', label: 'Urgent Priority (1 Hour)', slaMinutes: 60, surchargeInr: 200 },
});

export const OEJA_SCAN_CONSENT_TYPES = Object.freeze([
  'second_opinion',
  'research',
  'abha_link',
  'paid_vault',
  // Legacy aliases kept for backward compatibility
  'scan_review',
  'abha_share',
  'research_anonymized',
]);

export const OEJA_SCAN_COMPARISON_CATEGORIES = Object.freeze([
  'agrees',
  'small_difference',
  'major_difference',
]);

export const OEJA_SCAN_COMPARISON_META = Object.freeze({
  agrees: {
    code: 'agrees',
    radpeerEquivalent: 'RADPEER 1',
    labelEn: 'Agrees with diagnostic centre report',
    labelHi: 'डायग्नोस्टिक सेंटर की रिपोर्ट से सहमत',
    patientGuidanceEn: 'Our partner radiologist agrees with the findings in your original centre report.',
    patientGuidanceHi: 'हमारे पार्टनर रेडियोलॉजिस्ट आपके मूल सेंटर की रिपोर्ट के निष्कर्षों से सहमत हैं।',
    requiresClinicalLead: false,
  },
  small_difference: {
    code: 'small_difference',
    radpeerEquivalent: 'RADPEER 2',
    labelEn: 'Small difference (unlikely to change care)',
    labelHi: 'छोटा अंतर (उपचार बदलने की संभावना नहीं)',
    patientGuidanceEn: 'A minor additional observation was noted that is unlikely to change your immediate treatment plan. Share both reports at your next routine visit.',
    patientGuidanceHi: 'एक छोटा अतिरिक्त विवरण मिला है जिससे आपके तत्काल उपचार में बदलाव की संभावना नहीं है। अपनी अगली नियमित जांच में दोनों रिपोर्ट दिखाएं।',
    requiresClinicalLead: false,
  },
  major_difference: {
    code: 'major_difference',
    radpeerEquivalent: 'RADPEER 3',
    labelEn: 'Major difference (likely to change care)',
    labelHi: 'बड़ा अंतर (उपचार में बदलाव की संभावना)',
    patientGuidanceEn: 'Our partner radiologist and Clinical Lead identified an important difference from your centre report. Please consult a doctor promptly using the button below.',
    patientGuidanceHi: 'हमारे पार्टनर रेडियोलॉजिस्ट और क्लिनिकल लीड ने आपकी सेंटर रिपोर्ट से एक महत्वपूर्ण अंतर पाया है। कृपया नीचे दिए गए बटन से तुरंत डॉक्टर से सलाह लें।',
    requiresClinicalLead: true,
  },
});

export const OEJA_SCAN_DEFAULT_INTAKE_QUESTIONS = Object.freeze([
  {
    id: 'q1_symptoms',
    labelEn: 'What symptoms or concern made you get this scan?',
    labelHi: 'किन लक्षणों या समस्या के कारण आपने यह स्कैन कराया?',
    placeholderEn: 'e.g., Persistent cough for 5 days, headache, knee pain after fall...',
    required: true,
  },
  {
    id: 'q2_history',
    labelEn: 'Any relevant past illness, surgery, or previous scan on this body part?',
    labelHi: 'क्या इस हिस्से की कोई पुरानी बीमारी, सर्जरी या पिछला स्कैन है?',
    placeholderEn: 'e.g., History of asthma, prior chest X-ray 6 months ago, or None',
    required: true,
  },
  {
    id: 'q3_question',
    labelEn: 'What specific question do you want our specialist radiologist to answer?',
    labelHi: 'आप हमारे विशेषज्ञ रेडियोलॉजिस्ट से किस विशेष प्रश्न का उत्तर चाहते हैं?',
    placeholderEn: 'e.g., Confirm if infection has cleared, verify nodule size, second opinion before surgery...',
    required: true,
  },
]);

export const OEJA_SCAN_DEFAULT_RED_FLAGS = Object.freeze([
  // English clinical red flags (Build Plan Slide 18)
  'bleed',
  'bleeding',
  'hemorrhage',
  'haemorrhage',
  'intracranial hemorrhage',
  'pneumothorax',
  'collapsed lung',
  'stroke',
  'paralysis',
  'slurred speech',
  'sudden weakness',
  'spine fracture',
  'spinal fracture',
  'neck fracture',
  'severe breathlessness',
  'unable to breathe',
  'shortness of breath',
  'chest pain',
  'crushing chest',
  'unconscious',
  'seizure',
  'fits',
  // Hindi clinical red flags (Devanagari & transliterated)
  'रक्तस्राव',
  'खून बहना',
  'ब्रेन हैमरेज',
  'स्ट्रोक',
  'लकवा',
  'रीढ़ की हड्डी टूटना',
  'सांस लेने में गंभीर कठिनाई',
  'सांस फूलना',
  'सीने में दर्द',
  'छाती में तेज दर्द',
  'बेहोशी',
  'दौरा',
  'seene mein dard',
  'saans phoolna',
  'khoon behna',
]);

export const OEJA_SCAN_PCPNDT_BLOCK_PATTERNS = Object.freeze([
  'OBSTETRIC',
  'PREGNANCY',
  'PREGNANT',
  'FETAL',
  'FOETAL',
  'FETUS',
  'FOETUS',
  'ANTENATAL',
  'ANOMALY SCAN',
  'NT SCAN',
  'TIFFA',
  'GESTATIONAL',
  'OB-GYN',
  'OBGYN',
  'GRAVIDA',
  'गर्भावस्था',
  'भ्रूण',
]);

export const OEJA_SCAN_EICAR_SIGNATURE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export const OEJA_SCAN_DEFAULT_CONSENT_POLICIES = Object.freeze([
  {
    consentType: 'second_opinion',
    version: 'v1.0-2026-10',
    required: true,
    titleEn: 'Second-Opinion Clinical Review & Indian Data Processing (Required)',
    titleHi: 'सेकंड-ओपिनियन क्लिनिकल समीक्षा और भारत में डेटा प्रसंस्करण (अनिवार्य)',
    shortEn:
      'I consent to Oeja Swasthsetu storing my scan on approved servers in India, creating a cleaned copy with a random Oeja code for a verified partner radiologist to read blind and sign a second-opinion report, comparing with my centre report after sign-off, and keeping the legal clinical record for ~3 years as required by Indian law.',
    shortHi:
      'मैं ओजा स्वास्थ्यसेतु को अपना स्कैन भारत में स्वीकृत सर्वर पर सुरक्षित रखने, रैंडम ओजा कोड के साथ एक साफ प्रति बनाकर सत्यापित पार्टनर रेडियोलॉजिस्ट द्वारा ब्लाइंड-रीड व हस्ताक्षरित सेकंड-ओपिनियन रिपोर्ट तैयार करने, हस्ताक्षर के बाद सेंटर रिपोर्ट से तुलना करने और भारतीय कानून के अनुसार लगभग 3 वर्षों तक कानूनी क्लिनिकल रिकॉर्ड रखने की सहमति देता/देती हूँ।',
    fullTextEn:
      'Under the Digital Personal Data Protection (DPDP) Act 2023 and DPDP Rules 2025: (1) Your original scan, centre report, supporting documents, intake answers, and identity stay encrypted in AWS India (Mumbai, backed up in Hyderabad) as Copy 1 (Clinical Record). (2) A de-identified Copy 2 bearing only a random Oeja code (never your name, phone, DOB, or Aadhaar) is shared with a verified MD/DNB/DMRD radiologist for a blind read and deleted 90 days after sign-off. (3) After signing, the radiologist compares with your redacted centre report for clinical safety. (4) Oeja retains the non-optional Legal Record in cold storage for ~3 years for medico-legal accountability. (5) You may raise grievances with Oeja’s Grievance Officer at any time. No processing starts without this consent.',
    fullTextHi:
      'डिजिटल व्यक्तिगत डेटा संरक्षण (DPDP) अधिनियम 2023 और नियम 2025 के तहत: (1) आपका मूल स्कैन, सेंटर रिपोर्ट, दस्तावेज़ और पहचान भारत के सर्वर (मुंबई/हैदराबाद) में एन्क्रिप्टेड कॉपी 1 (क्लिनिकल रिकॉर्ड) के रूप में रहते हैं। (2) सत्यापित MD/DNB/DMRD रेडियोलॉजिस्ट को केवल रैंडम ओजा कोड वाली साफ कॉपी 2 दी जाती है, जो हस्ताक्षर के 90 दिन बाद स्वतः हटा दी जाती है। (3) हस्ताक्षर के बाद रेडियोलॉजिस्ट नाम हटाकर सेंटर रिपोर्ट से तुलना करते हैं। (4) कानूनी सुरक्षा के लिए क्लिनिकल रिकॉर्ड लगभग 3 वर्ष कोल्ड स्टोरेज में सुरक्षित रहता है। (5) आप किसी भी समय ओजा के शिकायत अधिकारी से संपर्क कर सकते हैं।',
  },
  {
    consentType: 'research',
    version: 'v1.0-2026-10',
    required: false,
    titleEn: 'De-Identified Medical Research Dataset (Optional)',
    titleHi: 'डी-आइडेंटिफाइड मेडिकल रिसर्च डेटासेट (वैकल्पिक)',
    shortEn:
      'I optionally agree to create a fully de-identified Research Copy (random code, shifted dates, private tags removed, age >89 as 90+, faces removed on head scans) for ethics-approved studies. If your scan has already been used in research, that use cannot be undone. You can withdraw consent anytime in Settings.',
    shortHi:
      'मैं वैकल्पिक रूप से एथिक्स-अनुमोदित चिकित्सा अनुसंधान के लिए पूर्णतः डी-आइडेंटिफाइड रिसर्च कॉपी (रैंडम कोड, बदली तारीखें, निजी टैग हटाना, 89 से अधिक उम्र को 90+, हेड स्कैन से चेहरा हटाना) बनाने की सहमति देता/देती हूँ। यदि आपका स्कैन पहले ही किसी शोध में उपयोग हो चुका है, तो उस उपयोग को पूर्ववत नहीं किया जा सकता। आप सेटिंग्स में कभी भी सहमति वापस ले सकते हैं।',
    fullTextEn:
      'Optional Research Consent (DPDP Act 2023): Choosing NO does not affect your clinical report or turnaround in any way. If you choose YES, Oeja creates Copy 3 (Research Copy) using DICOM PS3.15 Annex E cleaning, a separate random research code, a secret per-patient date shift, removal of all private tags, burnt-in text redaction, age >89 clamped to 90+, and face removal on head MRI scans. Researchers never have access to your identity vault or clinical copy. If you withdraw consent later in Settings, Copy 3 is deleted and excluded from all future research exports. If your scan has already been used in research, that use cannot be undone.',
    fullTextHi:
      'वैकल्पिक शोध सहमति (DPDP अधिनियम 2023): "नहीं" चुनने से आपकी क्लिनिकल रिपोर्ट या सेवा पर कोई प्रभाव नहीं पड़ेगा। "हाँ" चुनने पर कॉपी 3 (रिसर्च कॉपी) पूरी तरह डी-आइडेंटिफाई करके केवल एथिक्स-अनुमोदित शोध हेतु उपयोग होगी। शोधकर्ताओं के पास आपकी पहचान या क्लिनिकल कॉपी की कोई पहुँच नहीं होगी। सेटिंग्स में सहमति वापस लेने पर कॉपी 3 हटा दी जाएगी और भविष्य के सभी एक्सपोर्ट से बाहर कर दी जाएगी। यदि आपका स्कैन पहले ही शोध में उपयोग हो चुका है, तो उस उपयोग को पूर्ववत नहीं किया जा सकता।',
  },
  {
    consentType: 'abha_link',
    version: 'v1.0-2026-10',
    required: false,
    titleEn: 'Link Signed Report with ABHA / ABDM (Optional)',
    titleHi: 'हस्ताक्षरित रिपोर्ट को ABHA / ABDM से लिंक करें (वैकल्पिक)',
    shortEn:
      'I optionally consent to link my signed OejaScan report as an ABDM FHIR R4 CareContext to my ABHA address. Data remains stored securely with Oeja; doctors can view it only when I approve each request. Never required for service.',
    shortHi:
      'मैं वैकल्पिक रूप से अपनी हस्ताक्षरित ओजास्कैन रिपोर्ट को ABDM FHIR R4 केयरकॉन्टेक्स्ट के रूप में अपने ABHA पते से लिंक करने की सहमति देता/देती हूँ। डेटा ओजा के पास सुरक्षित रहेगा और डॉक्टर मेरी प्रत्येक स्वीकृति के बाद ही इसे देख सकेंगे।',
    fullTextEn:
      'Optional ABHA / ABDM Consent: ABHA is voluntary and service is never refused without it. When linked, Oeja acts as an ABDM Health Information Provider (HIP) to index your signed DiagnosticReport (FHIR R4) against your ABHA address. Full DICOM files remain in Oeja’s Indian storage. Any external doctor requesting your linked report requires your explicit per-request approval, and you may revoke the ABHA link at any time.',
    fullTextHi:
      'वैकल्पिक ABHA / ABDM सहमति: ABHA स्वैच्छिक है। लिंक करने पर ओजा आपकी हस्ताक्षरित रिपोर्ट (FHIR R4) को आपके ABHA पते से जोड़ता है। किसी भी डॉक्टर को रिपोर्ट देखने के लिए आपकी अलग स्वीकृति आवश्यक होगी और आप कभी भी यह लिंक हटा सकते हैं।',
  },
  {
    consentType: 'paid_vault',
    version: 'v1.0-2026-10',
    required: false,
    titleEn: 'Oeja Patient Vault Subscription Access (Optional — Never Bundled)',
    titleHi: 'ओजा पेशेंट वॉल्ट सब्सक्रिप्शन एक्सेस (वैकल्पिक — कभी अनिवार्य नहीं)',
    shortEn:
      'I optionally want fast viewing, sharing, and family access for full original scans and documents in Paid Oeja Patient Vault (separate from the mandatory 3-year non-browsable legal archive). Includes grace period & download before deletion if cancelled.',
    shortHi:
      'मैं वैकल्पिक रूप से पेड ओजा पेशेंट वॉल्ट में अपने मूल स्कैन और दस्तावेज़ों के लिए तेज़ व्यूइंग, शेयरिंग और फैमिली एक्सेस चाहता/चाहती हूँ। रद्द करने पर हटाने से पहले ग्रेस पीरियड और डाउनलोड की सुविधा मिलती है।',
    fullTextEn:
      'Optional Paid Patient Vault Consent: Never bundled with your second-opinion case. Keeps your full original scans, centre reports, and supporting documents in fast-access Oeja Vault with family sharing permissions while your Vault subscription is active. If a subscription ends, Oeja provides a grace period and full download window before deleting the Vault working copy (the separate non-browsable 3-year legal record remains archived per law).',
    fullTextHi:
      'वैकल्पिक पेड पेशेंट वॉल्ट सहमति: यह आपके सेकंड-ओपिनियन केस से अलग है। सब्सक्रिप्शन सक्रिय रहने तक आप और आपके अनुमत परिवारजन सभी स्कैन व दस्तावेज़ तुरंत देख और साझा कर सकते हैं। समाप्त होने पर डाउनलोड हेतु ग्रेस पीरियड मिलेगा।',
  },
]);

export function computeConsentTextHash(policy) {
  const payload = `${policy.consentType}:${policy.version}:${policy.fullTextEn}:${policy.fullTextHi}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export const OEJA_SCAN_REPORT_TEMPLATES = Object.freeze({
  CR: {
    modality: 'CR',
    title: 'Chest Radiograph (X-Ray) Second-Opinion Template',
    technique: 'Frontal (PA/AP) digital chest radiograph reviewed on de-identified Copy 2 DICOM.',
    findingsTemplate:
      '- Lungs & Pleura: \n- Cardiac Silhouette & Mediastinum: \n- Hila & Pulmonary Vasculature: \n- Diaphragm & Costophrenic Angles: \n- Bones & Visualized Soft Tissues: ',
    disclaimer:
      'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital images and intake answers provided. Clinical correlation by your treating physician is mandatory. In case of severe or worsening symptoms, call 108 or visit the nearest emergency department immediately.',
  },
  DX: {
    modality: 'DX',
    title: 'Digital Radiography (DX) Second-Opinion Template',
    technique: 'Digital projection radiography reviewed on de-identified Copy 2 DICOM.',
    findingsTemplate:
      '- Primary Anatomical Region: \n- Parenchyma / Joint Space / Alignment: \n- Surrounding Soft Tissues: \n- Incidental Findings: ',
    disclaimer:
      'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital images and intake answers provided. Clinical correlation by your treating physician is mandatory. In case of emergency symptoms, call 108 immediately.',
  },
  CT: {
    modality: 'CT',
    title: 'Computed Tomography (CT) Second-Opinion Template',
    technique: 'Multi-planar CT slices reviewed on de-identified Copy 2 DICOM series.',
    findingsTemplate:
      '- Primary Organ / Region Evaluated: \n- Focal Lesions / Attenuation Changes: \n- Vascular & Lymphatic Structures: \n- Adjacent Bones & Soft Tissues: \n- Comparison / Additional Notes: ',
    disclaimer:
      'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital CT dataset and intake answers provided. Clinical correlation by your treating physician is mandatory. Call 108 in emergencies.',
  },
  MR: {
    modality: 'MR',
    title: 'Magnetic Resonance Imaging (MRI) Second-Opinion Template',
    technique: 'Multi-sequence, multi-planar MRI series reviewed on de-identified Copy 2 DICOM.',
    findingsTemplate:
      '- Sequences Reviewed: \n- Parenchyma / Signal Characteristics: \n- Structural / Mass Effect / Midline Alignment: \n- Vascular / CSF / Joint Spaces: \n- Additional Observations: ',
    disclaimer:
      'Clinical Disclaimer: This second-opinion teleradiology report is based solely on the digital MRI series and intake answers provided. Clinical correlation by your treating physician is mandatory. Call 108 in emergencies.',
  },
});

export const OEJA_SCAN_DEFAULT_CONFIG = Object.freeze({
  configKey: 'default',
  acceptedModalities: ['CR', 'DX', 'CT', 'MR'],
  allowXrayFilmPhotoWithWarning: true,
  blockPregnancyUltrasoundPcpndt: true,
  normalSlaMinutes: 1440,
  urgentSlaMinutes: 60,
  autoReassignThresholdPercent: 80,
  slaAlertThresholdPercent: 70,
  signedUrlTtlSeconds: 600, // 10 minutes per Build Plan Step 7
  retentionDays: {
    hotWorkingCopy: 30,
    radiologistCopyAfterSignOff: 90,
    legalRecordArchive: 1095, // ~3 years Glacier Deep Archive
    auditLogMinDays: 180, // CERT-In 180-day requirement
    vaultGracePeriodDays: 30,
  },
  pricingInr: {
    CR: 299,
    DX: 299,
    CT: 999,
    MR: 1199,
    DEFAULT: 299,
    urgentSurchargeInr: 200,
    paidVaultAnnualInr: 99,
  },
  redFlagKeywords: OEJA_SCAN_DEFAULT_RED_FLAGS,
  intakeQuestions: OEJA_SCAN_DEFAULT_INTAKE_QUESTIONS,
  indiaPrimaryRegion: 'ap-south-1',
  indiaBackupRegion: 'ap-south-2',
  grievanceOfficer: {
    name: 'Oeja Compliance & Grievance Officer',
    email: 'grievance@oejaswasthsetu.com',
    responseSlaHours: 48,
    certInIncidentWindowHours: 6,
  },
});
