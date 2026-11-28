import mongoose from 'mongoose';
import { OEJA_SCAN_ITEM_ROLES } from '../constants/oejaScan.js';

const scanItemSchema = new mongoose.Schema(
  {
    case: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ScanCase',
      required: true,
      index: true,
    },
    itemRole: {
      type: String,
      enum: OEJA_SCAN_ITEM_ROLES,
      default: 'scan_dicom',
      index: true,
    },
    // Copy 1 (Clinical): original file pointer (kept in clinical bucket)
    fileKey: {
      type: String,
      required: true,
    },
    bucket: {
      type: String,
      default: 'clinical',
    },
    originalFilename: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
    },
    sha256: {
      type: String,
      index: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    detectedType: {
      type: String,
      enum: ['dicom', 'image', 'pdf', 'other', 'rejected'],
      default: 'other',
      index: true,
    },
    facts: {
      modality: { type: String }, // e.g. 'CR', 'DX', 'MR', 'CT'
      bodyPart: { type: String }, // e.g. 'CHEST', 'BRAIN', 'ABDOMEN'
      series: [
        {
          seriesInstanceUid: String,
          seriesDescription: String,
          numberOfInstances: Number,
          modality: String,
        },
      ],
      tagsSummary: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
      },
      fileCount: { type: Number, default: 1 },
      ageBand: { type: String },
      sex: { type: String },
      ageYears: { type: Number },
      studyDate: { type: String },
    },
    // Step 4: Safety & Virus Scan
    safety: {
      virusScanPassed: { type: Boolean, default: true },
      virusThreatName: { type: String, default: '' },
      dciodvfyStatus: { type: String, enum: ['passed', 'warning', 'failed', 'skipped'], default: 'skipped' },
      pcpndtBlocked: { type: Boolean, default: false },
      checkedAt: { type: Date },
    },
    scanResult: {
      type: mongoose.Schema.Types.Mixed,
    },
    qc: {
      passed: { type: Boolean, default: true },
      score: { type: Number, default: 1.0 },
      issues: [String],
      checkedAt: Date,
    },
    // Step 5 & 6: Three isolated copies
    clinicalCopy: {
      bucket: { type: String, default: 'clinical' },
      fileKey: { type: String },
      sha256: { type: String },
      region: { type: String, default: 'ap-south-1' },
      storedAt: { type: Date },
    },
    radiologistCopy: {
      created: { type: Boolean, default: false },
      bucket: { type: String, default: 'radiologist' },
      fileKey: { type: String },
      sha256: { type: String },
      oejaCode: { type: String },
      orthancId: { type: String },
      burntInRedacted: { type: Boolean, default: false },
      lrMarkersPreserved: { type: Boolean, default: true },
      uidsReplaced: { type: Boolean, default: false },
      leakCheckPassed: { type: Boolean, default: false },
      leakFindings: [{ type: String }],
      processedAt: { type: Date },
      deleteAt: { type: Date },
      deletedAt: { type: Date },
    },
    researchCopy: {
      created: { type: Boolean, default: false },
      bucket: { type: String, default: 'research' },
      fileKey: { type: String },
      sha256: { type: String },
      researchCode: { type: String },
      dateShifted: { type: Boolean, default: false },
      privateTagsDropped: { type: Boolean, default: false },
      ageClampedOver89: { type: Boolean, default: false },
      burntInRedacted: { type: Boolean, default: false },
      faceRemovedHeadScan: { type: Boolean, default: false },
      faceRemovalTool: { type: String, default: 'quickshear-adapter' },
      leakCheckPassed: { type: Boolean, default: false },
      leakFindings: [{ type: String }],
      processedAt: { type: Date },
      deletedAt: { type: Date },
    },
    // Legacy field kept in sync with radiologistCopy for backward compatibility
    deidentified: {
      isDeidentified: { type: Boolean, default: false },
      deidentifiedFileKey: String,
      orthancId: String,
      processedAt: Date,
    },
  },
  { timestamps: true }
);

const ScanItem = mongoose.models.ScanItem || mongoose.model('ScanItem', scanItemSchema);
export default ScanItem;
