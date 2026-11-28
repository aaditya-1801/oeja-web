/**
 * seed-oejascan.js
 * Seeds OejaScan Build Plan configuration, bilingual DPDP consent policies,
 * verified Partner Radiologist & Clinical Lead profile, demo Researcher user,
 * legacy price/AI items, and sample test DICOMs.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import PriceItem from '../models/PriceItem.js';
import RadiologistProfile from '../models/RadiologistProfile.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';
import { getActiveScanConfig, ensureConsentPolicies } from '../services/scanConfig.service.js';

dotenv.config();

export const seedOejaScanData = async () => {
  console.log('--- Starting OejaScan Blueprint Seeder ---');

  // 1. Ensure configurable ScanConfig & versioned bilingual DPDP Consent Policies
  await getActiveScanConfig();
  const policies = await ensureConsentPolicies();
  console.log(`[Seed] ScanConfig & DPDP Consent Policies ensured (${policies.length} bilingual policies)`);

  // 2. Seed Price Items (aligned to approved Build Plan defaults: ₹299 X-Ray, ₹999 CT, ₹1,199 MRI)
  const priceItems = [
    {
      code: 'SCAN_XRAY',
      title: 'Chest X-Ray Second Opinion (24h)',
      amount: 299,
      currency: 'INR',
      modality: 'CR/DX',
      description: 'Blind-first partner radiologist second-opinion report with centre comparison',
    },
    {
      code: 'SCAN_CT',
      title: 'CT Scan Second Opinion (24h)',
      amount: 999,
      currency: 'INR',
      modality: 'CT',
      description: 'Cross-sectional CT second opinion with blind read & centre report comparison',
    },
    {
      code: 'SCAN_MRI',
      title: 'MRI Second Opinion (24h)',
      amount: 1199,
      currency: 'INR',
      modality: 'MR',
      description: 'Multi-planar MRI second opinion with blind read & centre report comparison',
    },
    {
      code: 'SCAN_DOC',
      title: 'General Medical Document Analysis',
      amount: 149,
      currency: 'INR',
      modality: 'DOCUMENT',
      description: 'Legacy AI registry tier',
    },
  ];

  for (const item of priceItems) {
    await PriceItem.findOneAndUpdate({ code: item.code }, item, { upsert: true, new: true });
  }
  console.log(`[Seed] PriceItems ensured (${priceItems.length} tiers)`);

  // 3. Seed Legacy/Future-AI Registry (isolated from Build Plan clinical flow)
  const aiServices = [
    {
      code: 'xray-chest',
      name: 'Oeja Chest X-ray Engine (Future AI)',
      version: '2.4.1',
      status: 'sandbox',
      mode: 'mock',
      accepts: [{ dataType: 'dicom', modality: ['CR', 'DX'], bodyPart: ['CHEST'], maxFiles: 4, maxSizeMB: 500 }],
      prepare: ['deidentify', 'qc', 'select-series'],
      delivery: { mode: 'http-sync', endpoint: '/api/mock-ai/xray-chest', dataAccess: 'signed-url' },
      reviewer: 'radiologist',
      slaMinutes: 1440,
      priceItem: 'SCAN_XRAY',
      consents: ['second_opinion'],
      region: 'IN',
      owner: 'Oeja Radiomics Lab',
      health: { status: 'healthy', lastCheckedAt: new Date(), latencyMs: 1420 },
    },
    {
      code: 'mri-brain',
      name: 'Oeja Brain MRI Engine (Future AI)',
      version: '1.9.0',
      status: 'sandbox',
      mode: 'mock',
      accepts: [
        {
          dataType: 'dicom',
          modality: ['MR'],
          bodyPart: ['BRAIN'],
          requiredSeries: ['T2', 'FLAIR'],
          maxFiles: 10,
          maxSizeMB: 800,
        },
      ],
      prepare: ['deidentify', 'qc', 'select-series'],
      delivery: { mode: 'http-sync', endpoint: '/api/mock-ai/mri-brain', dataAccess: 'signed-url' },
      reviewer: 'radiologist',
      slaMinutes: 1440,
      priceItem: 'SCAN_MRI',
      consents: ['second_opinion'],
      region: 'IN',
      owner: 'Oeja NeuroAI Lab',
      health: { status: 'healthy', lastCheckedAt: new Date(), latencyMs: 2310 },
    },
  ];

  for (const s of aiServices) {
    await AiService.findOneAndUpdate({ code: s.code }, s, { upsert: true, new: true });
  }

  const routingRules = [
    {
      priority: 10,
      serviceCode: 'xray-chest',
      conditions: { dataType: 'dicom', modality: ['CR', 'DX'], bodyPart: ['CHEST'] },
      active: true,
      description: 'Legacy AI rule for Chest X-Ray',
    },
    {
      priority: 20,
      serviceCode: 'mri-brain',
      conditions: { dataType: 'dicom', modality: ['MR'], bodyPart: ['BRAIN'] },
      active: true,
      description: 'Legacy AI rule for Brain MRI',
    },
  ];

  for (const r of routingRules) {
    await RoutingRule.findOneAndUpdate({ serviceCode: r.serviceCode, priority: r.priority }, r, {
      upsert: true,
      new: true,
    });
  }

  // 4. Verified Partner Radiologist & Clinical Lead account
  const radiologistEmail = 'radiologist@oeja.com';
  let radUser = await User.findOne({ email: radiologistEmail });
  if (!radUser) {
    radUser = new User({
      firstName: 'Vikram',
      lastName: 'Sengupta',
      email: radiologistEmail,
      password: 'Password123!',
      role: 'Doctor',
      phone: '+919876543215',
      gender: 'Male',
      status: 'Approved',
      isActive: true,
    });
    await radUser.save();

    await Doctor.create({
      user: radUser._id,
      specialization: 'Consultant Radiologist',
      medicalRegistrationNumber: 'DMC-RAD-48921',
      designation: 'Senior Radiologist & Clinical Lead',
      clinicName: 'Oeja SwasthSetu Partner Teleradiology',
      clinicAddress: 'South Delhi, New Delhi',
      experienceYears: 14,
      qualifications: [{ degree: 'MD', institution: 'AIIMS New Delhi', yearCompleted: 2012 }],
    });
  }

  await RadiologistProfile.findOneAndUpdate(
    { user: radUser._id },
    {
      user: radUser._id,
      qualification: 'MD Radiodiagnosis',
      nmcRegistrationNumber: 'DMC-RAD-48921',
      stateMedicalCouncil: 'Delhi Medical Council',
      abdmHprId: 'vikram.sengupta@hpr.abdm',
      partnerOrgName: 'Oeja Partner Teleradiology Network',
      modalitiesApproved: ['CR', 'DX', 'CT', 'MR'],
      verificationStatus: 'verified',
      isClinicalLead: true,
      isAvailable: true,
      calibrationCompleted: true,
    },
    { upsert: true, new: true }
  );

  // 5. Demo Researcher user (Strictly Copy 3 only!)
  let researcherUser = await User.findOne({ email: 'researcher@oeja.com' });
  if (!researcherUser) {
    researcherUser = new User({
      firstName: 'Ananya',
      lastName: 'Mehta',
      email: 'researcher@oeja.com',
      password: 'Password123!',
      role: 'Researcher',
      phone: '+919876543219',
      gender: 'Female',
      status: 'Approved',
      isActive: true,
    });
    await researcherUser.save();
    console.log('[Seed] Demo Researcher account created (researcher@oeja.com / Password123!)');
  }

  // 6. Demo Patient & Admin accounts
  let patientUser = await User.findOne({ email: 'patient@example.com' });
  if (!patientUser) {
    patientUser = new User({
      firstName: 'John',
      lastName: 'Doe',
      email: 'patient@example.com',
      password: 'password123',
      role: 'Patient',
      phone: '+919876543212',
      status: 'Approved',
      gender: 'Male',
      isActive: true,
    });
    await patientUser.save();
  }

  let adminUser = await User.findOne({ email: 'admin@example.com' });
  if (!adminUser) {
    adminUser = new User({
      firstName: 'System',
      lastName: 'Admin',
      email: 'admin@example.com',
      password: 'password123',
      role: 'Admin',
      phone: '+919876543210',
      status: 'Approved',
      gender: 'Other',
      isActive: true,
    });
    await adminUser.save();
  }

  generateDemoFiles();
  console.log('--- OejaScan Blueprint Seeding Completed Successfully ---');
};

function generateDemoFiles() {
  const demoDir = path.resolve('./storage/demo-samples');
  if (!fs.existsSync(demoDir)) fs.mkdirSync(demoDir, { recursive: true });

  const cxrBuffer = Buffer.alloc(1024);
  cxrBuffer.write('DICM', 128, 'ascii');
  cxrBuffer.write(
    'MODALITY=CR BODYPART=CHEST SERIES=Chest PA View PATIENT_SEX=M AGE=045Y STUDY_DATE=20261015 INSTITUTION_NAME=SouthDelhiImaging',
    140,
    'ascii'
  );
  fs.writeFileSync(path.join(demoDir, 'sample_chest_xray.dcm'), cxrBuffer);

  const mriCompleteBuffer = Buffer.alloc(1024);
  mriCompleteBuffer.write('DICM', 128, 'ascii');
  mriCompleteBuffer.write(
    'MODALITY=MR BODYPART=BRAIN T2 FLAIR AXIAL BRAIN PATIENT_SEX=M AGE=052Y STUDY_DATE=20261016 PRIVATE_TAG=VendorSecret123',
    140,
    'ascii'
  );
  fs.writeFileSync(path.join(demoDir, 'sample_brain_mri_complete.dcm'), mriCompleteBuffer);

  const mriIncompleteBuffer = Buffer.alloc(1024);
  mriIncompleteBuffer.write('DICM', 128, 'ascii');
  mriIncompleteBuffer.write('MODALITY=MR BODYPART=BRAIN T2 AXIAL BRAIN ONLY PATIENT_SEX=M AGE=038Y', 140, 'ascii');
  fs.writeFileSync(path.join(demoDir, 'sample_brain_mri_incomplete.dcm'), mriIncompleteBuffer);

  const samplePdf = Buffer.from('%PDF-1.4\n% OejaSwasthSetu Demo Diagnostic Centre Report\nImpression: Mild right lower lobe haze.\n%%EOF');
  fs.writeFileSync(path.join(demoDir, 'sample_unsupported_document.pdf'), samplePdf);

  const feDemoDir = path.resolve('../frontend/public/demo-samples');
  if (fs.existsSync(feDemoDir)) {
    fs.copyFileSync(path.join(demoDir, 'sample_chest_xray.dcm'), path.join(feDemoDir, 'sample_chest_xray.dcm'));
    fs.copyFileSync(path.join(demoDir, 'sample_brain_mri_complete.dcm'), path.join(feDemoDir, 'sample_brain_mri_complete.dcm'));
    fs.copyFileSync(path.join(demoDir, 'sample_brain_mri_incomplete.dcm'), path.join(feDemoDir, 'sample_brain_mri_incomplete.dcm'));
    fs.copyFileSync(path.join(demoDir, 'sample_unsupported_document.pdf'), path.join(feDemoDir, 'sample_unsupported_document.pdf'));
  }
}

if (process.argv[1]?.includes('seed-oejascan')) {
  mongoose
    .connect(process.env.MONGO_URI || 'mongodb://localhost:27017/oejaswasthsetu')
    .then(async () => {
      await seedOejaScanData();
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seeding error:', err);
      process.exit(1);
    });
}

export default seedOejaScanData;
