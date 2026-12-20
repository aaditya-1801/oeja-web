import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import FamilySubscription from '../models/FamilySubscription.js';
import MedicalRecord from '../models/MedicalRecord.js';
import UploadIntent from '../models/UploadIntent.js';
import Notification from '../models/Notification.js';
import Patient from '../models/Patient.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';
import {
  VAULT_FAMILY_PLANS,
  VAULT_GRACE_PERIOD_DAYS,
  VAULT_GRACE_REMINDER_DAYS,
} from '../constants/vault.js';
import { recordVaultAudit } from '../utils/vaultFileSecurity.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const getVaultPaymentMode = () => {
  const configured = (process.env.VAULT_PAYMENT_MODE || '').trim().toLowerCase();
  if (configured === 'mock') return 'mock';
  if (configured === 'razorpay') return 'razorpay';
  if (/^rzp_(test|live)_[a-zA-Z0-9]+$/.test(process.env.RAZORPAY_KEY_ID || '') && process.env.RAZORPAY_KEY_SECRET) {
    return 'razorpay';
  }
  return process.env.NODE_ENV === 'production' ? 'razorpay' : 'mock';
};

const getRazorpayClient = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    return null;
  }
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
};

export const computeSubscriptionState = (sub, now = new Date()) => {
  if (!sub) {
    return {
      hasPlan: false,
      status: 'none',
      canWrite: false,
      canRead: false,
      isGrace: false,
      graceDaysRemaining: 0,
      daysRemaining: 0,
      plan: null,
      subscription: null,
    };
  }

  const periodEnd = new Date(sub.currentPeriodEnd);
  const graceEnd = new Date(sub.graceEndsAt);
  const plan = VAULT_FAMILY_PLANS[sub.planCode] || null;

  let effectiveStatus = sub.status;
  if (sub.status !== 'pending' && sub.status !== 'cancelled') {
    if (now <= periodEnd) {
      effectiveStatus = 'active';
    } else if (now <= graceEnd) {
      effectiveStatus = 'grace';
    } else {
      effectiveStatus = 'expired';
    }
  } else if (sub.status === 'cancelled') {
    if (now <= periodEnd) {
      effectiveStatus = 'active';
    } else if (now <= graceEnd) {
      effectiveStatus = 'grace';
    } else {
      effectiveStatus = 'expired';
    }
  }

  const daysRemaining =
    effectiveStatus === 'active'
      ? Math.max(0, Math.ceil((periodEnd.getTime() - now.getTime()) / MS_PER_DAY))
      : 0;
  const graceDaysRemaining =
    effectiveStatus === 'grace'
      ? Math.max(0, Math.ceil((graceEnd.getTime() - now.getTime()) / MS_PER_DAY))
      : 0;

  return {
    hasPlan: effectiveStatus === 'active' || effectiveStatus === 'grace',
    status: effectiveStatus,
    canWrite: effectiveStatus === 'active',
    canRead: effectiveStatus === 'active' || effectiveStatus === 'grace',
    isGrace: effectiveStatus === 'grace',
    daysRemaining,
    graceDaysRemaining,
    plan,
    subscription: sub,
  };
};

export const getPatientVaultPlanStatus = async (patientId) => {
  const sub = await FamilySubscription.findOne({
    $or: [{ ownerPatient: patientId }, { memberPatients: patientId }],
    status: { $in: ['active', 'grace', 'cancelled', 'expired'] },
  })
    .sort({ currentPeriodEnd: -1 })
    .lean();

  const state = computeSubscriptionState(sub);

  // Compute current storage usage across family
  const patientIds = sub
    ? [...new Set([sub.ownerPatient, ...(sub.memberPatients || [])].map(String))]
    : [String(patientId)];

  const usageAgg = await MedicalRecord.aggregate([
    {
      $match: {
        patient: { $in: patientIds.map((id) => new Patient({ _id: id })._id) },
        fileKey: { $exists: true, $ne: '' },
      },
    },
    {
      $group: {
        _id: null,
        totalBytes: { $sum: { $ifNull: ['$fileSize', 0] } },
        recordCount: { $sum: 1 },
      },
    },
  ]);

  const usedBytes = usageAgg[0]?.totalBytes || 0;
  const recordCount = usageAgg[0]?.recordCount || 0;
  const limitBytes = state.plan?.storageLimitBytes || 0;

  return {
    ...state,
    usedBytes,
    recordCount,
    storageLimitBytes: limitBytes,
    paymentMode: getVaultPaymentMode(),
    availablePlans: Object.values(VAULT_FAMILY_PLANS),
  };
};

