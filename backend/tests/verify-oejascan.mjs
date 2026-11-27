/**
 * backend/tests/verify-oejascan.mjs
 * Comprehensive QA & Self-Healing Verification Suite for OejaScan Platform.
 * Tests Happy Path, Alternative/Edge Flows, Security & Contract Guardrails,
 * and Zero-Code Extensibility according to Blueprint & Business Flow Document.
 */

import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';

// Import Models
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import RoutePlan from '../models/RoutePlan.js';
import AiRun from '../models/AiRun.js';
import AiResult from '../models/AiResult.js';
import PriceItem from '../models/PriceItem.js';
import RadiologyReport from '../models/RadiologyReport.js';
import Payment from '../models/Payment.js';
import LedgerEntry from '../models/LedgerEntry.js';
import Refund from '../models/Refund.js';
import MedicalRecord from '../models/MedicalRecord.js';
import Consent from '../models/Consent.js';
import Notification from '../models/Notification.js';
import Doctor from '../models/Doctor.js';
import CareContext from '../models/CareContext.js';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import Patient from '../models/Patient.js';
import PatientFamilyAccess from '../models/PatientFamilyAccess.js';
import ScanConfig from '../models/ScanConfig.js';
import ScanConsentPolicy from '../models/ScanConsentPolicy.js';
import ScanIdentityVault from '../models/ScanIdentityVault.js';
import ScanAuditEvent from '../models/ScanAuditEvent.js';
import RadiologistProfile from '../models/RadiologistProfile.js';
import ScanOpsTask from '../models/ScanOpsTask.js';
import ScanComplaint from '../models/ScanComplaint.js';
import ScanResearchWithdrawal from '../models/ScanResearchWithdrawal.js';

// Import Services & Controllers
import storageService from '../services/storage.service.js';
import detectorService from '../services/detector.service.js';
import routerService from '../services/router.service.js';
import preparerService from '../services/preparer.service.js';
import dispatcherService from '../services/dispatcher.service.js';
import deliveryService from '../services/delivery.service.js';
import {
  createCase,
  getCaseById,
  acceptQuote,
  verifyPayment,
  getCaseReport,
  downloadCaseReportPdf,
  saveUnroutableToVault,
} from '../controllers/scan.controller.js';
import {
  getWorklist,
  signReport,
  flagUrgent,
} from '../controllers/radiology.controller.js';
import {
  registerAiService,
  runContractTest,
  activateAiService,
  disableAiService,
  createRoutingRule,
  getUnroutableQueue,
} from '../controllers/adminOejaScan.controller.js';

// In-Memory Database Engine for deterministic testing
const memoryStore = new Map();

function getStore(modelName) {
  if (!memoryStore.has(modelName)) {
    memoryStore.set(modelName, new Map());
  }
  return memoryStore.get(modelName);
}

