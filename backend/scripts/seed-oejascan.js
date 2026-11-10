/**
 * seed-oejascan.js
 * Seeds default AI services, routing rules, price items, and sample mock data
 * required for the 11-step OejaScan demo journey.
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import PriceItem from '../models/PriceItem.js';
import User from '../models/User.js';
import Doctor from '../models/Doctor.js';

dotenv.config();

export const seedOejaScanData = async () => {
  console.log('--- Starting OejaScan Seeder ---');

  // 1. Seed Price Items (BR-04: Server-side pricing)
  const priceItems = [
    {
      code: 'SCAN_XRAY',
      title: 'Digital Chest X-Ray Consultation',
      amount: 299,
      currency: 'INR',
      modality: 'CR/DX',
      description: 'AI-assisted chest radiography with specialist radiologist report',
    },
    {
      code: 'SCAN_CT',
      title: 'High-Resolution CT Scan Consultation',
      amount: 999,
      currency: 'INR',
      modality: 'CT',
      description: 'Cross-sectional computed tomography evaluation with radiologist verification',
    },
    {
      code: 'SCAN_MRI',
      title: 'Magnetic Resonance Imaging (MRI) Consultation',
      amount: 1199,
      currency: 'INR',
      modality: 'MR',
      description: 'Multi-parametric brain/spine MRI consultation with specialist sign-off',
    },
    {
      code: 'SCAN_DOC',
      title: 'General Medical Document Analysis',
      amount: 149,
      currency: 'INR',
      modality: 'DOCUMENT',
      description: 'Document extraction and structured medical consultation',
    },
  ];

  for (const item of priceItems) {
    await PriceItem.findOneAndUpdate({ code: item.code }, item, { upsert: true, new: true });
  }
  console.log(`[Seed] PriceItems ensured (${priceItems.length} tiers)`);

  // 2. Seed AI Services (Registry)
  const aiServices = [
    {
      code: 'xray-chest',
      name: 'Oeja Chest X-ray Engine',
      version: '2.4.1',
      status: 'active',
      mode: 'mock',
      accepts: [
        {
          dataType: 'dicom',
          modality: ['CR', 'DX'],
          bodyPart: ['CHEST'],
          maxFiles: 4,
          maxSizeMB: 500,
        },
      ],
      prepare: ['deidentify', 'qc', 'select-series'],
      delivery: {
        mode: 'http-sync',
        endpoint: '/api/mock-ai/xray-chest',
        dataAccess: 'signed-url',
      },
      reviewer: 'radiologist',
      slaMinutes: 720, // 12 hours
      priceItem: 'SCAN_XRAY',
      consents: ['scan_review'],
      region: 'IN',
      owner: 'Oeja Radiomics Lab',
      health: {
        status: 'healthy',
        lastCheckedAt: new Date(),
        latencyMs: 1420,
      },
    },
    {
      code: 'mri-brain',
      name: 'Oeja Brain MRI Engine',
      version: '1.9.0',
      status: 'active',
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
      delivery: {
        mode: 'http-sync',
        endpoint: '/api/mock-ai/mri-brain',
        dataAccess: 'signed-url',
      },
      reviewer: 'radiologist',
      slaMinutes: 1440, // 24 hours
      priceItem: 'SCAN_MRI',
      consents: ['scan_review'],
      region: 'IN',
      owner: 'Oeja NeuroAI Lab',
      health: {
        status: 'healthy',
        lastCheckedAt: new Date(),
        latencyMs: 2310,
      },
    },
  ];

  for (const s of aiServices) {
    await AiService.findOneAndUpdate({ code: s.code }, s, { upsert: true, new: true });
  }
  console.log(`[Seed] AiServices registered (${aiServices.length} models)`);

  // 3. Seed Routing Rules
  const routingRules = [
    {
      priority: 10,
      serviceCode: 'xray-chest',
      conditions: {
        dataType: 'dicom',
        modality: ['CR', 'DX'],
        bodyPart: ['CHEST'],
      },
      active: true,
      description: 'Route all Chest X-Ray studies to Oeja Chest CXR model',
    },
    {
      priority: 20,
      serviceCode: 'mri-brain',
      conditions: {
        dataType: 'dicom',
        modality: ['MR'],
        bodyPart: ['BRAIN'],
      },
      active: true,
      description: 'Route Brain MRI studies with T2 and FLAIR to Oeja Neuro MR model',
    },
  ];

  for (const r of routingRules) {
    await RoutingRule.findOneAndUpdate(
      { serviceCode: r.serviceCode, priority: r.priority },
      r,
      { upsert: true, new: true }
    );
  }
  console.log(`[Seed] Routing rules active (${routingRules.length} rules)`);

  // 4. Ensure a Radiologist user exists for /radiology portal
  const radiologistEmail = 'radiologist@oeja.com';
  let radUser = await User.findOne({ email: radiologistEmail });
  if (!radUser) {
    radUser = new User({
      firstName: 'Vikram',
      lastName: 'Sengupta',
      email: radiologistEmail,
      password: 'Password123!',
      role: 'Doctor',
      phone: '+91 9876543210',
      gender: 'Male',
      status: 'Approved',
      isActive: true,
    });
    await radUser.save();

    await Doctor.create({
      user: radUser._id,
      specialization: 'Consultant Radiologist',
      medicalRegistrationNumber: 'MCI-RAD-48921',
      designation: 'Senior Radiologist & Diagnostic Imaging Lead',
      clinicName: 'Oeja SwasthSetu Teleradiology Center',
      clinicAddress: 'B-Block Medical City, New Delhi',
      experienceYears: 14,
      qualifications: [{ degree: 'MD', institution: 'AIIMS New Delhi', yearCompleted: 2012 }],
    });
    console.log('[Seed] Demo radiologist account Vikram Sengupta created (radiologist@oeja.com / Password123!)');
  }

  // Ensure demo patient user exists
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
    console.log('[Seed] Demo patient account created (patient@example.com / password123)');
  }

  // Ensure demo admin user exists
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
      isActive: true,
    });
    await adminUser.save();
    console.log('[Seed] Demo admin account created (admin@example.com / password123)');
  }

  // 5. Generate sample DICOM demo files on disk
  generateDemoFiles();

  console.log('--- OejaScan Seeding Completed Successfully ---');
};

/**
 * Generate binary demo sample files that trigger exact detection rules
 */
