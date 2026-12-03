import mongoose from 'mongoose';

const familySubscriptionSchema = new mongoose.Schema(
  {
    ownerPatient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
      index: true,
    },
    ownerUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    planCode: {
      type: String,
      enum: ['family_199', 'family_499'],
      required: true,
    },
    priceInr: {
      type: Number,
      required: true,
    },
    maxMembers: {
      type: Number,
      required: true,
      default: 2,
    },
    storageLimitBytes: {
      type: Number,
      required: true,
      default: 5 * 1024 * 1024 * 1024,
    },
    memberPatients: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Patient',
      },
    ],
    status: {
      type: String,
      enum: ['pending', 'active', 'grace', 'expired', 'cancelled'],
      default: 'active',
      index: true,
    },
    currentPeriodStart: {
      type: Date,
      required: true,
      default: Date.now,
    },
    currentPeriodEnd: {
      type: Date,
      required: true,
    },
    graceEndsAt: {
      type: Date,
      required: true,
      index: true,
    },
    graceRemindersSent: {
      type: [Number],
      default: () => [],
    },
    razorpayOrderId: {
      type: String,
      default: '',
    },
    razorpayPaymentId: {
      type: String,
      default: '',
    },
    paymentMode: {
      type: String,
      enum: ['razorpay', 'mock'],
      default: 'razorpay',
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    autoRenew: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

familySubscriptionSchema.index({ ownerPatient: 1, status: 1 });
familySubscriptionSchema.index({ memberPatients: 1, status: 1 });

const FamilySubscription =
  mongoose.models.FamilySubscription ||
  mongoose.model('FamilySubscription', familySubscriptionSchema);

export default FamilySubscription;
