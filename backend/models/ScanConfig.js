import mongoose from 'mongoose';
import { OEJA_SCAN_DEFAULT_CONFIG } from '../constants/oejaScan.js';

const scanConfigSchema = new mongoose.Schema(
  {
    configKey: {
      type: String,
      default: 'default',
      unique: true,
      index: true,
    },
    acceptedModalities: {
      type: [String],
      default: () => [...OEJA_SCAN_DEFAULT_CONFIG.acceptedModalities],
    },
    allowXrayFilmPhotoWithWarning: {
      type: Boolean,
      default: OEJA_SCAN_DEFAULT_CONFIG.allowXrayFilmPhotoWithWarning,
    },
    blockPregnancyUltrasoundPcpndt: {
      type: Boolean,
      default: OEJA_SCAN_DEFAULT_CONFIG.blockPregnancyUltrasoundPcpndt,
    },
    normalSlaMinutes: {
      type: Number,
      default: OEJA_SCAN_DEFAULT_CONFIG.normalSlaMinutes,
    },
    urgentSlaMinutes: {
      type: Number,
      default: OEJA_SCAN_DEFAULT_CONFIG.urgentSlaMinutes,
    },
    autoReassignThresholdPercent: {
      type: Number,
      default: OEJA_SCAN_DEFAULT_CONFIG.autoReassignThresholdPercent,
    },
    slaAlertThresholdPercent: {
      type: Number,
      default: OEJA_SCAN_DEFAULT_CONFIG.slaAlertThresholdPercent,
    },
    signedUrlTtlSeconds: {
      type: Number,
      default: OEJA_SCAN_DEFAULT_CONFIG.signedUrlTtlSeconds,
    },
    retentionDays: {
      hotWorkingCopy: { type: Number, default: 30 },
      radiologistCopyAfterSignOff: { type: Number, default: 90 },
      legalRecordArchive: { type: Number, default: 1095 },
      auditLogMinDays: { type: Number, default: 180 },
      vaultGracePeriodDays: { type: Number, default: 30 },
    },
    pricingInr: {
      CR: { type: Number, default: 299 },
      DX: { type: Number, default: 299 },
      CT: { type: Number, default: 999 },
      MR: { type: Number, default: 1199 },
      DEFAULT: { type: Number, default: 299 },
      urgentSurchargeInr: { type: Number, default: 200 },
      paidVaultAnnualInr: { type: Number, default: 99 },
    },
    redFlagKeywords: {
      type: [String],
      default: () => [...OEJA_SCAN_DEFAULT_CONFIG.redFlagKeywords],
    },
    intakeQuestions: {
      type: [mongoose.Schema.Types.Mixed],
      default: () => [...OEJA_SCAN_DEFAULT_CONFIG.intakeQuestions],
    },
    indiaPrimaryRegion: { type: String, default: 'ap-south-1' },
    indiaBackupRegion: { type: String, default: 'ap-south-2' },
    grievanceOfficer: {
      name: { type: String, default: OEJA_SCAN_DEFAULT_CONFIG.grievanceOfficer.name },
      email: { type: String, default: OEJA_SCAN_DEFAULT_CONFIG.grievanceOfficer.email },
      responseSlaHours: { type: Number, default: 48 },
      certInIncidentWindowHours: { type: Number, default: 6 },
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

const ScanConfig = mongoose.models.ScanConfig || mongoose.model('ScanConfig', scanConfigSchema);
export default ScanConfig;
