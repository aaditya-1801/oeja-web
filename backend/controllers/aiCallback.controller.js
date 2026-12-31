/**
 * aiCallback.controller.js
 * Controller for AI service callback endpoints & built-in mock AI endpoints.
 */

import { verifyAiServiceToken } from '../utils/aiServiceToken.js';
import AiRun from '../models/AiRun.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import dispatcherService from '../services/dispatcher.service.js';
import mockAiService from '../services/mockAi.service.js';

/**
 * GET /api/ai/v1/runs/:runId/input
 * AI service pulls de-identified study input with scoped token
 */
export const getRunInput = async (req, res) => {
  try {
    const { runId } = req.params;
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Missing scoped AI service token' });
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = verifyAiServiceToken(token);
    } catch (err) {
      return res.status(401).json({ message: 'Invalid or expired AI service token' });
    }

    if (decoded.runId !== runId) {
      return res.status(403).json({ message: 'Token does not match requested runId' });
    }

    const aiRun = await AiRun.findOne({ requestId: runId });
    if (!aiRun) return res.status(404).json({ message: 'AiRun not found' });

    const scanCase = await ScanCase.findById(aiRun.case);
    const items = await ScanItem.find({ case: aiRun.case });
    const primaryItem = items[0] || {};

    // Return zero-PII payload matching contract
    res.json({
      runId,
      caseNo: scanCase.caseNo,
      dataType: primaryItem.detectedType,
      modality: primaryItem.facts?.modality,
      bodyPart: primaryItem.facts?.bodyPart,
      data: {
        access: 'signed-url',
        orthancId: primaryItem.deidentified?.orthancId,
        series: (primaryItem.facts?.series || []).map((s) => s.seriesDescription),
      },
      meta: {
        ageBand: primaryItem.facts?.ageBand || '40-49',
        sex: primaryItem.facts?.sex || 'O',
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

/**
 * POST /api/ai/v1/runs/:runId/result
 * Asynchronous callback from AI service (202 Accepted delivery mode)
 */
export const postRunResult = async (req, res) => {
  try {
    const { runId } = req.params;
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Missing scoped AI service token' });
    }

    const token = authHeader.split(' ')[1];
    let claims;
    try {
      claims = verifyAiServiceToken(token);
    } catch (err) {
      return res.status(401).json({ message: 'Invalid or expired AI service token' });
    }
    if (claims.runId !== runId) {
      return res.status(403).json({ message: 'Token does not match requested runId' });
    }

    const result = await dispatcherService.handleAsyncResult(runId, req.body, claims);

    res.json({
      success: true,
      message: 'Result accepted and validated. Case moved to in_review.',
      ...result,
    });
  } catch (err) {
    res.status(err.status || 422).json({ message: err.message });
  }
};

// --- BUILT-IN MOCK AI ADAPTER HANDLERS ---

export const mockXrayChestEndpoint = async (req, res) => {
  try {
    const output = mockAiService.mockChestXray(req.body);
    res.json(output);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const mockMriBrainEndpoint = async (req, res) => {
  try {
    const output = mockAiService.mockBrainMri(req.body);
    res.json(output);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

export const mockGenericEndpoint = async (req, res) => {
  try {
    const output = mockAiService.mockGeneric(req.body, req.body.serviceName || 'Custom-AI');
    res.json(output);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