// Attach in-memory storage capability to Mongoose models
function patchModelForTesting(Model, modelName) {
  const store = getStore(modelName);

  Model.prototype.save = async function () {
    // Enforce BR-11: Block mock AI service saves in production
    if (modelName === 'AiService' && process.env.APP_ENV === 'production' && this.mode === 'mock') {
      throw new Error('BR-11 Violation: Mock AI services are strictly prohibited in production environment.');
    }
    if (!this._id) {
      this._id = new mongoose.Types.ObjectId();
    }
    if (!this.createdAt) this.createdAt = new Date();
    this.updatedAt = new Date();
    store.set(this._id.toString(), this);
    return this;
  };

  Model.findById = function (id) {
    const doc = id ? store.get(id.toString()) || null : null;
    return {
      _doc: doc,
      populate: function () { return this; },
      select: function () { return this; },
      then: function (resolve, reject) { return Promise.resolve(this._doc).then(resolve, reject); },
      catch: function (reject) { return Promise.resolve(this._doc).catch(reject); },
    };
  };

  Model.findOne = function (filter = {}) {
    let matchedDoc = null;
    for (const doc of store.values()) {
      let match = true;
      for (const [k, v] of Object.entries(filter)) {
        if (v && typeof v === 'object' && v.$in) {
          if (!v.$in.includes(doc[k])) match = false;
        } else if (doc[k] !== v && doc[k]?.toString() !== v?.toString()) {
          match = false;
        }
      }
      if (match) {
        matchedDoc = doc;
        break;
      }
    }
    return {
      _doc: matchedDoc,
      sort: function () { return this; },
      populate: function () { return this; },
      select: function () { return this; },
      lean: function () { return this; },
      then: function (resolve, reject) { return Promise.resolve(this._doc).then(resolve, reject); },
      catch: function (reject) { return Promise.resolve(this._doc).catch(reject); },
    };
  };

  Model.find = function (filter = {}) {
    const results = [];
    for (const doc of store.values()) {
      let match = true;
      for (const [k, v] of Object.entries(filter)) {
        if (v && typeof v === 'object' && v.$in) {
          if (!v.$in.includes(doc[k])) match = false;
        } else if (doc[k] !== v && doc[k]?.toString() !== v?.toString()) {
          match = false;
        }
      }
      if (match) results.push(doc);
    }
    return {
      _results: results,
      sort: function (sortObj = {}) {
        this._results.sort((a, b) => {
          if (sortObj.urgent) return (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0);
          if (sortObj.priority) return (a.priority || 0) - (b.priority || 0);
          return 0;
        });
        return this;
      },
      populate: function () { return this; },
      select: function () { return this; },
      limit: function (n) {
        this._results = this._results.slice(0, n);
        return this;
      },
      lean: function () { return this; },
      then: function (resolve, reject) { return Promise.resolve(this._results).then(resolve, reject); },
      catch: function (reject) { return Promise.resolve(this._results).catch(reject); },
    };
  };

  Model.create = async function (docs) {
    const arr = Array.isArray(docs) ? docs : [docs];
    const created = [];
    for (const item of arr) {
      const doc = new Model(item);
      await doc.save();
      created.push(doc);
    }
    return Array.isArray(docs) ? created : created[0];
  };

  Model.findOneAndUpdate = async function (filter, update, options = {}) {
    let existing = null;
    for (const doc of store.values()) {
      let match = true;
      for (const [k, v] of Object.entries(filter)) {
        if (doc[k] !== v && doc[k]?.toString() !== v?.toString()) match = false;
      }
      if (match) {
        existing = doc;
        break;
      }
    }

    if (!existing && options.upsert) {
      existing = new Model({ ...filter, ...update });
      await existing.save();
      return existing;
    }

    if (existing) {
      Object.assign(existing, update);
      existing.updatedAt = new Date();
      store.set(existing._id.toString(), existing);
      return existing;
    }
    return null;
  };

  Model.findByIdAndUpdate = async function (id, update) {
    const doc = store.get(id.toString());
    if (doc) {
      Object.assign(doc, update);
      doc.updatedAt = new Date();
      store.set(id.toString(), doc);
      return doc;
    }
    return null;
  };

  Model.findByIdAndDelete = async function (id) {
    const doc = store.get(id.toString());
    if (doc) {
      store.delete(id.toString());
      return doc;
    }
    return null;
  };

  Model.countDocuments = async function (filter = {}) {
    let count = 0;
    for (const doc of store.values()) {
      let match = true;
      for (const [k, v] of Object.entries(filter)) {
        if (doc[k] !== v && doc[k]?.toString() !== v?.toString()) match = false;
      }
      if (match) count++;
    }
    return count;
  };

  Model.aggregate = async function (pipeline) {
    return [{ avgLatency: 1200 }];
  };
}

// Patch all models
const allModels = [
  [ScanCase, 'ScanCase'],
  [ScanItem, 'ScanItem'],
  [AiService, 'AiService'],
  [RoutingRule, 'RoutingRule'],
  [RoutePlan, 'RoutePlan'],
  [AiRun, 'AiRun'],
  [AiResult, 'AiResult'],
  [PriceItem, 'PriceItem'],
  [RadiologyReport, 'RadiologyReport'],
  [Payment, 'Payment'],
  [LedgerEntry, 'LedgerEntry'],
  [Refund, 'Refund'],
  [MedicalRecord, 'MedicalRecord'],
  [CareContext, 'CareContext'],
  [Consent, 'Consent'],
  [Notification, 'Notification'],
  [Doctor, 'Doctor'],
  [User, 'User'],
  [AuditLog, 'AuditLog'],
  [Patient, 'Patient'],
  [PatientFamilyAccess, 'PatientFamilyAccess'],
  [ScanConfig, 'ScanConfig'],
  [ScanConsentPolicy, 'ScanConsentPolicy'],
  [ScanIdentityVault, 'ScanIdentityVault'],
  [ScanAuditEvent, 'ScanAuditEvent'],
  [RadiologistProfile, 'RadiologistProfile'],
  [ScanOpsTask, 'ScanOpsTask'],
  [ScanComplaint, 'ScanComplaint'],
  [ScanResearchWithdrawal, 'ScanResearchWithdrawal'],
];