function generateDemoFiles() {
  const demoDir = path.resolve('./storage/demo-samples');
  if (!fs.existsSync(demoDir)) {
    fs.mkdirSync(demoDir, { recursive: true });
  }

  // 1. Sample Chest X-Ray DICOM
  const cxrBuffer = Buffer.alloc(1024);
  cxrBuffer.write('DICM', 128, 'ascii'); // standard DICM magic offset
  cxrBuffer.write('MODALITY=CR BODYPART=CHEST SERIES=Chest PA View PATIENT_SEX=F AGE=045Y', 140, 'ascii');
  fs.writeFileSync(path.join(demoDir, 'sample_chest_xray.dcm'), cxrBuffer);

  // 2. Complete Brain MRI DICOM (Contains T2 and FLAIR)
  const mriCompleteBuffer = Buffer.alloc(1024);
  mriCompleteBuffer.write('DICM', 128, 'ascii');
  mriCompleteBuffer.write('MODALITY=MR BODYPART=BRAIN T2 FLAIR AXIAL BRAIN PATIENT_SEX=M AGE=052Y', 140, 'ascii');
  fs.writeFileSync(path.join(demoDir, 'sample_brain_mri_complete.dcm'), mriCompleteBuffer);

  // 3. Incomplete Brain MRI DICOM (Contains T2 only, missing FLAIR)
  const mriIncompleteBuffer = Buffer.alloc(1024);
  mriIncompleteBuffer.write('DICM', 128, 'ascii');
  mriIncompleteBuffer.write('MODALITY=MR BODYPART=BRAIN T2 AXIAL BRAIN ONLY PATIENT_SEX=M AGE=038Y', 140, 'ascii');
  fs.writeFileSync(path.join(demoDir, 'sample_brain_mri_incomplete.dcm'), mriIncompleteBuffer);

  // 4. Unsupported PDF File (For demonstrating unroutable path)
  const samplePdf = Buffer.from('%PDF-1.4\n% OejaSwasthSetu Demo Medical Document\nGeneral Blood Routine Report\n%%EOF');
  fs.writeFileSync(path.join(demoDir, 'sample_unsupported_document.pdf'), samplePdf);

  // Also mirror into frontend/public/demo-samples for instant browser-based 1-click loading!
  const feDemoDir = path.resolve('../frontend/public/demo-samples');
  if (!fs.existsSync(feDemoDir)) {
    fs.mkdirSync(feDemoDir, { recursive: true });
  }
  fs.copyFileSync(path.join(demoDir, 'sample_chest_xray.dcm'), path.join(feDemoDir, 'sample_chest_xray.dcm'));
  fs.copyFileSync(path.join(demoDir, 'sample_brain_mri_complete.dcm'), path.join(feDemoDir, 'sample_brain_mri_complete.dcm'));
  fs.copyFileSync(path.join(demoDir, 'sample_brain_mri_incomplete.dcm'), path.join(feDemoDir, 'sample_brain_mri_incomplete.dcm'));
  fs.copyFileSync(path.join(demoDir, 'sample_unsupported_document.pdf'), path.join(feDemoDir, 'sample_unsupported_document.pdf'));
}

// Direct execution guard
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
