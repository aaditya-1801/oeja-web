import mongoose from 'mongoose';

const refreshSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  familyId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  state: { type: String, enum: ['active', 'rotated', 'revoked'], required: true, default: 'active' },
  mfa: { type: Boolean, required: true },
  verifiedEmail: String,
  deviceInfo: { userAgent: String, ip: String },
  familyCreatedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
}, { timestamps: true });
refreshSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSchema.index({ userId: 1, state: 1, familyCreatedAt: 1 });

const auditSchema = new mongoose.Schema({
  event: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  familyId: { type: String, required: true },
}, { timestamps: true });

export const RefreshToken = mongoose.model('AuthRefreshToken', refreshSchema);
export const AuthAudit = mongoose.model('AuthAudit', auditSchema);