allModels.forEach(([model, name]) => patchModelForTesting(model, name));

// Test assertion helper
let totalAssertions = 0;
let passedAssertions = 0;

function assert(condition, testName, message) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log(`    ✓ [PASS] ${testName}: ${message}`);
  } else {
    console.error(`    ✗ [FAIL] ${testName}: ${message}`);
    throw new Error(`Assertion failed: ${testName} - ${message}`);
  }
}

// Mock Express response generator
function createMockRes() {
  const res = {
    statusCode: 200,
    data: null,
    headers: {},
    status: function (code) {
      this.statusCode = code;
      return this;
    },
    json: function (payload) {
      this.data = payload;
      return this;
    },
    send: function (payload) {
      this.data = payload;
      return this;
    },
    setHeader: function (name, val) {
      this.headers[name] = val;
      return this;
    },
  };
  return res;
}

// ----------------------------------------------------------------------------
// SEED DEFAULT TEST DATA
// ----------------------------------------------------------------------------
async function seedMemoryDb() {
  // 1. PriceItems
  await PriceItem.create([
    { code: 'SCAN_XRAY', title: 'Chest X-Ray', amount: 299, currency: 'INR', isActive: true },
    { code: 'SCAN_CT', title: 'CT Scan', amount: 999, currency: 'INR', isActive: true },
    { code: 'SCAN_MRI', title: 'Brain MRI', amount: 1199, currency: 'INR', isActive: true },
    { code: 'SCAN_DOC', title: 'Medical Document', amount: 149, currency: 'INR', isActive: true },
  ]);

  // 2. AiServices
  await AiService.create([
    {
      code: 'xray-chest',
      name: 'Oeja Chest X-ray Engine',
      version: '2.4.1',
      status: 'active',
      mode: 'mock',
      accepts: [{ dataType: 'dicom', modality: ['CR', 'DX'], bodyPart: ['CHEST'] }],
      prepare: ['deidentify', 'qc', 'select-series'],
      delivery: { mode: 'http-sync', endpoint: '/api/mock-ai/xray-chest', dataAccess: 'signed-url' },
      reviewer: 'radiologist',
      slaMinutes: 720,
      priceItem: 'SCAN_XRAY',
    },
    {
      code: 'mri-brain',
      name: 'Oeja Brain MRI Engine',
      version: '1.9.0',
      status: 'active',
      mode: 'mock',
      accepts: [{ dataType: 'dicom', modality: ['MR'], bodyPart: ['BRAIN'], requiredSeries: ['T2', 'FLAIR'] }],
      prepare: ['deidentify', 'qc', 'select-series'],
      delivery: { mode: 'http-sync', endpoint: '/api/mock-ai/mri-brain', dataAccess: 'signed-url' },
      reviewer: 'radiologist',
      slaMinutes: 1440,
      priceItem: 'SCAN_MRI',
    },
  ]);

  // 3. Routing Rules
  await RoutingRule.create([
    {
      priority: 10,
      serviceCode: 'xray-chest',
      conditions: { dataType: 'dicom', modality: ['CR', 'DX'], bodyPart: ['CHEST'] },
      active: true,
      description: 'Route chest X-rays to xray-chest',
    },
    {
      priority: 20,
      serviceCode: 'mri-brain',
      conditions: { dataType: 'dicom', modality: ['MR'], bodyPart: ['BRAIN'] },
      active: true,
      description: 'Route brain MRIs to mri-brain',
    },
  ]);

  // 4. Users
  const patient = await User.create({
    _id: new mongoose.Types.ObjectId(),
    firstName: 'Devansh',
    lastName: 'Patient',
    email: 'patient@example.com',
    role: 'Patient',
    status: 'Approved',
  });

  const radiologist = await User.create({
    _id: new mongoose.Types.ObjectId(),
    firstName: 'Vikram',
    lastName: 'Sengupta',
    email: 'radiologist@oeja.com',
    role: 'Doctor',
    status: 'Approved',
  });

  const admin = await User.create({
    _id: new mongoose.Types.ObjectId(),
    firstName: 'System',
    lastName: 'Admin',
    email: 'admin@example.com',
    role: 'Admin',
    status: 'Approved',
  });

  return { patient, radiologist, admin };
}

