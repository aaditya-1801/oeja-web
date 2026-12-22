import { useLiveRevision } from '../../services/useLiveRevision';
import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Upload,
  AlertCircle,
  CheckCircle2,
  Shield,
  Layers,
  ArrowRight,
  User,
  Users,
  ChevronRight,
  Loader2,
  Disc,
  Link2,
  Camera,
  FileText,
  PhoneCall,
  Languages,
  Lock,
  Settings,
} from 'lucide-react';
import Navbar from '../../components/common/Navbar';
import Footer from '../../components/common/Footer';
import oejaScanService from '../../services/oejaScanService';

const FORBIDDEN_EXE_REGEX = /\.(exe|bat|cmd|msi|sh|vbs|ps1|com|scr)$/i;

const FALLBACK_POLICIES = [
  {
    consentType: 'second_opinion',
    required: true,
    version: 'v1.0-2026-10',
    titleEn: 'Second-Opinion Clinical Review & India Data Storage (Required)',
    titleHi: 'सेकंड-ओपिनियन क्लिनिकल समीक्षा और भारत में डेटा सुरक्षा (अनिवार्य)',
    shortEn:
      'Store my scan in encrypted Indian servers, create a de-identified Copy 2 with a random Oeja code for blind partner radiologist review, compare with my centre report after sign-off, and keep the ~3-year legal record.',
    shortHi:
      'मेरा स्कैन भारत के सुरक्षित सर्वर पर रखें, रैंडम ओजा कोड के साथ कॉपी 2 बनाकर ब्लाइंड रेडियोलॉजिस्ट समीक्षा करें, हस्ताक्षर के बाद सेंटर रिपोर्ट से तुलना करें और ~3 साल का कानूनी रिकॉर्ड रखें।',
    fullTextEn:
      'Under DPDP Act 2023 & Rules 2025: Copy 1 (Clinical) remains in AWS India (Mumbai/Hyderabad). Copy 2 (Radiologist) carries only a random Oeja code and is deleted 90 days after sign-off. Legal record is retained ~3 years in cold archive.',
    fullTextHi:
      'DPDP अधिनियम 2023 के तहत: कॉपी 1 भारत में सुरक्षित रहती है। कॉपी 2 पर केवल रैंडम कोड होता है और हस्ताक्षर के 90 दिन बाद हटा दी जाती है। कानूनी रिकॉर्ड ~3 वर्ष कोल्ड स्टोरेज में रहता है।',
  },
  {
    consentType: 'research',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'De-Identified Medical Research Dataset (Optional)',
    titleHi: 'डी-आइडेंटिफाइड मेडिकल रिसर्च डेटासेट (वैकल्पिक)',
    shortEn:
      'Optionally create a fully de-identified Copy 3 (shifted dates, private tags removed, age >89 as 90+, face removed on head scans) for ethics-approved studies. If your scan has already been used in research, that use cannot be undone.',
    shortHi:
      'वैकल्पिक रूप से एथिक्स-अनुमोदित शोध के लिए पूर्णतः डी-आइडेंटिफाइड कॉपी 3 बनाने की अनुमति दें। यदि आपका स्कैन पहले ही शोध में उपयोग हो चुका है, तो उस उपयोग को पूर्ववत नहीं किया जा सकता।',
    fullTextEn:
      'Declining does not affect your clinical report. You may withdraw research consent anytime in Settings to delete Copy 3 and exclude it from future runs. If your scan has already been used in research, that use cannot be undone.',
    fullTextHi:
      'नहीं चुनने से आपकी रिपोर्ट पर कोई असर नहीं होगा। आप सेटिंग्स में कभी भी सहमति वापस ले सकते हैं। पहले से उपयोग किए गए शोध को वापस नहीं किया जा सकता।',
  },
  {
    consentType: 'abha_link',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'Link Signed Report with ABHA / ABDM (Optional)',
    titleHi: 'हस्ताक्षरित रिपोर्ट को ABHA / ABDM से लिंक करें (वैकल्पिक)',
    shortEn:
      'Optionally link my signed report as an ABDM FHIR R4 CareContext to my ABHA address. Data stays with Oeja; doctors need my per-request approval to view it.',
    shortHi:
      'वैकल्पिक रूप से मेरी हस्ताक्षरित रिपोर्ट को ABHA से लिंक करें। डेटा ओजा के पास रहता है और डॉक्टर केवल मेरी स्वीकृति से देख सकते हैं।',
    fullTextEn:
      'ABHA is completely voluntary. Service is never refused without ABHA. You can revoke the link anytime.',
    fullTextHi: 'ABHA पूरी तरह स्वैच्छिक है। आप कभी भी यह लिंक हटा सकते हैं।',
  },
  {
    consentType: 'paid_vault',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'Paid Oeja Patient Vault Fast Access & Family Sharing (Optional — Never Bundled)',
    titleHi: 'पेड ओजा पेशेंट वॉल्ट फास्ट एक्सेस व फैमिली शेयरिंग (वैकल्पिक)',
    shortEn:
      'Optionally enable Paid Patient Vault for fast viewing, sharing, and family access to full original scans & documents while active (includes grace period + download before deletion).',
    shortHi:
      'वैकल्पिक रूप से मूल स्कैन और दस्तावेज़ों को तुरंत देखने और परिवार के साथ साझा करने के लिए पेड वॉल्ट सक्रिय करें।',
    fullTextEn:
      'Never bundled with second-opinion reporting. Separate from the mandatory non-browsable 3-year legal record.',
    fullTextHi: 'यह सेकंड-ओपिनियन सेवा से अलग है और कभी अनिवार्य रूप से नहीं जोड़ा जाता।',
  },
];