export const createFamilyPlanOrder = async ({ userId, patientId, planCode }) => {
  const plan = VAULT_FAMILY_PLANS[planCode];
  if (!plan) {
    const err = new Error('Invalid family plan code. Choose family_199 or family_499.');
    err.status = 400;
    throw err;
  }

  const paymentMode = getVaultPaymentMode();
  let orderId = `vault_mock_order_${crypto.randomBytes(8).toString('hex')}`;
  let keyId = process.env.RAZORPAY_KEY_ID || 'rzp_test_local_mock';

  if (paymentMode === 'razorpay') {
    const rzp = getRazorpayClient();
    if (!rzp) {
      const err = new Error('Razorpay credentials are not configured.');
      err.status = 503;
      throw err;
    }
    const rzpOrder = await rzp.orders.create({
      amount: plan.pricePaise,
      currency: 'INR',
      receipt: `vault_${String(patientId).slice(-8)}_${Date.now()}`,
      notes: {
        planCode: plan.code,
        patientId: String(patientId),
        userId: String(userId),
      },
    });
    orderId = rzpOrder.id;
  }

  return {
    orderId,
    amountPaise: plan.pricePaise,
    amountInr: plan.priceInr,
    currency: 'INR',
    planCode: plan.code,
    planName: plan.name,
    paymentMode,
    razorpayKeyId: keyId,
  };
};

export const verifyAndActivateFamilyPlan = async ({
  userId,
  patientId,
  planCode,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  req = null,
}) => {
  const plan = VAULT_FAMILY_PLANS[planCode];
  if (!plan) {
    const err = new Error('Invalid family plan code. Choose family_199 or family_499.');
    err.status = 400;
    throw err;
  }

  const paymentMode = getVaultPaymentMode();
  if (paymentMode === 'razorpay') {
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      const err = new Error('razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.');
      err.status = 400;
      throw err;
    }
    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (
      expected.length !== String(razorpaySignature).length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(razorpaySignature)))
    ) {
      const err = new Error('Invalid Razorpay payment signature.');
      err.status = 400;
      throw err;
    }
  }

  const now = new Date();
  const currentPeriodEnd = new Date(now.getTime() + plan.billingPeriodDays * MS_PER_DAY);
  const graceEndsAt = new Date(
    currentPeriodEnd.getTime() + VAULT_GRACE_PERIOD_DAYS * MS_PER_DAY
  );

  // Update existing active/grace subscription or create a fresh one
  const existing = await FamilySubscription.findOne({ ownerPatient: patientId }).sort({
    createdAt: -1,
  });

  let subscription;
  if (existing) {
    existing.planCode = plan.code;
    existing.priceInr = plan.priceInr;
    existing.maxMembers = plan.maxMembers;
    existing.storageLimitBytes = plan.storageLimitBytes;
    existing.status = 'active';
    existing.currentPeriodStart = now;
    existing.currentPeriodEnd = currentPeriodEnd;
    existing.graceEndsAt = graceEndsAt;
    existing.graceRemindersSent = [];
    existing.cancelledAt = null;
    existing.razorpayOrderId = razorpayOrderId || `vault_mock_order_${Date.now()}`;
    existing.razorpayPaymentId = razorpayPaymentId || `vault_mock_pay_${Date.now()}`;
    existing.paymentMode = paymentMode;
    if (!existing.memberPatients.some((m) => String(m) === String(patientId))) {
      existing.memberPatients.push(patientId);
    }
    subscription = await existing.save();
  } else {
    subscription = await FamilySubscription.create({
      ownerPatient: patientId,
      ownerUser: userId,
      planCode: plan.code,
      priceInr: plan.priceInr,
      maxMembers: plan.maxMembers,
      storageLimitBytes: plan.storageLimitBytes,
      memberPatients: [patientId],
      status: 'active',
      currentPeriodStart: now,
      currentPeriodEnd,
      graceEndsAt,
      razorpayOrderId: razorpayOrderId || `vault_mock_order_${Date.now()}`,
      razorpayPaymentId: razorpayPaymentId || `vault_mock_pay_${Date.now()}`,
      paymentMode,
    });
  }

  await recordVaultAudit({
    req,
    action: 'VAULT_PLAN_ACTIVATED',
    performedBy: userId,
    targetPatient: patientId,
    details: `Activated ${plan.name} (₹${plan.priceInr}/mo) with 60-day grace protection.`,
    metadata: {
      planCode: plan.code,
      priceInr: plan.priceInr,
      currentPeriodEnd,
      graceEndsAt,
      paymentMode,
    },
  });

  return subscription;
};

