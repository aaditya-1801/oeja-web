import axios from 'axios';
import FormData from 'form-data';
import logger from '../utils/logger.js';

/**
 * Sends the uploaded file buffer to the FastAPI AI analysis service.
 * API: POST to AI_SERVICE_URL
 * Headers: accept: application/json
 * Input:   multipart/form-data { file: <binary> }
 * Output:  { "prediction": "BCC", "confidence": 92.51 }
 */
if (process.env.NODE_ENV === 'production' && !process.env.AI_SERVICE_URL) {
  logger.error('FATAL: AI_SERVICE_URL is required in production.');
  process.exit(1);
}
export const callAiService = async (fileBuffer, originalName, mimeType) => {
  // ── MOCK MODE ──────────────────────────────────────────────────────────
  // Set AI_MOCK=true in backend-.env to test without the real FastAPI service
  if (process.env.AI_MOCK === 'true') {
    logger.debug('[AI Mock] Returning mock prediction — real service not called', { originalName });
    await new Promise((r) => setTimeout(r, 1200));
    return { prediction: 'BCC', confidence: 87.34 };
  }
  // ───────────────────────────────────────────────────────────────────────

  const endpoint = process.env.AI_SERVICE_URL || 'http://localhost:8000/predict';

  const form = new FormData();
  form.append('file', fileBuffer, {
    filename:    originalName,
    contentType: mimeType,
  });

  try {
    const response = await axios.post(endpoint, form, {
      headers: {
        ...form.getHeaders(),
        'accept': 'application/json',
        // ngrok free-tier protection bypass
        'ngrok-skip-browser-warning': 'true',
      },
      timeout: 60000, // 60 s — give AI model time to process
    });

    return response.data; // { prediction: "BCC", confidence: 92.51 }
  } catch (error) {
    const isTimeout = error.code === 'ECONNABORTED';
    const message =
      error.response?.data?.detail ||
      error.response?.data?.message ||
      error.message ||
      'AI service unavailable';

    // Log with context so on-call engineers know which service failed and why.
    logger.error('AI service request failed', {
      endpoint,
      originalName,
      isTimeout,
      httpStatus: error.response?.status,
      error:      { message },
    });

    throw new Error(message);
  }
};

// ── Known skin-condition labels from the model ──────────────────────────────
// Extend this map as you discover more prediction values from the API
const PREDICTION_INFO = {
  BCC:  { full: 'Basal Cell Carcinoma',      risk: 'High',     detail: 'A common and slow-growing type of skin cancer arising from basal cells.' },
  MEL:  { full: 'Melanoma',                  risk: 'Critical', detail: 'An aggressive form of skin cancer that develops from melanocytes.' },
  SCC:  { full: 'Squamous Cell Carcinoma',   risk: 'High',     detail: 'A cancer of squamous cells that can spread if untreated.' },
  AK:   { full: 'Actinic Keratosis',         risk: 'Moderate', detail: 'A rough, scaly patch on skin caused by years of sun exposure. Can become cancerous.' },
  DF:   { full: 'Dermatofibroma',            risk: 'Low',      detail: 'A benign skin growth (fibrous nodule) that is typically harmless.' },
  NV:   { full: 'Melanocytic Nevi (Mole)',   risk: 'Low',      detail: 'A common, usually benign pigmented skin growth (mole).' },
  VASC: { full: 'Vascular Lesion',           risk: 'Low',      detail: 'A benign vascular skin condition such as angiomas or hemangiomas.' },
  SEK:  { full: 'Seborrheic Keratosis',      risk: 'Low',      detail: 'A non-cancerous skin growth that often appears with age.' },
};

/**
 * Normalises the AI response { prediction, confidence } into a full structured
 * object with label, riskLevel, description, and recommendations.
 */
export const normaliseAiResponse = (raw) => {
  if (!raw || typeof raw !== 'object') {
    return {
      prediction:      'Unknown',
      predictionFull:  'Unknown',
      confidence:      0,
      riskLevel:       'Unknown',
      description:     '',
      recommendations: '',
    };
  }

  const code       = String(raw.prediction || '').toUpperCase().trim();
  const confidence = typeof raw.confidence === 'number' ? raw.confidence : parseFloat(raw.confidence) || 0;
  const info       = PREDICTION_INFO[code];

  const riskLevel  = info?.risk || deriveRiskFromConfidence(confidence);
  const full       = info?.full || code;
  const description = info?.detail || `The AI model predicted: ${code}`;

  const recommendations = buildRecommendation(code, riskLevel, confidence);

  return { prediction: code, predictionFull: full, confidence, riskLevel, description, recommendations };
};

// Fallback: if prediction code is unknown, estimate risk from confidence
const deriveRiskFromConfidence = (confidence) => {
  if (confidence >= 85) return 'High';
  if (confidence >= 60) return 'Moderate';
  return 'Low';
};

const buildRecommendation = (code, risk, confidence) => {
  const urgency = {
    Critical: 'Seek immediate specialist consultation. This requires urgent medical attention.',
    High:     'Please consult a dermatologist as soon as possible — within the next few days.',
    Moderate: 'Schedule an appointment with a dermatologist for further evaluation.',
    Low:      'Monitor the area regularly. Consult a doctor if you notice any changes.',
    Unknown:  'Please consult a healthcare professional for a proper diagnosis.',
  };

  const note = confidence < 70
    ? ' The model confidence is moderate — a clinical examination is strongly advised to confirm.'
    : '';

  return `${urgency[risk] || urgency.Unknown}${note}`;
};