const RED_FLAG_PREVIEW = [
  'bleed',
  'hemorrhage',
  'pneumothorax',
  'stroke',
  'spine fracture',
  'severe breathlessness',
  'chest pain',
  'सीने में दर्द',
  'सांस फूलना',
  'रक्तस्राव',
];

const ScanIntakePage = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useSelector((state) => state.auth);

  const [lang, setLang] = useState('en');
  const [config, setConfig] = useState(null);
  const [policies, setPolicies] = useState(FALLBACK_POLICIES);
  const [bookableFamily, setBookableFamily] = useState([]);
  const [expandedPolicy, setExpandedPolicy] = useState({});

  // Step 1 state: Self / Linked Family / Dependent + 3 Intake Questions + Turnaround + Optional ABHA
  const [bookingForMode, setBookingForMode] = useState('self'); // 'self' | 'linked_family' | 'dependent'
  const [selectedFamilyAccessId, setSelectedFamilyAccessId] = useState('');
  const [actingFor, setActingFor] = useState({
    isActingForOther: false,
    relationship: 'self',
    patientName: '',
    patientAge: '',
    patientGender: 'Male',
    isMinor: false,
  });
  const [intakeAnswers, setIntakeAnswers] = useState({
    q1Symptoms: '',
    q2History: '',
    q3Question: '',
  });
  const [expectedModality, setExpectedModality] = useState('CR');
  const [turnaroundTier, setTurnaroundTier] = useState('normal_24h');
  const [abhaAddress, setAbhaAddress] = useState('');
  const [abhaNumber, setAbhaNumber] = useState('');

  // Step 2 state: 4 Upload Channels + Optional Centre Report & Supporting Docs
  const [uploadChannel, setUploadChannel] = useState('phone_file'); // 'phone_file' | 'cd_web_folder' | 'centre_link' | 'film_photo'
  const [selectedScanFiles, setSelectedScanFiles] = useState([]);
  const [cdRejectedExes, setCdRejectedExes] = useState([]);
  const [cdDicomCount, setCdDicomCount] = useState(0);
  const [centreLinkUrl, setCentreLinkUrl] = useState('');
  const [centreName, setCentreName] = useState('');
  const [filmPhotoWarningAccepted, setFilmPhotoWarningAccepted] = useState(false);
  const [centreReportFile, setCentreReportFile] = useState(null);
  const [supportingDocs, setSupportingDocs] = useState([]);

  // Step 3 state: FOUR SEPARATE, NEVER PRE-TICKED DPDP CONSENTS!
  const [consents, setConsents] = useState({
    second_opinion: false,
    research: false,
    abha_link: false,
    paid_vault: false,
  });

  const [uploading, setUploading] = useState(false);
  const [uploadStepText, setUploadStepText] = useState('');
  const [error, setError] = useState('');
  const [helperNotice, setHelperNotice] = useState('');
  const [cases, setCases] = useState([]);
  const [loadingCases, setLoadingCases] = useState(true);

  const liveRevision = useLiveRevision('scan');
  useEffect(() => {
    if (isAuthenticated) {
      loadBootstrapAndCases();
    } else {
      setLoadingCases(false);
    }
  }, [isAuthenticated, liveRevision]);

  const loadBootstrapAndCases = async () => {
    try {
      setLoadingCases(true);
      const [bootRes, casesRes] = await Promise.all([
        oejaScanService.getBootstrap().catch(() => null),
        oejaScanService.getMyCases().catch(() => ({ data: { cases: [] } })),
      ]);
      if (bootRes?.data?.config) setConfig(bootRes.data.config);
      if (bootRes?.data?.policies?.length > 0) setPolicies(bootRes.data.policies);
      if (bootRes?.data?.bookableFamily) setBookableFamily(bootRes.data.bookableFamily);
      setCases(casesRes?.data?.cases || []);
    } finally {
      setLoadingCases(false);
    }
  };

  // Live Red-Flag Preview
  const combinedIntakeText = `${intakeAnswers.q1Symptoms} ${intakeAnswers.q2History} ${intakeAnswers.q3Question}`.toLowerCase();
  const matchedRedFlags = RED_FLAG_PREVIEW.filter((kw) => combinedIntakeText.includes(kw.toLowerCase()));
  const hasRedFlag = matchedRedFlags.length > 0;

  // Dynamic Price Hold Preview
  const pricing = config?.pricingInr || { CR: 299, DX: 299, CT: 999, MR: 1199, urgentSurchargeInr: 200, paidVaultAnnualInr: 99 };
  const basePrice = pricing[expectedModality] ?? 299;
  const effectiveUrgent = turnaroundTier === 'urgent_1h' || hasRedFlag;
  const urgentFee = effectiveUrgent ? pricing.urgentSurchargeInr ?? 200 : 0;
  const vaultFee = consents.paid_vault ? pricing.paidVaultAnnualInr ?? 99 : 0;
  const totalHoldInr = basePrice + urgentFee + vaultFee;

  // Pure-JS Browser CD Folder Inspector (Step 2: reads CD folder in browser, NEVER runs .exe!)
  const handleCdFolderSelected = async (e) => {
    const allFiles = Array.from(e.target.files || []);
    setError('');
    const blocked = [];
    const safeFiles = [];
    let dicomDetected = 0;

    for (const file of allFiles) {
      if (FORBIDDEN_EXE_REGEX.test(file.name)) {
        blocked.push(file.name);
        continue;
      }
      // Sniff first 132 bytes in browser to detect DICOM "DICM" magic bytes
      try {
        const slice = await file.slice(0, 136).arrayBuffer();
        const bytes = new Uint8Array(slice);
        const isDicm =
          bytes.length >= 132 &&
          bytes[128] === 0x44 &&
          bytes[129] === 0x49 &&
          bytes[130] === 0x43 &&
          bytes[131] === 0x4d;
        if (isDicm || file.name.toLowerCase().endsWith('.dcm')) {
          dicomDetected += 1;
          safeFiles.push(file);
        }
      } catch {
        if (file.name.toLowerCase().endsWith('.dcm')) {
          safeFiles.push(file);
        }
      }
    }

    setCdRejectedExes(blocked);
    setCdDicomCount(dicomDetected);
    setSelectedScanFiles(safeFiles);
  };

  const handleLoadDemoSample = async (sampleType) => {
    setError('');
    setHelperNotice('');
    try {
      let filename = 'sample_chest_xray.dcm';
      let label = 'Chest X-Ray DICOM (CR)';
      let mod = 'CR';
      if (sampleType === 'mri-complete') {
        filename = 'sample_brain_mri_complete.dcm';
        label = 'Brain MRI DICOM (MR)';
        mod = 'MR';
      }
      const response = await fetch(`/demo-samples/${filename}`);
      if (!response.ok) throw new Error(`Demo file ${filename} not found`);
      const blob = await response.blob();
      const demoFile = new File([blob], filename, { type: 'application/dicom' });

      setUploadChannel('phone_file');
      setExpectedModality(mod);
      setSelectedScanFiles([demoFile]);
      setHelperNotice(`Loaded ${label}. Complete the 3 intake questions and explicitly tick your DPDP consent boxes below.`);
    } catch (err) {
      setError(`Demo sample load error: ${err.message}`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isAuthenticated) {
      setError('Please sign in to start an OejaScan second-opinion case.');
      return;
    }

    if (!intakeAnswers.q1Symptoms.trim() || !intakeAnswers.q3Question.trim()) {
      setError('Please answer the clinical intake questions (symptoms and your question for the radiologist).');
      return;
    }

    if (uploadChannel === 'centre_link') {
      if (!centreLinkUrl.trim()) {
        setError('Please paste the diagnostic centre link.');
        return;
      }
    } else if (selectedScanFiles.length === 0) {
      setError('Please select at least one DICOM scan file, CD folder, or X-Ray film photo.');
      return;
    }

    if (uploadChannel === 'film_photo' && !filmPhotoWarningAccepted) {
      setError('Please acknowledge the X-Ray film photo quality warning before uploading.');
      return;
    }

    // Step 3 Hard Block: Second-Opinion Consent is mandatory and NEVER pre-ticked
    if (!consents.second_opinion) {
      setError('Required Consent Missing: You must explicitly tick Second-Opinion Clinical Review consent before any processing can begin.');
      return;
    }

    try {
      setUploading(true);
      setUploadStepText('Step 1: Creating case & authorizing Razorpay payment hold...');

      const caseRes = await oejaScanService.createCase({
        reason: intakeAnswers.q1Symptoms,
        intakeAnswers,
        actingFor:
          bookingForMode === 'dependent'
            ? { ...actingFor, isActingForOther: true }
            : { isActingForOther: bookingForMode === 'linked_family', relationship: bookingForMode === 'linked_family' ? 'family' : 'self' },
        familyAccessId: bookingForMode === 'linked_family' ? selectedFamilyAccessId : undefined,
        turnaroundTier: effectiveUrgent ? 'urgent_1h' : 'normal_24h',
        uploadChannel,
        expectedModality,
        abhaAddress: abhaAddress.trim() || undefined,
        abhaNumber: abhaNumber.trim() || undefined,
        filmPhotoWarningAccepted,
        language: lang,
      });

      const createdCase = caseRes.data.case;

      // Authorize Razorpay Hold (captured only on Step 10 delivery; auto-refunded on reject/cancel)
      await oejaScanService.authorizePaymentHold(createdCase._id, {
        razorpayPaymentId: `pay_hold_${Date.now()}`,
      });

      // Step 2: Upload scan files or submit centre link to encrypted Clinical bucket
      setUploadStepText('Step 2: Uploading to encrypted India Clinical bucket (ap-south-1)...');
      if (uploadChannel === 'centre_link') {
        await oejaScanService.submitCentreLink(createdCase._id, {
          url: centreLinkUrl.trim(),
          centreName: centreName.trim(),
        });
      } else {
        const scanForm = new FormData();
        scanForm.append('itemRole', uploadChannel === 'film_photo' ? 'film_photo' : 'scan_dicom');
        scanForm.append('uploadChannel', uploadChannel);
        if (filmPhotoWarningAccepted) scanForm.append('filmPhotoWarningAccepted', 'true');
        selectedScanFiles.forEach((f) => scanForm.append('files', f));
        await oejaScanService.uploadFiles(createdCase._id, scanForm);
      }

      // Optional Diagnostic Centre Report (locked from radiologist until signed!)
      if (centreReportFile) {
        const crForm = new FormData();
        crForm.append('itemRole', 'centre_report');
        crForm.append('files', centreReportFile);
        await oejaScanService.uploadFiles(createdCase._id, crForm);
      }

      // Optional Supporting Patient Documents (prescription, referral, old reports)
      if (supportingDocs.length > 0) {
        const docForm = new FormData();
        docForm.append('itemRole', 'patient_document');
        supportingDocs.forEach((f) => docForm.append('files', f));
        await oejaScanService.uploadFiles(createdCase._id, docForm);
      }

      // Step 3 -> 4 -> 5 -> 6: Submit explicit DPDP Consents (unlocks Safety, Identity Match, 3 Copies & Cleaning!)
      setUploadStepText('Steps 3–6: Recording DPDP consents, safety checks & creating isolated copies...');
      await oejaScanService.submitConsents(createdCase._id, {
        consents,
        language: lang,
        isMinorOrManaged: Boolean(actingFor.isMinor),
      });

      navigate(`/scan/${createdCase._id}`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Submission failed');
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#eaf3fb] text-slate-900 font-sans">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-16">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0047ab]/10 border border-[#0047ab]/20 text-[#0047ab] text-xs font-bold uppercase tracking-wider mb-2">
              <Shield size={14} /> OejaScan · Blind-First Second Opinion · India Only (ap-south-1)
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#07112e] tracking-tight">
              {lang === 'hi' ? 'अपना स्कैन अपलोड करें — सत्यापित रेडियोलॉजिस्ट सेकंड ओपिनियन' : 'Start a Clinical Second-Opinion Scan Case'}
            </h1>
            <p className="text-slate-600 text-sm mt-1 max-w-3xl">
              {lang === 'hi'
                ? '11-चरणीय सुरक्षित प्रक्रिया: सहमति पहले, भारत में डेटा स्टोरेज, 3 अलग प्रतियां, ब्लाइंड-रीड हस्ताक्षरित रिपोर्ट और सेंटर रिपोर्ट से तुलना।'
                : '11-step controlled pipeline: Consent first, India-only encrypted storage, 3 isolated copies, blind-read OTP-signed report by verified MD/DNB/DMRD radiologists, and post-sign comparison with your centre report.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="px-3.5 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-[#0047ab] flex items-center gap-1.5 shadow-sm"
            >
              <Languages size={15} /> {lang === 'en' ? 'हिंदी में देखें' : 'Switch to English'}
            </button>
            <Link
              to="/scan/consents"
              className="px-3.5 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-slate-700 hover:text-[#0047ab] flex items-center gap-1.5 shadow-sm"
            >
              <Settings size={15} /> Consent & Research Settings
            </Link>
          </div>
        </div>

        {/* Accepted Scans & PCPNDT Policy Notice + Demo Quick-Load */}
        <div className="bg-white/90 border border-[#c2d6ec] rounded-2xl p-4 mb-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <strong className="text-[#07112e]">Phase 2 Accepted Scans:</strong> Chest X-Ray (CR/DX), CT Scan, and MRI.{' '}
            <span className="text-rose-700 font-semibold">Pregnancy / obstetric ultrasound is blocked (PCPNDT compliance).</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleLoadDemoSample('cxr')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#e8f2ff] text-[#0047ab] border border-[#0047ab]/20 hover:bg-[#0047ab] hover:text-white transition-all"
            >
              Load Sample Chest X-Ray (.dcm)
            </button>
            <button
              type="button"
              onClick={() => handleLoadDemoSample('mri-complete')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#ddf7f4] text-[#0d9488] border border-[#0d9488]/20 hover:bg-[#0d9488] hover:text-white transition-all"
            >
              Load Sample Brain MRI (.dcm)
            </button>
          </div>
        </div>

        {helperNotice && (
          <div className="mb-6 p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800 flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{helperNotice}</span>
          </div>
        )}

        {/* Red-Flag Emergency Banner (Step 4 Immediate Call 108 Notice) */}
        {hasRedFlag && (
          <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex items-start justify-between gap-4 shadow-md">
            <div className="flex items-start gap-3">
              <PhoneCall size={24} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-rose-900 text-sm uppercase">
                  RED-FLAG SYMPTOM DETECTED — CALL 108 IMMEDIATELY IN EMERGENCY
                </h4>
                <p className="text-xs text-rose-800 mt-1">
                  Matched keywords: <strong>{matchedRedFlags.join(', ')}</strong>. Do not wait for a second-opinion report if symptoms are severe or sudden. Your case will automatically enter the <strong>1-hour urgent queue</strong> and alert linked family members.
                </p>
              </div>
            </div>
            <a
              href="tel:108"
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase shrink-0"
            >
              Call 108 Now
            </a>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 8 Columns: Steps 1, 2, 3 Intake Form */}
          <div className="lg:col-span-8 bg-white border border-[#c2d6ec] rounded-2xl p-6 sm:p-8 shadow-md">
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* STEP 1: WHO IS THIS SCAN FOR + 3 INTAKE QUESTIONS + TURNAROUND + OPTIONAL ABHA */}
              <section className="space-y-4">
                <h2 className="text-sm font-bold text-[#0047ab] uppercase tracking-wider border-b border-slate-100 pb-2">
                  Step 1 · Patient Selection, 3 Intake Questions & Turnaround
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBookingForMode('self')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      bookingForMode === 'self'
                        ? 'bg-[#0047ab] text-white border-[#0047ab]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <User size={15} /> For Myself
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingForMode('linked_family')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      bookingForMode === 'linked_family'
                        ? 'bg-[#0047ab] text-white border-[#0047ab]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Users size={15} /> Linked Family ({bookableFamily.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingForMode('dependent')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                      bookingForMode === 'dependent'
                        ? 'bg-[#0047ab] text-white border-[#0047ab]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <Users size={15} /> Dependent / Minor
                  </button>
                </div>

                {bookingForMode === 'linked_family' && (
                  <div className="p-4 bg-[#eaf3fb] border border-[#c2d6ec] rounded-xl text-xs">
                    {bookableFamily.length === 0 ? (
                      <p className="text-slate-600">
                        No linked family members have granted you <strong>&quot;can book for me&quot;</strong> permission yet. Use &quot;Dependent / Minor&quot; or ask your family member to grant access in Profile.
                      </p>
                    ) : (
                      <div>
                        <label className="font-bold block mb-1">Select Linked Family Member (with &apos;can book&apos; permission)</label>
                        <select
                          value={selectedFamilyAccessId}
                          onChange={(e) => setSelectedFamilyAccessId(e.target.value)}
                          required
                          className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                        >
                          <option value="">-- Choose family member --</option>
                          {bookableFamily.map((fm) => (
                            <option key={fm.accessId} value={fm.accessId}>
                              {fm.fullName} ({fm.gender || 'Member'})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {bookingForMode === 'dependent' && (
                  <div className="p-4 bg-[#eaf3fb] border border-[#c2d6ec] rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="font-semibold block mb-1">Patient Full Name</label>
                      <input
                        type="text"
                        required
                        value={actingFor.patientName}
                        onChange={(e) => setActingFor({ ...actingFor, patientName: e.target.value })}
                        placeholder="Matches name printed on scan"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Age (Years)</label>
                      <input
                        type="number"
                        required
                        value={actingFor.patientAge}
                        onChange={(e) =>
                          setActingFor({
                            ...actingFor,
                            patientAge: e.target.value,
                            isMinor: Number(e.target.value) < 18,
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">Sex</label>
                      <select
                        value={actingFor.patientGender}
                        onChange={(e) => setActingFor({ ...actingFor, patientGender: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* 3 Structured Intake Questions */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-1">
                      1. {lang === 'hi' ? 'किन लक्षणों या समस्या के कारण आपने यह स्कैन कराया? *' : 'What symptoms or concern made you get this scan? *'}
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={intakeAnswers.q1Symptoms}
                      onChange={(e) => setIntakeAnswers({ ...intakeAnswers, q1Symptoms: e.target.value })}
                      placeholder="e.g., Persistent dry cough for 5 days, knee pain after fall..."
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-1">
                      2. {lang === 'hi' ? 'क्या कोई पुरानी बीमारी, सर्जरी या पिछला स्कैन है?' : 'Any relevant past illness, surgery, or previous scan on this body part?'}
                    </label>
                    <input
                      type="text"
                      value={intakeAnswers.q2History}
                      onChange={(e) => setIntakeAnswers({ ...intakeAnswers, q2History: e.target.value })}
                      placeholder="e.g., Asthma, prior scan 6 months ago, or None"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-1">
                      3. {lang === 'hi' ? 'आप हमारे विशेषज्ञ रेडियोलॉजिस्ट से किस प्रश्न का उत्तर चाहते हैं? *' : 'What specific question do you want our partner radiologist to answer? *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={intakeAnswers.q3Question}
                      onChange={(e) => setIntakeAnswers({ ...intakeAnswers, q3Question: e.target.value })}
                      placeholder="e.g., Confirm if pneumonia cleared, verify MRI disc bulge before surgery..."
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Modality Pricing Tier + Turnaround (24h / 1h) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-1">Scan Modality (Verified by Server)</label>
                    <select
                      value={expectedModality}
                      onChange={(e) => setExpectedModality(e.target.value)}
                      className="w-full text-xs px-3 py-2.5 rounded-xl border border-slate-200 bg-white font-semibold"
                    >
                      <option value="CR">Chest / Digital X-Ray (₹{pricing.CR ?? 299})</option>
                      <option value="CT">CT Scan (₹{pricing.CT ?? 999})</option>
                      <option value="MR">MRI Scan (₹{pricing.MR ?? 1199})</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-1">Turnaround Time</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTurnaroundTier('normal_24h')}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold ${
                          !effectiveUrgent ? 'bg-[#0047ab] text-white border-[#0047ab]' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        24h Standard
                      </button>
                      <button
                        type="button"
                        onClick={() => setTurnaroundTier('urgent_1h')}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold ${
                          effectiveUrgent ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-700 border-rose-200'
                        }`}
                      >
                        1h Urgent (+₹{pricing.urgentSurchargeInr ?? 200})
                      </button>
                    </div>
                  </div>
                </div>

                {/* Optional ABHA M1 Link */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Link Your ABHA Address (Optional — ABDM M1)</label>
                    <input
                      type="text"
                      value={abhaAddress}
                      onChange={(e) => setAbhaAddress(e.target.value)}
                      placeholder="e.g. yourname@abdm (never required)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">14-Digit ABHA Number (Optional)</label>
                    <input
                      type="text"
                      value={abhaNumber}
                      onChange={(e) => setAbhaNumber(e.target.value)}
                      placeholder="e.g. 12-3456-7890-1234"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                </div>
              </section>

              {/* STEP 2: 4 UPLOAD CHANNELS + CENTRE REPORT + SUPPORTING DOCS */}
              <section className="space-y-4">
                <h2 className="text-sm font-bold text-[#0047ab] uppercase tracking-wider border-b border-slate-100 pb-2">
                  Step 2 · Upload Scan (Encrypted India Clinical Bucket)
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'phone_file', label: 'File / .dcm / .zip', icon: Upload },
                    { id: 'cd_web_folder', label: 'CD Folder (Web)', icon: Disc },
                    { id: 'centre_link', label: 'Centre Link', icon: Link2 },
                    { id: 'film_photo', label: 'X-Ray Film Photo', icon: Camera },
                  ].map((ch) => {
                    const Icon = ch.icon;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setUploadChannel(ch.id);
                          setSelectedScanFiles([]);
                          setCdRejectedExes([]);
                        }}
                        className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all ${
                          uploadChannel === ch.id
                            ? 'bg-[#0047ab] text-white border-[#0047ab] shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Icon size={16} />
                        <span>{ch.label}</span>
                      </button>
                    );
                  })}
                </div>

                {uploadChannel === 'phone_file' && (
                  <div className="p-5 bg-[#f8fafd] border-2 border-dashed border-[#c2d6ec] rounded-2xl text-center">
                    <input
                      id="phone-scan-input"
                      type="file"
                      multiple
                      accept=".dcm,.dicom,.zip"
                      onChange={(e) => setSelectedScanFiles(Array.from(e.target.files || []))}
                      className="hidden"
                    />
                    <Upload size={28} className="text-[#0047ab] mx-auto mb-2" />
                    <p className="text-xs text-slate-600 mb-3">
                      Select `.dcm` DICOM files or `.zip` archive from your phone or computer (supports large MRIs).
                    </p>
                    <button
                      type="button"
                      onClick={() => document.getElementById('phone-scan-input').click()}
                      className="px-4 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-[#0047ab]"
                    >
                      <Layers size={14} className="inline mr-1" /> Choose DICOM / ZIP Files
                    </button>
                  </div>
                )}

                {uploadChannel === 'cd_web_folder' && (
                  <div className="p-5 bg-[#f8fafd] border-2 border-dashed border-[#0d9488]/50 rounded-2xl text-center space-y-2">
                    <input
                      id="cd-folder-input"
                      type="file"
                      multiple
                      webkitdirectory=""
                      directory=""
                      onChange={handleCdFolderSelected}
                      className="hidden"
                    />
                    <Disc size={28} className="text-[#0d9488] mx-auto" />
                    <p className="text-xs text-slate-700 font-semibold">
                      Browser CD Reader — Reads DICOM folders directly in your browser. <strong>Never runs the CD&apos;s .exe viewer.</strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => document.getElementById('cd-folder-input').click()}
                      className="px-4 py-2 rounded-xl bg-[#0d9488] text-white text-xs font-bold"
                    >
                      Select Scan CD Folder (Windows / Mac)
                    </button>
                    {cdRejectedExes.length > 0 && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800 text-left">
                        <strong>Safety Filter:</strong> Automatically ignored {cdRejectedExes.length} executable file(s): {cdRejectedExes.join(', ')}. Found {cdDicomCount} valid DICOM file(s).
                      </div>
                    )}
                  </div>
                )}

                {uploadChannel === 'centre_link' && (
                  <div className="p-4 bg-[#f8fafd] border border-[#c2d6ec] rounded-xl space-y-3 text-xs">
                    <p className="text-slate-600">
                      Paste the download or viewer link from your diagnostic centre. If it is a viewer-only portal, our Ops team will retrieve the DICOM securely into your Clinical bucket.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="url"
                        value={centreLinkUrl}
                        onChange={(e) => setCentreLinkUrl(e.target.value)}
                        placeholder="https://diagnostics.example.in/study/..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        value={centreName}
                        onChange={(e) => setCentreName(e.target.value)}
                        placeholder="Imaging Centre Name (e.g. Mahajan / Dr. Lal South Delhi)"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                  </div>
                )}

                {uploadChannel === 'film_photo' && (
                  <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl space-y-3 text-xs">
                    <p className="text-amber-900 font-semibold">
                      Warning: Film photos are accepted for <strong>X-Rays only</strong> (never CT/MRI). Photographing a film against a bright white light reduces diagnostic detail compared to original DICOM files.
                    </p>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filmPhotoWarningAccepted}
                        onChange={(e) => setFilmPhotoWarningAccepted(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>I understand this is an X-Ray film photo and accept the image-quality limitation warning.</span>
                    </label>
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      onChange={(e) => setSelectedScanFiles(Array.from(e.target.files || []))}
                      className="w-full bg-white p-2 rounded-lg border border-amber-200"
                    />
                  </div>
                )}

                {selectedScanFiles.length > 0 && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                    <strong>{selectedScanFiles.length} scan file(s) staged:</strong>{' '}
                    {selectedScanFiles.slice(0, 4).map((f) => f.name).join(', ')}
                    {selectedScanFiles.length > 4 ? ` (+${selectedScanFiles.length - 4} more)` : ''}
                  </div>
                )}

                {/* Optional Diagnostic Centre Report & Patient Supporting Documents */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                    <label className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
                      <Lock size={13} className="text-[#0047ab]" /> Centre&apos;s Report (PDF/Photo · Optional)
                    </label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Strictly hidden during blind read! Unlocked (name redacted) only after our radiologist signs.
                    </p>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png"
                      onChange={(e) => setCentreReportFile(e.target.files?.[0] || null)}
                      className="w-full text-[11px]"
                    />
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                    <label className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
                      <FileText size={13} className="text-[#0d9488]" /> Prescription / Old Reports (Optional)
                    </label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Stored safely in your encrypted Clinical Copy (Copy 1).
                    </p>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,image/jpeg,image/png"
                      onChange={(e) => setSupportingDocs(Array.from(e.target.files || []))}
                      className="w-full text-[11px]"
                    />
                  </div>
                </div>
              </section>

              {/* STEP 3: EXPLICIT, NEVER PRE-TICKED DPDP CONSENTS */}
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-[#0047ab] uppercase tracking-wider border-b border-slate-100 pb-2">
                  Step 3 · DPDP Consent Choices (None Pre-Ticked)
                </h2>

                {policies.map((p) => {
                  const key = p.consentType;
                  const isChecked = Boolean(consents[key]);
                  const isExpanded = Boolean(expandedPolicy[key]);
                  return (
                    <div
                      key={key}
                      className={`p-4 rounded-xl border text-xs transition-all ${
                        p.required
                          ? isChecked
                            ? 'bg-emerald-50/50 border-emerald-300'
                            : 'bg-blue-50/40 border-[#0047ab]/30'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid={`consent-${key}`}
                          checked={isChecked}
                          onChange={(e) => setConsents({ ...consents, [key]: e.target.checked })}
                          className="mt-0.5 w-4 h-4 text-[#0047ab] rounded border-slate-300"
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-[#07112e]">
                              {lang === 'hi' ? p.titleHi : p.titleEn}
                            </strong>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">{p.version}</span>
                          </div>
                          <p className="text-slate-600 mt-1 leading-relaxed">
                            {lang === 'hi' ? p.shortHi : p.shortEn}
                          </p>
                          <button
                            type="button"
                            onClick={() => setExpandedPolicy({ ...expandedPolicy, [key]: !isExpanded })}
                            className="text-[#0047ab] font-bold underline mt-1 text-[11px]"
                          >
                            {isExpanded ? 'Hide full text' : 'Read more (DPDP full text)'}
                          </button>
                          {isExpanded && (
                            <div className="mt-2 p-2.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-600 leading-relaxed">
                              {lang === 'hi' ? p.fullTextHi : p.fullTextEn}
                            </div>
                          )}
                        </div>
                      </label>
                    </div>
                  );
                })}
              </section>

              {error && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Payment Hold Summary & Submit */}
              <div className="p-4 bg-[#eaf3fb] border border-[#c2d6ec] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">
                    Razorpay Payment Hold (Auto-Refunded if Rejected)
                  </span>
                  <div className="text-2xl font-serif font-bold text-[#0047ab]">
                    ₹{totalHoldInr}{' '}
                    <span className="text-xs font-sans font-normal text-slate-600">
                      (Base ₹{basePrice}
                      {urgentFee ? ` + 1h Urgent ₹${urgentFee}` : ''}
                      {vaultFee ? ` + Paid Vault ₹${vaultFee}` : ''})
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={uploading}
                  className="px-6 py-3.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-xs uppercase tracking-wider shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> {uploadStepText || 'Processing...'}
                    </>
                  ) : (
                    <>
                      Authorize Hold & Submit Scan <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Right 4 Columns: Six Ground Rules & Recent Cases */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <h3 className="text-base font-serif font-bold text-[#07112e] mb-3 flex items-center gap-2">
                <Shield size={18} className="text-[#0d9488]" /> OejaScan Six Ground Rules
              </h3>
              <ul className="space-y-2.5 text-xs text-slate-600">
                <li><strong>1. Consent First:</strong> Zero processing before explicit consent; optional research never pre-ticked.</li>
                <li><strong>2. India Only:</strong> All scans, backups & logs stay in AWS Mumbai / Hyderabad.</li>
                <li><strong>3. Least Access:</strong> 3 isolated copies (Clinical, Radiologist, optional Research).</li>
                <li><strong>4. Blind First:</strong> Partner radiologist signs via OTP before seeing your centre report.</li>
                <li><strong>5. Trace Everything:</strong> Append-only audit log with WORM lock on every view.</li>
                <li><strong>6. Human Check:</strong> Named radiologists & Clinical Lead own every clinical decision.</li>
              </ul>
            </div>

            <div className="bg-white border border-[#c2d6ec] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-serif font-bold text-[#07112e]">My Scan Cases</h3>
                <span className="text-xs bg-slate-100 px-2 py-0.5 rounded-full font-bold text-slate-600">{cases.length}</span>
              </div>

              {loadingCases ? (
                <div className="py-6 text-center text-slate-400">
                  <Loader2 size={20} className="animate-spin mx-auto" />
                </div>
              ) : cases.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">No cases started yet.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {cases.map((c) => (
                    <Link
                      key={c._id}
                      to={`/scan/${c._id}`}
                      className="block p-3 rounded-xl border border-slate-100 hover:border-[#0047ab]/30 hover:bg-[#eaf3fb]/40 text-xs"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-[#07112e] font-mono">
                          {c.caseNo} {c.oejaCode ? `· ${c.oejaCode}` : ''}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                            c.status === 'delivered'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'mismatch_paused' || c.status === 'clinical_lead_review'
                              ? 'bg-amber-100 text-amber-800'
                              : c.status === 'rejected' || c.status === 'refunded'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {c.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{c.urgent ? '1h Urgent' : '24h Standard'} · {new Date(c.createdAt).toLocaleDateString()}</span>
                        <span className="text-[#0047ab] font-semibold flex items-center gap-0.5">
                          Open <ChevronRight size={12} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default ScanIntakePage;