/**
 * Background lifecycle sweep:
 * 1. Deletes orphaned storage objects for expired pending UploadIntents.
 * 2. Transitions subscriptions active -> grace -> expired and sends Day 30 / 50 / 58 reminders.
 */
export const runVaultLifecycleSweep = async () => {
  const now = new Date();
  let cleanedOrphans = 0;
  let transitionedToGrace = 0;
  let transitionedToExpired = 0;
  let remindersSent = 0;

  // 1. Clean orphaned files from expired pending upload intents
  const expiredIntents = await UploadIntent.find({
    status: 'pending',
    expiresAt: { $lte: now },
  }).limit(100);

  for (const intent of expiredIntents) {
    try {
      await storage.deleteObject(intent.fileKey).catch(() => {});
      await UploadIntent.deleteOne({ _id: intent._id });
      cleanedOrphans += 1;
    } catch (err) {
      logger.warn('Vault orphan cleanup error', { intentId: intent._id, error: err.message });
    }
  }

  // 2. Move elapsed active plans into 60-day grace period
  const dueForGrace = await FamilySubscription.find({
    status: 'active',
    currentPeriodEnd: { $lt: now },
    graceEndsAt: { $gte: now },
  }).limit(100);

  for (const sub of dueForGrace) {
    sub.status = 'grace';
    await sub.save();
    transitionedToGrace += 1;
    await Notification.create({
      recipient: sub.ownerUser,
      message:
        'Your Oeja Family Vault plan has ended. Your records remain safely viewable and downloadable during your 60-day grace period.',
      type: 'VaultPlanGrace',
      relatedId: sub._id,
    }).catch(() => {});
  }

  // 3. Send grace reminders at Day 30, 50, 58 of grace
  const inGrace = await FamilySubscription.find({
    status: 'grace',
    graceEndsAt: { $gte: now },
  }).limit(100);

  for (const sub of inGrace) {
    const daysIntoGrace = Math.floor(
      (now.getTime() - new Date(sub.currentPeriodEnd).getTime()) / MS_PER_DAY
    );
    const daysLeft = Math.max(
      0,
      Math.ceil((new Date(sub.graceEndsAt).getTime() - now.getTime()) / MS_PER_DAY)
    );
    for (const milestone of VAULT_GRACE_REMINDER_DAYS) {
      if (daysIntoGrace >= milestone && !sub.graceRemindersSent.includes(milestone)) {
        sub.graceRemindersSent.push(milestone);
        await sub.save();
        remindersSent += 1;
        await Notification.create({
          recipient: sub.ownerUser,
          message: `Oeja Vault reminder: ${daysLeft} day(s) left in your 60-day grace period. Renew your family plan or export your records.`,
          type: 'VaultGraceReminder',
          relatedId: sub._id,
        }).catch(() => {});
      }
    }
  }

  // 4. Mark plans past graceEndsAt as expired
  const expiredRes = await FamilySubscription.updateMany(
    {
      status: { $in: ['active', 'grace', 'cancelled'] },
      graceEndsAt: { $lt: now },
    },
    { $set: { status: 'expired' } }
  );
  transitionedToExpired = expiredRes.modifiedCount || 0;

  return {
    cleanedOrphans,
    transitionedToGrace,
    transitionedToExpired,
    remindersSent,
  };
};

let lifecycleTimer = null;

export const startVaultLifecycleWorker = (intervalMs = 5 * 60 * 1000) => {
  if (lifecycleTimer || process.env.DISABLE_VAULT_WORKER === 'true') return null;
  lifecycleTimer = setInterval(() => {
    runVaultLifecycleSweep().catch((err) => {
      logger.warn('Vault lifecycle worker sweep failed', { error: err.message });
    });
  }, intervalMs);
  if (typeof lifecycleTimer.unref === 'function') lifecycleTimer.unref();
  return lifecycleTimer;
};
