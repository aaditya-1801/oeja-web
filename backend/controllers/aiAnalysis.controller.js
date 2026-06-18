import Patient from '../models/Patient.js';
import AiAnalysis from '../models/AiAnalysis.js';
import { callAiService, normaliseAiResponse } from '../services/aiAnalysis.service.js';

// ---------------------------------------------------------------------------
// @desc    Upload a medical file and analyse it with the AI service
// @route   POST /api/ai-analysis/analyze
// @access  Private (Patient only)
// ---------------------------------------------------------------------------
export const analyzeFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded. Please attach a medical file.' });
    }

    // Find the patient profile
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const { originalname, mimetype, buffer } = req.file;

    // Create a "pending" record immediately so the patient can track it
    const analysis = await AiAnalysis.create({
      patient: patient._id,
      fileName: originalname,
      status: 'pending',
    });

    // -----------------------------------------------------------------------
    // Call the AI service (FastAPI)
    // -----------------------------------------------------------------------
    let rawResult;
    try {
      rawResult = await callAiService(buffer, originalname, mimetype);
    } catch (aiError) {
      // Mark the record as failed but don't crash — return a friendly error
      analysis.status = 'failed';
      analysis.errorMessage = aiError.message;
      await analysis.save();

      return res.status(502).json({
        message: `AI service error: ${aiError.message}`,
        analysisId: analysis._id,
        status: 'failed',
      });
    }

    // Normalise the response into consistent fields
    const normalised = normaliseAiResponse(rawResult);

    // Update the record with the results
    analysis.status          = 'completed';
    analysis.analysisResult  = rawResult;
    analysis.prediction      = normalised.prediction;
    analysis.predictionFull  = normalised.predictionFull;
    analysis.confidence      = normalised.confidence;
    analysis.riskLevel       = normalised.riskLevel;
    analysis.description     = normalised.description;
    analysis.recommendations = normalised.recommendations;
    await analysis.save();

    return res.status(200).json({
      message: 'Analysis complete.',
      analysis,
    });
  } catch (error) {
    console.error('analyzeFile error:', error);
    return res.status(500).json({ message: error.message || 'Server error during analysis.' });
  }
};

// ---------------------------------------------------------------------------
// @desc    Get all AI analyses for the logged-in patient
// @route   GET /api/ai-analysis/my-analyses
// @access  Private (Patient only)
// ---------------------------------------------------------------------------
export const getMyAnalyses = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const analyses = await AiAnalysis.find({ patient: patient._id })
      .sort({ createdAt: -1 });

    return res.json(analyses);
  } catch (error) {
    console.error('getMyAnalyses error:', error);
    return res.status(500).json({ message: error.message });
  }
};

// ---------------------------------------------------------------------------
// @desc    Get a single AI analysis by ID
// @route   GET /api/ai-analysis/:id
// @access  Private (Patient only)
// ---------------------------------------------------------------------------
export const getAnalysisById = async (req, res) => {
  try {
    const patient = await Patient.findOne({ user: req.user._id });
    if (!patient) {
      return res.status(404).json({ message: 'Patient profile not found.' });
    }

    const analysis = await AiAnalysis.findOne({
      _id: req.params.id,
      patient: patient._id, // Ensure patient can only see their own analyses
    });

    if (!analysis) {
      return res.status(404).json({ message: 'Analysis not found.' });
    }

    return res.json(analysis);
  } catch (error) {
    console.error('getAnalysisById error:', error);
    return res.status(500).json({ message: error.message });
  }
};
