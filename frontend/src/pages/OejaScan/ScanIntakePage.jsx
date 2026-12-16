import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Upload,
  AlertCircle,
  CheckCircle2,
  Shield,
  ArrowRight,
  ArrowLeft,
  User,
  Users,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  Disc,
  Link2,
  Camera,
  FileText,
  PhoneCall,
  Languages,
  Lock,
  Settings,
  Clock,
  Zap,
  ShieldCheck,
  RefreshCcw,
  X,
  FlaskConical,
} from 'lucide-react';
import Footer from '../../components/common/Footer';
import Sidebar from '../../components/common/Sidebar';
import oejaScanService from '../../services/oejaScanService';

const FORBIDDEN_EXE_REGEX = /\.(exe|bat|cmd|msi|sh|vbs|ps1|com|scr)$/i;
const IS_DEV_MODE = import.meta.env.MODE !== 'production';

const FALLBACK_POLICIES = [
  {
    consentType: 'second_opinion',
    required: true,
    version: 'v1.0-2026-10',
    titleEn: 'Clinical Review & Private India Storage',
    titleHi: 'विशेषज्ञ समीक्षा और भारत में सुरक्षित डेटा स्टोरेज',
    shortEn:
      'Allow Oeja to securely review my scan in India, hide my name from the specialist during review, and retain the legal report record.',
    shortHi:
      'ओजा को भारत में मेरे स्कैन की सुरक्षित समीक्षा करने, विशेषज्ञ से मेरा नाम छिपाने और कानूनी रिपोर्ट रिकॉर्ड रखने की अनुमति दें।',
    fullTextEn:
      'Under DPDP Act 2023 & Rules 2025: Your original clinical files remain encrypted in India. A de-identified copy carrying only a random Oeja code is shared for blind specialist review and auto-deleted 90 days after sign-off. The mandatory legal medical record is archived for ~3 years.',
    fullTextHi:
      'DPDP अधिनियम 2023 और नियम 2025 के तहत: आपकी मूल फाइलें भारत में एन्क्रिप्टेड रहती हैं। विशेषज्ञ को केवल रैंडम कोड वाली प्रति दिखाई जाती है जिसे हस्ताक्षर के 90 दिन बाद हटा दिया जाता है। कानूनी रिकॉर्ड ~3 वर्ष सुरक्षित रहता है।',
  },
  {
    consentType: 'research',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'Anonymous Medical Research',
    titleHi: 'अनाम मेडिकल रिसर्च में योगदान',
    shortEn:
      'Optionally allow an anonymous copy of my scan (all personal details & dates removed) to help improve medical research. You can withdraw anytime.',
    shortHi:
      'वैकल्पिक रूप से व्यक्तिगत विवरण हटाकर मेरे स्कैन का उपयोग मेडिकल रिसर्च के लिए करने की अनुमति दें। आप कभी भी सहमति वापस ले सकते हैं।',
    fullTextEn:
      'Declining does not affect your clinical report in any way. If you opt in, personal tags, dates, and identifying features are stripped. You may withdraw anytime in Scan Privacy Settings to delete your research copy from future studies. Prior completed research use cannot be undone.',
    fullTextHi:
      'नहीं चुनने से आपकी रिपोर्ट पर कोई असर नहीं पड़ता। आप सेटिंग्स में कभी भी सहमति वापस लेकर भविष्य के शोध से अपनी प्रति हटवा सकते हैं। पहले से पूर्ण हो चुके शोध को पूर्ववत नहीं किया जा सकता।',
  },
  {
    consentType: 'abha_link',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'Link Report with ABHA Health ID',
    titleHi: 'रिपोर्ट को ABHA हेल्थ आईडी से जोड़ें',
    shortEn:
      'Optionally link my signed report to my ABHA address so I can share it with doctors only when I approve.',
    shortHi:
      'वैकल्पिक रूप से मेरी हस्ताक्षरित रिपोर्ट को ABHA से जोड़ें ताकि डॉक्टर केवल मेरी अनुमति से इसे देख सकें।',
    fullTextEn:
      'ABHA linking is 100% voluntary under ABDM guidelines. Service is never refused without ABHA. Your files stay safely with Oeja, doctors need your per-request approval, and you can revoke the link anytime.',
    fullTextHi:
      'ABHA पूरी तरह स्वैच्छिक है। इसके बिना भी सेवा उपलब्ध है। डेटा ओजा के पास सुरक्षित रहता है और आप कभी भी यह लिंक हटा सकते हैं।',
  },
  {
    consentType: 'paid_vault',
    required: false,
    version: 'v1.0-2026-10',
    titleEn: 'Oeja Patient Vault Fast Access & Family Sharing',
    titleHi: 'ओजा पेशेंट वॉल्ट फास्ट एक्सेस और परिवार शेयरिंग',
    shortEn:
      'Optionally add annual Oeja Vault fast viewing & family sharing for original scan files (never required for your second opinion).',
    shortHi:
      'वैकल्पिक रूप से मूल स्कैन को तुरंत देखने और परिवार के साथ साझा करने के लिए वार्षिक ओजा वॉल्ट जोड़ें।',
    fullTextEn:
      'Never bundled with second-opinion reporting. Separate from the mandatory legal record archive. Includes grace period and full download option before expiry.',
    fullTextHi:
      'यह सेकंड-ओपिनियन सेवा से अलग है और कभी अनिवार्य नहीं है। समाप्ति से पहले डाउनलोड की सुविधा मिलती है।',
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

const STATUS_LABELS = {
  started: { label: 'Started', cls: 'bg-blue-100 text-blue-800' },
  created: { label: 'Received', cls: 'bg-blue-100 text-blue-800' },
  uploaded: { label: 'Checking Scan', cls: 'bg-blue-100 text-blue-800' },
  ops_download_pending: { label: 'Fetching Scan', cls: 'bg-blue-100 text-blue-800' },
  consented: { label: 'Checking Safety', cls: 'bg-blue-100 text-blue-800' },
  checked: { label: 'Ready for Doctor', cls: 'bg-blue-100 text-blue-800' },
  queued: { label: 'In Doctor Queue', cls: 'bg-blue-100 text-blue-800' },
  reading: { label: 'Doctor Reviewing', cls: 'bg-indigo-100 text-indigo-800' },
  in_review: { label: 'Doctor Reviewing', cls: 'bg-indigo-100 text-indigo-800' },
  mismatch_paused: { label: 'Confirm Name', cls: 'bg-amber-100 text-amber-800' },
  clinical_lead_review: { label: 'Senior Review', cls: 'bg-amber-100 text-amber-800' },
  signed: { label: 'Report Ready', cls: 'bg-emerald-100 text-emerald-800' },
  delivered: { label: 'Report Ready', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Cancelled', cls: 'bg-rose-100 text-rose-800' },
  refunded: { label: 'Refunded', cls: 'bg-rose-100 text-rose-800' },
};

const ScanIntakePage = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useSelector((state) => state.auth);

  const [step, setStep] = useState(1); // 1: Upload, 2: Questions & Speed, 3: Consent & Pay
  const [lang, setLang] = useState('en');
  const [config, setConfig] = useState(null);
  const [policies, setPolicies] = useState(FALLBACK_POLICIES);
  const [bookableFamily, setBookableFamily] = useState([]);
  const [legalModalPolicy, setLegalModalPolicy] = useState(null);
  const [showDevTools, setShowDevTools] = useState(false);

  // Step 1: Upload & Optional Docs
  const [expectedModality, setExpectedModality] = useState('CR');
  const [uploadChannel, setUploadChannel] = useState('phone_file'); // 'phone_file' | 'cd_web_folder' | 'centre_link' | 'film_photo'
  const [selectedScanFiles, setSelectedScanFiles] = useState([]);
  const [cdRejectedExes, setCdRejectedExes] = useState([]);
  const [cdDicomCount, setCdDicomCount] = useState(0);
  const [centreLinkUrl, setCentreLinkUrl] = useState('');
  const [centreName, setCentreName] = useState('');
  const [filmPhotoWarningAccepted, setFilmPhotoWarningAccepted] = useState(false);
  const [showOptionalDocs, setShowOptionalDocs] = useState(false);
  const [centreReportFile, setCentreReportFile] = useState(null);
  const [supportingDocs, setSupportingDocs] = useState([]);

  // Step 2: Patient, 3 Questions, Speed & Optional ABHA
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
  const [turnaroundTier, setTurnaroundTier] = useState('normal_24h');
  const [showAbhaFields, setShowAbhaFields] = useState(false);
  const [abhaAddress, setAbhaAddress] = useState('');
  const [abhaNumber, setAbhaNumber] = useState('');

  // Step 3: Four separate, NEVER pre-ticked DPDP consents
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

  useEffect(() => {
    if (isAuthenticated) {
      loadBootstrapAndCases();
    } else {
      setLoadingCases(false);
    }
  }, [isAuthenticated]);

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
  const pricing = config?.pricingInr || {
    CR: 299,
    DX: 299,
    CT: 999,
    MR: 1199,
    urgentSurchargeInr: 200,
    paidVaultAnnualInr: 99,
  };
  const basePrice = pricing[expectedModality] ?? 299;
  const effectiveUrgent = turnaroundTier === 'urgent_1h' || hasRedFlag;
  const urgentFee = effectiveUrgent ? pricing.urgentSurchargeInr ?? 200 : 0;
  const vaultFee = consents.paid_vault ? pricing.paidVaultAnnualInr ?? 99 : 0;
  const totalHoldInr = basePrice + urgentFee + vaultFee;

  // Pure-JS Browser CD Folder Inspector (never executes .exe files)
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
      const isMri = sampleType === 'mri-complete';
      const filename = isMri ? 'sample_brain_mri_complete.dcm' : 'sample_chest_xray.dcm';
      const label = isMri ? 'Sample Brain MRI (.dcm)' : 'Sample Chest X-Ray (.dcm)';
      const mod = isMri ? 'MR' : 'CR';

      const response = await fetch(`/demo-samples/${filename}`);
      if (!response.ok) throw new Error(`Demo file ${filename} not found`);
      const blob = await response.blob();
      const demoFile = new File([blob], filename, { type: 'application/dicom' });

      setUploadChannel('phone_file');
      setExpectedModality(mod);
      setSelectedScanFiles([demoFile]);
      setHelperNotice(`Loaded ${label}. Click Continue to fill symptoms and review consents.`);
    } catch (err) {
      setError(`Demo sample load error: ${err.message}`);
    }
  };

  const validateStep1 = () => {
    setError('');
    if (uploadChannel === 'centre_link') {
      if (!centreLinkUrl.trim()) {
        setError('Please paste the download or viewer link from your diagnostic centre.');
        return false;
      }
    } else if (selectedScanFiles.length === 0) {
      setError('Please upload your scan file (.dcm or .zip), choose a CD folder, or paste a centre link.');
      return false;
    }

    if (uploadChannel === 'film_photo' && !filmPhotoWarningAccepted) {
      setError('Please confirm the X-Ray film photo quality note before continuing.');
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    setError('');
    if (bookingForMode === 'linked_family' && !selectedFamilyAccessId) {
      setError('Please select a linked family member.');
      return false;
    }
    if (bookingForMode === 'dependent' && (!actingFor.patientName.trim() || !actingFor.patientAge)) {
      setError('Please enter the patient name and age as printed on the scan.');
      return false;
    }
    if (!intakeAnswers.q1Symptoms.trim() || !intakeAnswers.q3Question.trim()) {
      setError('Please answer your symptoms and what you would like our specialist to check.');
      return false;
    }
    return true;
  };

  const handleNextStep = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (step === 2 && validateStep2()) {
      setStep(3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleStepJump = (target) => {
    setError('');
    if (target < step) {
      setStep(target);
      return;
    }
    if (target === 2 && validateStep1()) setStep(2);
    if (target === 3 && validateStep1() && validateStep2()) setStep(3);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isAuthenticated) {
      setError('Please sign in to submit your scan for a second opinion.');
      return;
    }
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    // Hard DPDP Gate: Second-Opinion Consent is mandatory and NEVER pre-ticked
    if (!consents.second_opinion) {
      setError('Please tick the required clinical review consent before submitting your scan.');
      return;
    }

    try {
      setUploading(true);
      setUploadStepText(lang === 'hi' ? 'केस बनाया जा रहा है...' : 'Creating your scan case...');

      const caseRes = await oejaScanService.createCase({
        reason: intakeAnswers.q1Symptoms,
        intakeAnswers,
        actingFor:
          bookingForMode === 'dependent'
            ? { ...actingFor, isActingForOther: true }
            : {
                isActingForOther: bookingForMode === 'linked_family',
                relationship: bookingForMode === 'linked_family' ? 'family' : 'self',
              },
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

      // Authorize refundable payment hold
      await oejaScanService.authorizePaymentHold(createdCase._id, {
        razorpayPaymentId: `pay_hold_${Date.now()}`,
      });

      // Upload scan or centre link
      setUploadStepText(lang === 'hi' ? 'स्कैन सुरक्षित रूप से अपलोड हो रहा है...' : 'Uploading your scan securely...');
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

      if (centreReportFile) {
        const crForm = new FormData();
        crForm.append('itemRole', 'centre_report');
        crForm.append('files', centreReportFile);
        await oejaScanService.uploadFiles(createdCase._id, crForm);
      }

      if (supportingDocs.length > 0) {
        const docForm = new FormData();
        docForm.append('itemRole', 'patient_document');
        supportingDocs.forEach((f) => docForm.append('files', f));
        await oejaScanService.uploadFiles(createdCase._id, docForm);
      }

      // Record explicit DPDP consents and kick off background checks
      setUploadStepText(lang === 'hi' ? 'सहमति दर्ज कर जांच शुरू की जा रही है...' : 'Recording consents & starting safety check...');
      await oejaScanService.submitConsents(createdCase._id, {
        consents,
        language: lang,
        isMinorOrManaged: Boolean(actingFor.isMinor),
      });

      navigate(`/scan/${createdCase._id}`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Submission failed. Please try again.');
      setUploading(false);
    }
  };

  const wizardSteps = [
    { num: 1, title: lang === 'hi' ? 'स्कैन अपलोड करें' : 'Upload Scan' },
    { num: 2, title: lang === 'hi' ? 'लक्षण और समय' : 'Symptoms & Speed' },
    { num: 3, title: lang === 'hi' ? 'सहमति और भुगतान' : 'Consent & Pay' },
  ];

  const getPlainConsentHint = (p) => {
    if (lang === 'hi') return p.shortHi;
    switch (p.consentType) {
      case 'second_opinion':
        return 'Allow Oeja to store your scan securely in India, hide your name from the specialist during review, and keep the legal report copy.';
      case 'research':
        return 'Optionally contribute an anonymous copy (name & dates removed) for ethics-approved medical research. Withdraw anytime.';
      case 'abha_link':
        return 'Optionally link your final report to your ABHA Health ID. Doctors can only view it when you approve.';
      case 'paid_vault':
        return 'Optionally add annual Oeja Vault fast access & family sharing for original scan files (never required).';
      default:
        return p.shortEn;
    }
  };

  return (
    <div className="min-h-[calc(100dvh-var(--oeja-nav-h,64px))] flex flex-col lg:flex-row bg-[#f7f9fc] text-slate-900 font-sans">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 lg:py-10">
        {/* Clean Calm Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0047ab]/10 text-[#0047ab] text-xs font-bold mb-2">
              <Shield size={13} /> OejaScan · Verified MD/DNB Second Opinion
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#07112e] tracking-tight">
              {lang === 'hi' ? 'अपने स्कैन पर दूसरी राय लें' : 'Get a Second Opinion on Your Scan'}
            </h1>
            <p className="text-slate-600 text-sm mt-1 max-w-2xl">
              {lang === 'hi'
                ? 'अपना X-Ray, CT या MRI अपलोड करें और सत्यापित भारतीय रेडियोलॉजिस्ट से निष्पक्ष रिपोर्ट पाएं।'
                : 'Upload your X-Ray, CT, or MRI and get an independent, unbiased report from a certified Indian radiologist.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
              className="px-3.5 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-[#0047ab] flex items-center gap-1.5 shadow-sm hover:bg-[#f5f9ff]"
            >
              <Languages size={14} /> {lang === 'en' ? 'हिंदी' : 'English'}
            </button>
            <Link
              to="/scan/consents"
              className="px-3.5 py-2 rounded-xl bg-white border border-[#c2d6ec] text-xs font-bold text-slate-700 hover:text-[#0047ab] flex items-center gap-1.5 shadow-sm"
            >
              <Settings size={14} /> Manage Scan Privacy & Consents
            </Link>
            {IS_DEV_MODE && (
              <button
                type="button"
                onClick={() => setShowDevTools((v) => !v)}
                className="px-2.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-500 hover:text-[#0047ab] flex items-center gap-1"
                title="Developer Demo Samples"
              >
                <FlaskConical size={13} /> Demo
              </button>
            )}
          </div>
        </div>

        {/* Discreet Dev-Only Demo Loader */}
        {IS_DEV_MODE && showDevTools && (
          <div className="mb-5 p-3.5 bg-white/90 border border-dashed border-[#0047ab]/40 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 font-semibold">Dev Quick-Load Demo Scans:</span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleLoadDemoSample('cxr')}
                className="px-3 py-1.5 rounded-lg font-semibold bg-[#e8f2ff] text-[#0047ab] hover:bg-[#0047ab] hover:text-white transition-all"
              >
                Load Sample Chest X-Ray (.dcm)
              </button>
              <button
                type="button"
                onClick={() => handleLoadDemoSample('mri-complete')}
                className="px-3 py-1.5 rounded-lg font-semibold bg-[#ddf7f4] text-[#0d9488] hover:bg-[#0d9488] hover:text-white transition-all"
              >
                Load Sample Brain MRI (.dcm)
              </button>
            </div>
          </div>
        )}

        {helperNotice && (
          <div className="mb-5 p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800 flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{helperNotice}</span>
          </div>
        )}

        {/* Live Red-Flag Emergency Banner (Immediate Call 108 Notice) */}
        {hasRedFlag && (
          <div className="mb-6 p-4 bg-rose-50 border-2 border-rose-500 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
            <div className="flex items-start gap-3">
              <PhoneCall size={22} className="text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-bold text-rose-900 text-sm uppercase">
                  RED-FLAG SYMPTOM DETECTED — CALL 108 IMMEDIATELY IN EMERGENCY
                </h4>
                <p className="text-xs text-rose-800 mt-1">
                  If your symptoms are sudden or severe, please get emergency care right away rather than waiting for a report. We have automatically prioritized your scan for a <strong>1-hour urgent review</strong>.
                </p>
              </div>
            </div>
            <a
              href="tel:108"
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase shrink-0 text-center"
            >
              Call 108 Now
            </a>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left 8 Columns: Calm 3-Step Wizard */}
          <div className="lg:col-span-8 bg-white border border-[#c2d6ec] rounded-3xl p-4 sm:p-6 lg:p-8 shadow-md">
            {/* 3-Step Visual Stepper */}
            <div className="flex items-center justify-between gap-1 sm:gap-2 mb-6 sm:mb-8 pb-4 sm:pb-5 border-b border-slate-100 overflow-x-auto oeja-no-scrollbar">
              {wizardSteps.map((s, idx) => {
                const isDone = step > s.num;
                const isCurrent = step === s.num;
                return (
                  <div key={s.num} className="flex items-center flex-1 last:flex-none">
                    <button
                      type="button"
                      onClick={() => handleStepJump(s.num)}
                      className="flex items-center gap-2.5 text-left group"
                    >
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                          isDone
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                            ? 'bg-[#0047ab] text-white ring-4 ring-[#0047ab]/15'
                            : 'bg-slate-100 text-slate-400 group-hover:bg-slate-200'
                        }`}
                      >
                        {isDone ? <CheckCircle2 size={15} /> : s.num}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-bold ${
                          isCurrent ? 'text-[#07112e]' : isDone ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {s.title}
                      </span>
                    </button>
                    {idx < wizardSteps.length - 1 && (
                      <div
                        className={`flex-1 h-0.5 mx-3 rounded ${
                          step > s.num ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleSubmit}>
              {/* STEP 1: UPLOAD YOUR SCAN */}
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-serif font-bold text-[#07112e]">
                      {lang === 'hi' ? '1. अपना स्कैन चुनें और अपलोड करें' : '1. Upload Your Scan'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'hi'
                        ? 'X-Ray, CT या MRI स्वीकार किए जाते हैं। गर्भावस्था (प्रेग्नेंसी) अल्ट्रासाउंड की अनुमति नहीं है (PCPNDT नियम)।'
                        : 'We accept X-Ray, CT, and MRI scans. Pregnancy ultrasound is not supported under Indian law (PCPNDT Act).'}
                    </p>
                  </div>

                  {/* Clean Scan Type & Transparent Price Selector */}
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-2">
                      {lang === 'hi' ? 'स्कैन का प्रकार चुनें' : 'Select Scan Type'}
                    </label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {[
                        { id: 'CR', name: 'X-Ray', price: pricing.CR ?? 299 },
                        { id: 'CT', name: 'CT Scan', price: pricing.CT ?? 999 },
                        { id: 'MR', name: 'MRI Scan', price: pricing.MR ?? 1199 },
                      ].map((mod) => (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => setExpectedModality(mod.id)}
                          className={`p-3 rounded-2xl border text-center transition-all ${
                            expectedModality === mod.id
                              ? 'bg-[#e8f2ff] border-[#0047ab] ring-1 ring-[#0047ab]'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="text-sm font-bold text-[#07112e]">{mod.name}</div>
                          <div className="text-xs font-semibold text-[#0047ab] mt-0.5">₹{mod.price}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Primary Friendly Upload Area */}
                  {uploadChannel === 'phone_file' && (
                    <div className="p-7 bg-[#f8fafd] border-2 border-dashed border-[#9cc0e7] rounded-2xl text-center">
                      <input
                        id="phone-scan-input"
                        type="file"
                        multiple
                        accept=".dcm,.dicom,.zip"
                        onChange={(e) => {
                          setError('');
                          setSelectedScanFiles(Array.from(e.target.files || []));
                        }}
                        className="hidden"
                      />
                      <div className="w-12 h-12 rounded-2xl bg-[#e8f2ff] text-[#0047ab] flex items-center justify-center mx-auto mb-3">
                        <Upload size={22} />
                      </div>
                      <h3 className="text-sm font-bold text-[#07112e] mb-1">
                        {lang === 'hi' ? 'फ़ोन या कंप्यूटर से स्कैन फ़ाइल चुनें' : 'Drop or choose your scan files'}
                      </h3>
                      <p className="text-xs text-slate-500 mb-4 max-w-md mx-auto">
                        Supports original hospital scan files (<code>.dcm</code> or <code>.zip</code>) — including large CT &amp; MRI folders.
                      </p>
                      <button
                        type="button"
                        onClick={() => document.getElementById('phone-scan-input').click()}
                        className="px-5 py-2.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold shadow-sm transition-all"
                      >
                        Choose Scan Files (.dcm / .zip)
                      </button>
                    </div>
                  )}

                  {uploadChannel === 'cd_web_folder' && (
                    <div className="p-6 bg-[#f4fbfa] border-2 border-dashed border-[#0d9488]/50 rounded-2xl text-center space-y-2.5">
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
                      <p className="text-xs text-slate-700 font-semibold max-w-md mx-auto">
                        Select your hospital Scan CD folder. We read only the medical images safely in your browser and automatically block any <code>.exe</code> files.
                      </p>
                      <button
                        type="button"
                        onClick={() => document.getElementById('cd-folder-input').click()}
                        className="px-5 py-2.5 rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white text-xs font-bold"
                      >
                        Select Scan CD Folder
                      </button>
                      {cdRejectedExes.length > 0 && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 text-left">
                          <strong>Safety Filter:</strong> Automatically blocked {cdRejectedExes.length} unsafe file(s) ({cdRejectedExes.join(', ')}). Ready with {cdDicomCount} valid scan file(s).
                        </div>
                      )}
                    </div>
                  )}

                  {uploadChannel === 'centre_link' && (
                    <div className="p-5 bg-[#f8fafd] border border-[#c2d6ec] rounded-2xl space-y-3 text-xs">
                      <p className="text-slate-600">
                        Paste the download or report link sent by your diagnostic centre. Our team will safely fetch your scan for you.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="url"
                          value={centreLinkUrl}
                          onChange={(e) => setCentreLinkUrl(e.target.value)}
                          placeholder="https://diagnostics.example.in/study/..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
                        />
                        <input
                          type="text"
                          value={centreName}
                          onChange={(e) => setCentreName(e.target.value)}
                          placeholder="Diagnostic Centre Name (optional)"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {uploadChannel === 'film_photo' && (
                    <div className="p-5 bg-amber-50 border border-amber-300 rounded-2xl space-y-3 text-xs">
                      <p className="text-amber-950 font-semibold">
                        X-Ray Film Photo Notice: Accepted for X-Rays only (not CT/MRI). A photo of a printed film has lower clarity than the original hospital digital file.
                      </p>
                      <label className="flex items-start gap-2 cursor-pointer text-amber-900">
                        <input
                          type="checkbox"
                          checked={filmPhotoWarningAccepted}
                          onChange={(e) => setFilmPhotoWarningAccepted(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>I understand this is an X-Ray film photo and accept the image-quality limitation.</span>
                      </label>
                      <input
                        type="file"
                        accept="image/jpeg,image/png"
                        onChange={(e) => {
                          setError('');
                          setSelectedScanFiles(Array.from(e.target.files || []));
                        }}
                        className="w-full bg-white p-2 rounded-xl border border-amber-200"
                      />
                    </div>
                  )}

                  {/* Selected Files Pill */}
                  {selectedScanFiles.length > 0 && uploadChannel !== 'centre_link' && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                        <span>
                          <strong>{selectedScanFiles.length} scan file(s) ready:</strong>{' '}
                          {selectedScanFiles.slice(0, 3).map((f) => f.name).join(', ')}
                          {selectedScanFiles.length > 3 ? ` (+${selectedScanFiles.length - 3} more)` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedScanFiles([])}
                        className="text-emerald-700 hover:text-rose-600 font-bold text-[11px]"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  {/* Clean Alternative Upload Method Pills */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 font-semibold mr-1">Other ways to share:</span>
                    {[
                      { id: 'phone_file', label: 'Scan File (.dcm/.zip)', icon: Upload },
                      { id: 'cd_web_folder', label: 'Have a Scan CD?', icon: Disc },
                      { id: 'centre_link', label: 'Have a Centre Link?', icon: Link2 },
                      { id: 'film_photo', label: 'X-Ray Film Photo', icon: Camera },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = uploadChannel === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setUploadChannel(opt.id);
                            setSelectedScanFiles([]);
                            setCdRejectedExes([]);
                            setError('');
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-all ${
                            active
                              ? 'bg-[#0047ab] text-white border-[#0047ab]'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#0047ab]/40 hover:text-[#0047ab]'
                          }`}
                        >
                          <Icon size={13} /> {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Collapsible Optional Documents (Centre Report + Prescriptions) */}
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowOptionalDocs((v) => !v)}
                      className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-xs font-bold text-[#07112e]"
                    >
                      <span className="flex items-center gap-2">
                        <FileText size={15} className="text-[#0047ab]" />
                        Add original centre report or doctor prescription (Optional)
                        {(centreReportFile || supportingDocs.length > 0) && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px]">
                            Added
                          </span>
                        )}
                      </span>
                      {showOptionalDocs ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>

                    {showOptionalDocs && (
                      <div className="p-4 bg-white grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-slate-100">
                        <div className="p-3.5 bg-[#f8fafd] border border-slate-200 rounded-xl">
                          <label className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
                            <Lock size={13} className="text-[#0047ab]" /> Original Centre Report (PDF / Photo)
                          </label>
                          <p className="text-[11px] text-slate-500 mb-2">
                            Kept hidden until our specialist signs their unbiased review, then compared side-by-side for you.
                          </p>
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/png"
                            onChange={(e) => setCentreReportFile(e.target.files?.[0] || null)}
                            className="w-full text-[11px]"
                          />
                        </div>

                        <div className="p-3.5 bg-[#f8fafd] border border-slate-200 rounded-xl">
                          <label className="font-bold text-[#07112e] flex items-center gap-1.5 mb-1">
                            <FileText size={13} className="text-[#0d9488]" /> Prescription or Old Reports
                          </label>
                          <p className="text-[11px] text-slate-500 mb-2">
                            Optional clinical context stored privately with your medical record.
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
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: 3 QUICK QUESTIONS & SPEED */}
              {step === 2 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-serif font-bold text-[#07112e]">
                      {lang === 'hi' ? '2. मरीज़ की जानकारी और रिपोर्ट की गति' : '2. Quick Clinical Details & Report Speed'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'hi'
                        ? 'ये 3 छोटे उत्तर हमारे विशेषज्ञ को सटीक राय देने में मदद करते हैं।'
                        : 'Three short answers help our specialist focus on what matters most to you.'}
                    </p>
                  </div>

                  {/* Who is this scan for? */}
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-2">Who is this scan for?</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setBookingForMode('self')}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
                          bookingForMode === 'self'
                            ? 'bg-[#0047ab] text-white border-[#0047ab]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <Users size={15} /> Family / Child
                      </button>
                    </div>
                  </div>

                  {bookingForMode === 'linked_family' && (
                    <div className="p-4 bg-[#f3f8ff] border border-[#c2d6ec] rounded-xl text-xs">
                      {bookableFamily.length === 0 ? (
                        <p className="text-slate-600">
                          No linked family members found yet. Choose <strong>Family / Child</strong> to enter their details directly.
                        </p>
                      ) : (
                        <div>
                          <label className="font-bold block mb-1.5">Choose Linked Family Member</label>
                          <select
                            value={selectedFamilyAccessId}
                            onChange={(e) => setSelectedFamilyAccessId(e.target.value)}
                            className="w-full p-2.5 rounded-xl border border-slate-300 bg-white"
                          >
                            <option value="">-- Select family member --</option>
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
                    <div className="p-4 bg-[#f3f8ff] border border-[#c2d6ec] rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div className="sm:col-span-2">
                        <label className="font-semibold block mb-1">Patient Full Name *</label>
                        <input
                          type="text"
                          value={actingFor.patientName}
                          onChange={(e) => setActingFor({ ...actingFor, patientName: e.target.value })}
                          placeholder="Name printed on the scan"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                      <div>
                        <label className="font-semibold block mb-1">Age (Years) *</label>
                        <input
                          type="number"
                          value={actingFor.patientAge}
                          onChange={(e) =>
                            setActingFor({
                              ...actingFor,
                              patientAge: e.target.value,
                              isMinor: Number(e.target.value) < 18,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        />
                      </div>
                      <div>
                        <label className="font-semibold block mb-1">Sex</label>
                        <select
                          value={actingFor.patientGender}
                          onChange={(e) => setActingFor({ ...actingFor, patientGender: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {/* 3 Quick Bilingual Questions */}
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-[#07112e] mb-1">
                        1. {lang === 'hi' ? 'आपको क्या लक्षण या परेशानी है? *' : 'What symptoms or concern led to this scan? *'}
                      </label>
                      <textarea
                        rows={2}
                        value={intakeAnswers.q1Symptoms}
                        onChange={(e) => setIntakeAnswers({ ...intakeAnswers, q1Symptoms: e.target.value })}
                        placeholder="e.g., Persistent dry cough for 5 days, knee pain after fall..."
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#07112e] mb-1">
                        2. {lang === 'hi' ? 'कोई पुरानी बीमारी, सर्जरी या पिछला स्कैन? (वैकल्पिक)' : 'Any past illness, surgery, or previous scan? (Optional)'}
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
                        3. {lang === 'hi' ? 'आप हमारे विशेषज्ञ डॉक्टर से क्या जानना चाहते हैं? *' : 'What specific question should our radiologist answer? *'}
                      </label>
                      <input
                        type="text"
                        value={intakeAnswers.q3Question}
                        onChange={(e) => setIntakeAnswers({ ...intakeAnswers, q3Question: e.target.value })}
                        placeholder="e.g., Confirm if infection cleared, double-check MRI finding before surgery..."
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-[#0047ab] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Clean 2-Card Speed Selector */}
                  <div>
                    <label className="block text-xs font-bold text-[#07112e] mb-2">
                      {lang === 'hi' ? 'रिपोर्ट कितनी जल्दी चाहिए?' : 'How fast do you need your report?'}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setTurnaroundTier('normal_24h')}
                        className={`p-4 rounded-2xl border text-left transition-all ${
                          !effectiveUrgent
                            ? 'bg-[#e8f2ff] border-[#0047ab] ring-1 ring-[#0047ab]'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-bold text-[#07112e] flex items-center gap-1.5">
                            <Clock size={15} className="text-[#0047ab]" /> Standard (Within 24h)
                          </span>
                          <span className="text-xs font-bold text-[#0047ab]">₹{basePrice}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">Ideal for routine checks and planned doctor visits.</p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTurnaroundTier('urgent_1h')}
                        className={`p-4 rounded-2xl border text-left transition-all ${
                          effectiveUrgent
                            ? 'bg-rose-50 border-rose-500 ring-1 ring-rose-500'
                            : 'bg-white border-slate-200 hover:border-rose-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-bold text-rose-900 flex items-center gap-1.5">
                            <Zap size={15} className="text-rose-600" /> Urgent (Within 1h)
                          </span>
                          <span className="text-xs font-bold text-rose-700">+₹{pricing.urgentSurchargeInr ?? 200}</span>
                        </div>
                        <p className="text-[11px] text-slate-600">Priority queue for urgent symptoms or same-day consultations.</p>
                      </button>
                    </div>
                  </div>

                  {/* Subtle Collapsible Optional ABHA Link */}
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowAbhaFields((v) => !v)}
                      className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-xs font-semibold text-slate-700"
                    >
                      <span>Link my ABHA Health ID (Optional)</span>
                      {showAbhaFields ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                    {showAbhaFields && (
                      <div className="p-4 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-100">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">ABHA Address</label>
                          <input
                            type="text"
                            value={abhaAddress}
                            onChange={(e) => setAbhaAddress(e.target.value)}
                            placeholder="e.g., yourname@abdm"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200"
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">14-Digit ABHA Number</label>
                          <input
                            type="text"
                            value={abhaNumber}
                            onChange={(e) => setAbhaNumber(e.target.value)}
                            placeholder="e.g., 12-3456-7890-1234"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: PLAIN-LANGUAGE DPDP CONSENT & PAY */}
              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-serif font-bold text-[#07112e]">
                      {lang === 'hi' ? '3. आपकी गोपनीयता सहमति और भुगतान' : '3. Your Privacy Choices & Payment'}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'hi'
                        ? 'कोई भी बॉक्स पहले से चुना हुआ नहीं है। केवल वही चुनें जिसकी आप अनुमति देना चाहते हैं।'
                        : 'Nothing is pre-selected. Tick the required clinical review box and any optional choices you prefer.'}
                    </p>
                  </div>

                  {/* 4 Clean Plain-Language DPDP Checkboxes (ALL UNCHECKED BY DEFAULT) */}
                  <div className="space-y-3">
                    {policies.map((p) => {
                      const key = p.consentType;
                      const isChecked = Boolean(consents[key]);
                      return (
                        <div
                          key={key}
                          className={`p-4 rounded-2xl border text-xs transition-all ${
                            p.required
                              ? isChecked
                                ? 'bg-emerald-50/60 border-emerald-300'
                                : 'bg-[#f4f8ff] border-[#0047ab]/30'
                              : isChecked
                              ? 'bg-emerald-50/40 border-emerald-200'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              id={`consent-checkbox-${key}`}
                              type="checkbox"
                              data-testid={`consent-${key}`}
                              checked={isChecked}
                              onChange={(e) => setConsents({ ...consents, [key]: e.target.checked })}
                              className="mt-0.5 w-4 h-4 text-[#0047ab] rounded border-slate-300 shrink-0 cursor-pointer"
                            />
                            <div className="flex-1">
                              <label htmlFor={`consent-checkbox-${key}`} className="block cursor-pointer">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-[#07112e] text-xs sm:text-[13px]">
                                    {lang === 'hi' ? p.titleHi : p.titleEn}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                      p.required
                                        ? 'bg-[#0047ab]/10 text-[#0047ab]'
                                        : 'bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    {p.required ? (lang === 'hi' ? 'अनिवार्य' : 'Required') : lang === 'hi' ? 'वैकल्पिक' : 'Optional'}
                                  </span>
                                </div>
                                <p className="text-slate-600 mt-1 leading-relaxed">{getPlainConsentHint(p)}</p>
                              </label>
                              <button
                                type="button"
                                onClick={() => setLegalModalPolicy(p)}
                                className="mt-1.5 text-[11px] font-bold text-[#0047ab] hover:underline"
                              >
                                {lang === 'hi' ? 'पूर्ण कानूनी शर्तें पढ़ें' : 'Read full legal terms'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Payment Hold Summary */}
                  <div className="p-5 bg-[#eaf3fb] border border-[#c2d6ec] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase text-slate-500 block">
                        Refundable Payment Hold
                      </span>
                      <div className="text-2xl font-serif font-bold text-[#0047ab]">
                        ₹{totalHoldInr}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Scan Review ₹{basePrice}
                        {urgentFee ? ` + 1h Urgent ₹${urgentFee}` : ''}
                        {vaultFee ? ` + Oeja Vault ₹${vaultFee}` : ''} · 100% auto-refunded if unreadable.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={uploading}
                      className="px-6 py-3.5 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white font-bold text-xs uppercase tracking-wider shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={16} className="animate-spin" /> {uploadStepText || 'Submitting...'}
                        </>
                      ) : (
                        <>
                          Pay ₹{totalHoldInr} &amp; Submit <ArrowRight size={16} />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Step Navigation Footer */}
              <div className="mt-7 pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
                {step > 1 ? (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setError('');
                      setStep(step - 1);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                  >
                    <ArrowLeft size={14} /> Back
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">Step {step} of 3</span>
                )}

                {step < 3 && (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="px-6 py-3 rounded-xl bg-[#0047ab] hover:bg-[#07112e] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    {step === 1 ? 'Continue to Symptoms & Speed' : 'Continue to Consent & Pay'} <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </form>

            {/* Clean 3-Badge Trust Footer */}
            <div className="mt-7 pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#f8fafd]">
                <ShieldCheck size={18} className="text-[#0d9488] shrink-0" />
                <div>
                  <div className="font-bold text-[#07112e]">Private in India</div>
                  <div className="text-[11px] text-slate-500">Encrypted &amp; DPDP compliant</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#f8fafd]">
                <Lock size={18} className="text-[#0047ab] shrink-0" />
                <div>
                  <div className="font-bold text-[#07112e]">Unbiased MD Review</div>
                  <div className="text-[11px] text-slate-500">Blind read before old report</div>
                </div>
              </div>
              <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#f8fafd]">
                <RefreshCcw size={18} className="text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold text-[#07112e]">Auto-Refund Guarantee</div>
                  <div className="text-[11px] text-slate-500">Full refund if unreadable</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Clean My Scan Cases List */}
          <div className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-[#c2d6ec] rounded-3xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-serif font-bold text-[#07112e]">My Scan Cases</h3>
                <span className="text-xs bg-slate-100 px-2.5 py-0.5 rounded-full font-bold text-slate-600">
                  {cases.length}
                </span>
              </div>

              {loadingCases ? (
                <div className="py-8 text-center text-slate-400">
                  <Loader2 size={20} className="animate-spin mx-auto" />
                </div>
              ) : cases.length === 0 ? (
                <div className="text-center py-8 px-3">
                  <p className="text-xs text-slate-500">You haven&apos;t uploaded any scans yet.</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Your active reviews and past signed reports will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {cases.map((c) => {
                    const stMeta = STATUS_LABELS[c.status] || {
                      label: c.status.replace(/_/g, ' '),
                      cls: 'bg-blue-100 text-blue-800',
                    };
                    return (
                      <Link
                        key={c._id}
                        to={`/scan/${c._id}`}
                        className="block p-3.5 rounded-2xl border border-slate-100 hover:border-[#0047ab]/40 hover:bg-[#f5f9ff] transition-all text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-[#07112e] font-mono">{c.caseNo}</span>
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${stMeta.cls}`}>
                            {stMeta.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            {c.urgent ? '1h Urgent' : '24h Standard'} · {new Date(c.createdAt).toLocaleDateString('en-IN')}
                          </span>
                          <span className="text-[#0047ab] font-bold flex items-center gap-0.5">
                            Track <ChevronRight size={13} />
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* DPDP Full Legal Terms Modal */}
      {legalModalPolicy && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#c2d6ec] rounded-3xl max-w-lg w-full p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-mono uppercase text-slate-400">
                  DPDP Consent Clause · Version {legalModalPolicy.version}
                </span>
                <h3 className="text-lg font-serif font-bold text-[#07112e]">
                  {lang === 'hi' ? legalModalPolicy.titleHi : legalModalPolicy.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLegalModalPolicy(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close legal terms"
              >
                <X size={18} />
              </button>
            </div>
            <div className="py-4 text-xs text-slate-700 leading-relaxed space-y-3 max-h-[60vh] overflow-y-auto">
              <p>{lang === 'hi' ? legalModalPolicy.shortHi : legalModalPolicy.shortEn}</p>
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                {lang === 'hi' ? legalModalPolicy.fullTextHi : legalModalPolicy.fullTextEn}
              </div>
              <p className="text-[11px] text-slate-500">
                Grievance Officer: <strong>grievance@oejaswasthsetu.com</strong> · You can review or withdraw optional consents anytime in Scan Privacy Settings.
              </p>
            </div>
            <div className="pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModalPolicy(null)}
                className="px-5 py-2 rounded-xl bg-[#0047ab] text-white text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
      </div>
    </div>
  );
};

export default ScanIntakePage;
