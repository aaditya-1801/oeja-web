import mongoose from 'mongoose';


const abdmCallbackLogSchema = new mongoose.Schema(
  {
    path: { type: String, required: true, maxlength: 500, index: true }, 
    method: { type: String, default: 'POST', maxlength: 10 },
    requestId: { type: String, maxlength: 128, index: true }, // ABDM REQUEST-ID header, else body.requestId / resp.requestId
    headers: { type: mongoose.Schema.Types.Mixed, default: {} }, // allow-listed only; no Authorization / cookies
    authPresent: { type: Boolean, default: false }, // was a bearer token sent? (signature check: see service TODO)
    body: { type: String, default: '' }, // encrypted raw body
    bodyHash: { type: String, match: /^[a-f0-9]{64}$/ }, // sha256 of raw body, for duplicate detection
    bodyBytes: { type: Number, default: 0 },
    ip: { type: String, maxlength: 64 },
    receivedAt: { type: Date, default: Date.now, index: true },
    status: { type: String, enum: ['received', 'processing', 'processed', 'failed'], default: 'received', index: true },
    jobId: { type: String },
    processedAt: { type: Date },
    error: { type: String, maxlength: 500 },
    
    expiresAt: { type: Date, default: () => new Date(Date.now() + 180 * 24 * 60 * 60 * 1000) },
  },
  { timestamps: false, versionKey: false }
);

abdmCallbackLogSchema.index({ expiresAt: 1 }, { name: 'abdm_callback_ttl_180d', expireAfterSeconds: 0 });
abdmCallbackLogSchema.index({ requestId: 1, receivedAt: -1 }, { name: 'abdm_callback_request_lookup' });

const AbdmCallbackLog = mongoose.models.AbdmCallbackLog || mongoose.model('AbdmCallbackLog', abdmCallbackLogSchema);
export default AbdmCallbackLog;
