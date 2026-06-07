import mongoose from 'mongoose';

const aiAnalysisSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    medicalRecord: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicalRecord',
      required: false,
    },
    fileName: {
      type: String,
      required: true,
    },
    fileUrl: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'pending',
    },

    // ── Raw JSON result from the AI service ──────────────────────────────
    analysisResult: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    // ── Derived/normalised fields ─────────────────────────────────────────
    // Short prediction code from the model e.g. "BCC", "MEL"
    prediction: { type: String, default: '' },
    // Full human-readable label e.g. "Basal Cell Carcinoma"
    predictionFull: { type: String, default: '' },
    // Confidence score (0–100)
    confidence: { type: Number, default: 0 },
    // Risk level derived from the prediction
    riskLevel: {
      type: String,
      enum: ['Low', 'Moderate', 'High', 'Critical', 'Unknown', ''],
      default: 'Unknown',
    },
    // Clinical description of the condition
    description: { type: String, default: '' },
    // What the patient should do next
    recommendations: { type: String, default: '' },

    // Error info if status === 'failed'
    errorMessage: { type: String, default: '' },
  },
  { timestamps: true }
);

const AiAnalysis = mongoose.model('AiAnalysis', aiAnalysisSchema);
export default AiAnalysis;