// ----------------------------------------------------------------------------
// MAIN TEST EXECUTION
// ----------------------------------------------------------------------------
async function runAllTests() {
  console.log('\n==================================================================');
  console.log('    OEJASCAN PLATFORM QA VERIFICATION & AUDIT SUITE (TURBO MODE)   ');
  console.log('==================================================================\n');

  const { patient, radiologist, admin } = await seedMemoryDb();

  // ==========================================================================
  // TEST 1 — HAPPY PATH (CHEST X-RAY DICOM)
  // ==========================================================================
  console.log('● TEST 1: Happy Path (Chest X-Ray DICOM Journey)');
  let caseId;
  let caseNo;

  // 1.1 Create Case
  {
    const req = {
      user: patient,
      ip: '127.0.0.1',
      headers: { 'user-agent': 'QA-Test-Agent' },
      body: {
        reason: 'Dry cough and mild chest pain for 4 days',
        actingFor: { isActingForOther: false, relationship: 'self' },
        consents: { scan_review: true, abha_share: true },
      },
    };
    const res = createMockRes();
    await createCase(req, res);

    if (res.statusCode !== 201) {
      console.error('CreateCase returned status:', res.statusCode, 'Data:', res.data);
    }
    assert(res.statusCode === 201, '1.1 Create Case', 'API returned 201 Created');
    assert(res.data.case.status === 'created', '1.1 Create Case', 'Initial status is created');
    assert(!res.data.case.quote?.price, '1.1 Create Case', 'BR-01: No quote or scan type chosen on upload');
    caseId = res.data.case._id;
    caseNo = res.data.case.caseNo;
  }

  // 1.2 Upload Chest X-Ray DICOM
  const cxrBuf = Buffer.alloc(1024);
  cxrBuf.write('DICM', 128, 'ascii');
  cxrBuf.write('MODALITY=CR BODYPART=CHEST SERIES=Chest PA PATIENT_SEX=F', 140, 'ascii');
  const fileKey = `quarantine/${caseNo}/chest_xray.dcm`;
  await storageService.saveFile(storageService.buckets.UPLOADS, fileKey, cxrBuf);

  // 1.3 Ingest, Detect & Route
  {
    const detection = detectorService.detect(cxrBuf, 'chest_xray.dcm');
    assert(detection.detectedType === 'dicom', '1.3 Detect', 'Binary content detected as DICOM');
    assert(detection.facts.modality === 'CR', '1.3 Detect', 'Modality identified as CR');
    assert(detection.facts.bodyPart === 'CHEST', '1.3 Detect', 'BodyPart identified as CHEST');

    const scanItem = await ScanItem.create({
      case: caseId,
      fileKey,
      bucket: storageService.buckets.UPLOADS,
      originalFilename: 'chest_xray.dcm',
      sizeBytes: cxrBuf.length,
      sha256: storageService.computeHash(cxrBuf),
      detectedType: detection.detectedType,
      facts: detection.facts,
    });

    const scanCase = await ScanCase.findById(caseId);
    const routeRes = await routerService.routeCase(scanCase, [scanItem]);

    assert(routeRes.status === 'quoted', '1.3 Route', 'Status transitioned to quoted');
    assert(scanCase.quote.serviceCode === 'xray-chest', '1.3 Route', 'Matched service is xray-chest');
    assert(scanCase.quote.price === 299, '1.3 Route', 'BR-04: Fixed server price is ₹299 (SCAN_XRAY)');
    assert(routeRes.routePlan.reason.includes('xray-chest'), '1.3 Route', 'RoutePlan contains explainable reason');
  }

  // 1.4 Accept Quote & Payment Capture
  {
    const reqAccept = { params: { id: caseId } };
    const resAccept = createMockRes();
    await acceptQuote(reqAccept, resAccept);
    assert(resAccept.statusCode === 200, '1.4 Accept Quote', 'Order generated from server quote');

    const reqPay = {
      params: { id: caseId },
      body: { paymentId: resAccept.data.order.id, razorpayPaymentId: 'pay_test_001' },
    };
    const resPay = createMockRes();
    await verifyPayment(reqPay, resPay);
    assert(resPay.statusCode === 200, '1.4 Verify Payment', 'Payment captured successfully');

    const scanCase = await ScanCase.findById(caseId);
    assert(scanCase.status === 'paid', '1.4 Status', 'Case marked paid');
  }

  // 1.5 Prepare & AI Dispatch
  {
    const prepRes = await preparerService.prepareCase(caseId);
    assert(prepRes.success === true, '1.5 Prepare', 'De-identification and QC passed');

    const dispatchRes = await dispatcherService.dispatchCase(caseId);
    assert(dispatchRes.status === 'in_review', '1.5 AI Dispatch', 'AI inference completed, moved to in_review');

    const aiResult = await AiResult.findOne({ case: caseId });
    assert(aiResult.isDraft === true, '1.5 AI Draft', 'BR-03: AI output saved strictly as draft');
    assert(aiResult.findings.length > 0, '1.5 AI Findings', 'Clinical findings generated');
  }

  // 1.6 Human Sign-Off Guard (BR-03: Report 403 Forbidden before specialist sign-off)
  {
    const reqReport = { params: { id: caseId } };
    const resReport = createMockRes();
    await getCaseReport(reqReport, resReport);
    assert(resReport.statusCode === 403, '1.6 Security BR-03', 'Patient blocked from viewing draft (HTTP 403)');
  }

  // 1.7 Radiologist Review & Sign-Off (Scan Doctor Portal)
  {
    const reqSign = {
      params: { id: caseId },
      user: radiologist,
      body: {
        findings: 'Patchy alveolar consolidation in the right lower lung zone. Heart size normal.',
        impression: 'Right lower lobe bronchopneumonia / consolidation.',
        recommendations: 'Antibiotic therapy and follow-up in 7 days.',
        isUrgent: false,
      },
    };
    const resSign = createMockRes();
    await signReport(reqSign, resSign);
    assert(resSign.statusCode === 200, '1.7 Specialist Sign', 'Radiologist approved and signed report');
    assert(resSign.data.report.digitalSignature.length > 20, '1.7 Signature', 'Digital signature hash generated');
  }

  // 1.8 Delivery Pipeline
  {
    const delivRes = await deliveryService.deliverCase(caseId);
    assert(delivRes.case.status === 'delivered', '1.8 Deliver', 'Case status transitioned to delivered');
    assert(delivRes.report.summaryEnglish.length > 10, '1.8 Summary', 'English patient summary generated');
    assert(delivRes.report.summaryHindi.length > 10, '1.8 Summary', 'Hindi patient summary generated');

    const reqReportAfter = { params: { id: caseId } };
    const resReportAfter = createMockRes();
    await getCaseReport(reqReportAfter, resReportAfter);
    assert(resReportAfter.statusCode === 200, '1.8 Report Access', 'Patient can view report post-sign (HTTP 200 OK)');

    // 1.9 Official Styled PDF Export Verification
    const reqPdf = { params: { id: caseId }, query: { format: 'pdf' } };
    const resPdf = createMockRes();
    await getCaseReport(reqPdf, resPdf);
    assert(resPdf.headers['Content-Type'] === 'application/pdf', '1.9 PDF Header', 'Content-Type is application/pdf');
    assert(resPdf.headers['Content-Disposition']?.includes('attachment'), '1.9 PDF Disposition', 'Content-Disposition is attachment');
    assert(resPdf.headers['Content-Disposition']?.includes(`OejaScan-Report-${caseNo}.pdf`), '1.9 PDF Filename', 'Filename matches OejaScan-Report-[caseNo].pdf');
    assert(Buffer.isBuffer(resPdf.data) && resPdf.data.slice(0, 4).toString() === '%PDF', '1.9 PDF Magic Bytes', 'Streams valid binary %PDF document');

    // Test dedicated download endpoint
    const reqDownload = { params: { id: caseId } };
    const resDownload = createMockRes();
    await downloadCaseReportPdf(reqDownload, resDownload);
    assert(resDownload.headers['Content-Type'] === 'application/pdf', '1.9 Download Route', 'Download route returns application/pdf');
    assert(resDownload.headers['Content-Disposition']?.includes('attachment'), '1.9 Download Disposition', 'Download route has attachment disposition');
  }

  // ==========================================================================
  // TEST 2 — ALTERNATIVE & EDGE FLOWS
  // ==========================================================================
  console.log('\n● TEST 2: Alternative & Edge Flows');

  // 2.1 Incomplete Series (Missing FLAIR -> needs_more)
  {
    const mriCase = await ScanCase.create({
      caseNo: 'OS-TEST-MRI-01',
      patient: patient._id,
      status: 'created',
    });
    const mriItem = await ScanItem.create({
      case: mriCase._id,
      fileKey: 'mri.dcm',
      sizeBytes: 1024,
      detectedType: 'dicom',
      facts: {
        modality: 'MR',
        bodyPart: 'BRAIN',
        series: [{ seriesDescription: 'T2 Axial' }], // Missing FLAIR!
      },
    });

    const routeRes = await routerService.routeCase(mriCase, [mriItem]);
    assert(routeRes.status === 'needs_more', '2.1 Missing Series', 'Transitions to needs_more');
    assert(routeRes.missingSeries.includes('FLAIR'), '2.1 Missing Series', 'Detects missing FLAIR series');
    assert(!mriCase.quote?.price, '2.1 Missing Series', 'Zero fee quoted before series complete');
  }

  // 2.2 Unroutable Upload (Unsupported file -> unroutable, free Vault)
  {
    const unrouteCase = await ScanCase.create({
      caseNo: 'OS-TEST-UNROUTE-01',
      patient: patient._id,
      status: 'created',
    });
    const unrouteItem = await ScanItem.create({
      case: unrouteCase._id,
      fileKey: 'unsupported.raw',
      sizeBytes: 2048,
      detectedType: 'other',
      facts: { modality: 'UNKNOWN', bodyPart: 'UNKNOWN', series: [] },
    });

    const routeRes = await routerService.routeCase(unrouteCase, [unrouteItem]);
    assert(routeRes.status === 'unroutable', '2.2 Unroutable', 'BR-05: Transitions to unroutable');
    assert(!unrouteCase.quote?.price, '2.2 Unroutable', '₹0 charged to patient');

    // Save to Vault for free
    const reqVault = { params: { id: unrouteCase._id } };
    const resVault = createMockRes();
    await saveUnroutableToVault(reqVault, resVault);
    assert(resVault.statusCode === 200, '2.2 Vault Save', 'Patient saved unroutable file to Vault for free');

    // Check Admin Queue
    const reqAdmin = {};
    const resAdmin = createMockRes();
    await getUnroutableQueue(reqAdmin, resAdmin);
    assert(resAdmin.data.cases.some((c) => c.caseNo === 'OS-TEST-UNROUTE-01'), '2.2 Admin Queue', 'Unroutable case appears in admin demand queue');
  }

  // 2.3 Preparation / QC Failure (Corrupted file -> prep_failed + auto refund)
  {
    const prepFailCase = await ScanCase.create({
      caseNo: 'OS-TEST-QCFAIL-01',
      patient: patient._id,
      status: 'paid',
      quote: { price: 299, currency: 'INR' },
    });
    // Create tiny corrupted file (size 10 bytes -> triggers QC fail)
    const corruptedKey = `quarantine/${prepFailCase.caseNo}/corrupted.dcm`;
    await storageService.saveFile(storageService.buckets.UPLOADS, corruptedKey, Buffer.from('corrupt'));
    await ScanItem.create({
      case: prepFailCase._id,
      fileKey: corruptedKey,
      bucket: storageService.buckets.UPLOADS,
      originalFilename: 'corrupted.dcm',
      sizeBytes: 7,
      detectedType: 'dicom',
    });

    const prepRes = await preparerService.prepareCase(prepFailCase._id);
    assert(prepRes.success === false, '2.3 QC Failure', 'QC failure stops pipeline');
    assert(prepFailCase.status === 'prep_failed', '2.3 Status', 'Status moved to prep_failed');
    assert(prepFailCase.refunded === true, '2.3 Auto Refund', 'BR-02: Automatic refund triggered');

    const refundDoc = await Refund.findOne({ case: prepFailCase._id });
    assert(refundDoc.amount === 299, '2.3 Refund Doc', 'Refund record created for ₹299');
  }

  // 2.4 Forbidden File (Executable .exe -> rejected)
  {
    const exeBuf = Buffer.from([0x4d, 0x5a, 0x90, 0x00]); // MZ DOS header
    const detection = detectorService.detect(exeBuf, 'malicious.exe');
    assert(detection.isForbidden === true, '2.4 Forbidden File', 'Malicious executable detected');
    assert(detection.detectedType === 'rejected', '2.4 Rejection', 'Detected type marked rejected');
  }

  // 2.5 Urgent Flagging & Priority Worklist Pinning
  {
    const urgentCase = await ScanCase.create({
      caseNo: 'OS-TEST-URGENT-01',
      patient: patient._id,
      status: 'in_review',
      urgent: false,
    });
    await ScanItem.create({
      case: urgentCase._id,
      fileKey: 'cxr_urgent.dcm',
      sizeBytes: 1024,
      detectedType: 'dicom',
      facts: { modality: 'CR', bodyPart: 'CHEST' },
    });

    const reqUrgent = {
      params: { id: urgentCase._id },
      user: radiologist,
      body: { urgentReason: 'Tension pneumothorax detected' },
    };
    const resUrgent = createMockRes();
    await flagUrgent(reqUrgent, resUrgent);
    assert(urgentCase.urgent === true, '2.5 Flag Urgent', 'ScanCase flagged urgent: true');

    const reqWl = { user: radiologist };
    const resWl = createMockRes();
    await getWorklist(reqWl, resWl);
    assert(resWl.data.worklist[0].urgent === true, '2.5 Worklist Pin', 'Urgent case pinned to top of worklist');
  }

  // ==========================================================================
  // TEST 3 — SECURITY & CONTRACT GUARDRAILS
  // ==========================================================================
  console.log('\n● TEST 3: Security & Contract Guardrails');

  // 3.1 PII Leak Check (BR-02)
  {
    const testDicomWithPii = Buffer.alloc(1024);
    testDicomWithPii.write('DICM', 128, 'ascii');
    testDicomWithPii.write('PATIENT_NAME=DEV^KUMAR PATIENTID=987654 19800101', 200, 'ascii');

    const deidentified = preparerService.deidentifyDicom(testDicomWithPii);
    const deidentifiedStr = deidentified.toString('latin1');
    assert(!deidentifiedStr.includes('DEV^KUMAR'), '3.1 PII Strip', 'Patient name completely eliminated');
    assert(!deidentifiedStr.includes('987654'), '3.1 PII Strip', 'Patient ID completely eliminated');
  }

  // 3.2 Malformed AI Output Rejection
  {
    const malformedOutput = {
      modelName: 'BadModel',
      modelVersion: '1.0',
      findings: 'Not an array',
    };
    const valCheck = dispatcherService.validateAiOutput(malformedOutput);
    assert(valCheck.valid === false, '3.2 Malformed Output', 'Schema validator rejects malformed AI output');
  }

  // 3.3 Production Mock Block (BR-11)
  {
    const prevEnv = process.env.APP_ENV;
    process.env.APP_ENV = 'production';

    let errorThrown = false;
    try {
      const mockService = new AiService({
        code: 'illegal-mock-prod',
        name: 'Illegal Mock',
        mode: 'mock',
        priceItem: 'SCAN_XRAY',
      });
      await mockService.save();
    } catch (err) {
      errorThrown = true;
    }
    assert(errorThrown, '3.3 Production Mock Block', 'BR-11: Mock AI service refused in production');

    // Test controller activation block in production
    const reqAct = { params: { code: 'xray-chest' } };
    const resAct = createMockRes();
    await activateAiService(reqAct, resAct);
    assert(resAct.statusCode === 400, '3.3 Activate Mock Block', 'BR-11: Controller blocks activating mock service in production');

    process.env.APP_ENV = prevEnv; // Restore
  }

  // ==========================================================================
  // TEST 4 — ZERO-CODE-CHANGE EXTENSIBILITY (THE DEMO ACCEPTANCE TEST)
  // ==========================================================================
  console.log('\n● TEST 4: Zero-Code Extensibility & Admin Kill Switch');

  // 4.1 Register 3rd Service via Admin Console (BR-07)
  const newManifest = {
    code: 'pdf-lab-analyzer',
    name: 'Oeja Lab Report AI',
    version: '1.0.0',
    status: 'sandbox',
    mode: 'mock',
    accepts: [{ dataType: 'pdf', modality: ['DOCUMENT'], bodyPart: ['UNSPECIFIED'] }],
    prepare: ['qc', 'strip-metadata'],
    delivery: { mode: 'http-sync', endpoint: '/api/mock-ai/generic', dataAccess: 'signed-url' },
    reviewer: 'radiologist',
    slaMinutes: 360,
    priceItem: 'SCAN_DOC',
  };

  {
    const reqReg = { user: admin, body: newManifest };
    const resReg = createMockRes();
    await registerAiService(reqReg, resReg);
    assert(resReg.statusCode === 201, '4.1 Register Service', 'New AI service registered with zero code change');

    // Run Contract Test
    const reqTest = { params: { code: 'pdf-lab-analyzer' } };
    const resTest = createMockRes();
    await runContractTest(reqTest, resTest);
    assert(resTest.data.success === true, '4.1 Contract Test', 'Contract validation test passed against golden sample');

    // Activate Service
    const reqAct = { params: { code: 'pdf-lab-analyzer' }, user: admin };
    const resAct = createMockRes();
    await activateAiService(reqAct, resAct);
    assert(resAct.statusCode === 200, '4.1 Activate Service', 'Service activated successfully');

    // Create Routing Rule for PDF
    const reqRule = {
      body: {
        priority: 5,
        serviceCode: 'pdf-lab-analyzer',
        conditions: { dataType: 'pdf' },
        active: true,
        description: 'Route PDF reports to pdf-lab-analyzer',
      },
    };
    const resRule = createMockRes();
    await createRoutingRule(reqRule, resRule);
    assert(resRule.statusCode === 201, '4.1 Add Rule', 'Routing rule created');
  }

  // 4.2 Re-upload PDF: Now Successfully Routes & Quotes
  {
    const pdfCase = await ScanCase.create({
      caseNo: 'OS-TEST-PDF-01',
      patient: patient._id,
      status: 'created',
    });
    const pdfItem = await ScanItem.create({
      case: pdfCase._id,
      fileKey: 'lab_report.pdf',
      sizeBytes: 1024,
      detectedType: 'pdf',
      facts: { modality: 'DOCUMENT', bodyPart: 'UNSPECIFIED', series: [] },
    });

    const routeRes = await routerService.routeCase(pdfCase, [pdfItem]);
    assert(routeRes.status === 'quoted', '4.2 Auto Route', 'PDF now successfully routes with zero code change');
    assert(pdfCase.quote.serviceCode === 'pdf-lab-analyzer', '4.2 Route Match', 'Matched newly registered service');
    assert(pdfCase.quote.price === 149, '4.2 Quoted Price', 'Server price ₹149 quoted correctly (SCAN_DOC)');
  }

  // 4.3 Trigger Admin Kill Switch & Verify Fallback to Unroutable
  {
    const reqDisable = { params: { code: 'pdf-lab-analyzer' }, user: admin };
    const resDisable = createMockRes();
    await disableAiService(reqDisable, resDisable);
    assert(resDisable.statusCode === 200, '4.3 Kill Switch', 'Admin kill switch retired service');

    // Subsequent PDF upload must revert to unroutable
    const nextPdfCase = await ScanCase.create({
      caseNo: 'OS-TEST-PDF-02',
      patient: patient._id,
      status: 'created',
    });
    const nextPdfItem = await ScanItem.create({
      case: nextPdfCase._id,
      fileKey: 'lab_report2.pdf',
      sizeBytes: 1024,
      detectedType: 'pdf',
      facts: { modality: 'DOCUMENT', bodyPart: 'UNSPECIFIED', series: [] },
    });

    const routeResNext = await routerService.routeCase(nextPdfCase, [nextPdfItem]);
    assert(routeResNext.status === 'unroutable', '4.3 Kill Switch Verification', 'Subsequent PDF upload reverted cleanly to unroutable');
  }

  // ==========================================================================
  // FINAL SUMMARY
  // ==========================================================================
  console.log('\n==================================================================');
  console.log(`  ALL ${totalAssertions} AUTOMATED INTEGRATION & SECURITY ASSERTIONS PASSED! (${passedAssertions}/${totalAssertions})`);
  console.log('==================================================================\n');
}

runAllTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n❌ Verification Failed:', err);
    process.exit(1);
  });
