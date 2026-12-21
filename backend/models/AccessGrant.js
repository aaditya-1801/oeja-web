import mongoose from "mongoose";

const accessGrantSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Patient",
      required: true,
      index: true,
    },

    doctor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Doctor",
      required: true,
      index: true,
    },

    scope: [
      {
        type: String,
        enum: ["Report", "Prescription", "Lab", "Discharge", "Bill", "Photo"],
      },
    ],

    status: {
      type: String,
      enum: ["pending", "active", "denied", "revoked", "expired"],
      default: "pending",
      required: true,
    },

    requestedDays: {
      type: Number,
      min: 1,
      max: 365,
    },

    requestedHours: { type: Number, min: 1, max: 8760 },
    approvedHours: { type: Number, min: 1, max: 8760 },
    recordIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'MedicalRecord' }],
    prescriptionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Prescription' }],

    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },

    expiresAt: {
      type: Date,
    },

    revokedAt: {
      type: Date,
    },

    respondedAt: {
      type: Date,
    },

    legacyAccessId: {
      type: mongoose.Schema.Types.ObjectId,
      unique: true,
      sparse: true,
    },
  },
  { timestamps: true },
);

accessGrantSchema.index({ patient: 1, doctor: 1, status: 1 });
accessGrantSchema.index({ expiresAt: 1 });

export default mongoose.models.AccessGrant ||
  mongoose.model("AccessGrant", accessGrantSchema);
