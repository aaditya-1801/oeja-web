/**
 * dispatcher.service.js
 * Dispatches prepared de-identified cases to AI services adhering strictly to
 * the unified AI contract (Section 6.2).
 */

import crypto from 'crypto';
import { signAiServiceToken } from '../utils/aiServiceToken.js';
import axios from 'axios';
import AiService from '../models/AiService.js';
import AiRun from '../models/AiRun.js';
import AiResult from '../models/AiResult.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import RoutePlan from '../models/RoutePlan.js';
import mockAiService from './mockAi.service.js';


export class DispatcherService {
  /**
   * Validate AI output strictly against the unified schema
   */
  static validateAiOutput(data) {
    if (!data || typeof data !== 'object') {
      return { valid: false, error: 'Response must be a valid JSON object' };
    }
    if (!data.modelName || typeof data.modelName !== 'string') {
      return { valid: false, error: 'Missing or invalid modelName' };
    }
    if (!data.modelVersion || typeof data.modelVersion !== 'string') {
      return { valid: false, error: 'Missing or invalid modelVersion' };
    }
    if (!Array.isArray(data.findings)) {
      return { valid: false, error: 'findings must be an array' };
    }
    for (const f of data.findings) {
      if (!f.label || typeof f.score !== 'number') {
        return { valid: false, error: 'Each finding must have a string label and numeric score' };
      }
    }
    return { valid: true };
  }

  /**
   * Dispatch a prepared case to the matched AI service
   * @param {string} caseId
   */
  static async dispatchCase(caseId) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    if (scanCase.status !== 'ready' && scanCase.status !== 'paid') {
      throw new Error(`Cannot dispatch case ${caseId} with status '${scanCase.status}'. Case must be 'ready'.`);
    }

    scanCase.status = 'ai_running';
    await scanCase.save();

    const routePlan = await RoutePlan.findById(scanCase.routePlanId);
    if (!routePlan) throw new Error(`RoutePlan not found for case ${caseId}`);

    const aiService = await AiService.findOne({ code: routePlan.serviceCode });
    if (!aiService) throw new Error(`AiService ${routePlan.serviceCode} not found in registry`);

    const items = await ScanItem.find({ case: scanCase._id });
    const primaryItem = items[0] || {};

    const requestId = crypto.randomUUID();
    const serviceToken = signAiServiceToken({
      serviceCode: aiService.code,
      runId: requestId,
      caseNo: scanCase.caseNo,
    });

    const inputHashes = items.map((i) => i.sha256).filter(Boolean);

    // Create AiRun log
    const aiRun = new AiRun({
      case: scanCase._id,
      serviceCode: aiService.code,
      serviceVersion: aiService.version,
      requestId,
      status: 'dispatched',
      startedAt: new Date(),
      inputHashes,
    });
    await aiRun.save();

    // Zero-PII Payload matching Section 6.2
    const payload = {
      runId: requestId,
      caseNo: scanCase.caseNo,
      dataType: primaryItem.detectedType || 'dicom',
      modality: primaryItem.facts?.modality || 'CR',
      bodyPart: primaryItem.facts?.bodyPart || 'CHEST',
      data: {
        access: aiService.delivery?.dataAccess || 'signed-url',
        orthancId: primaryItem.deidentified?.orthancId || 'sample-orthanc-id',
        series: (primaryItem.facts?.series || []).map((s) => s.seriesDescription || 'DEFAULT'),
      },
      meta: {
        ageBand: primaryItem.facts?.ageBand || '40-49',
        sex: primaryItem.facts?.sex || 'O',
      },
    };

    const startTime = Date.now();

    try {
      let rawResult;

      // Security Guard BR-11: Mock AI services strictly forbidden in production
      if (process.env.APP_ENV === 'production' && aiService.mode === 'mock') {
        throw new Error('BR-11 Violation: Mock AI service dispatch is strictly forbidden in production environment.');
      }

      // Handle Mock Mode or Dev Mode fallback
      const isInternalMock =
        aiService.mode === 'mock' ||
        aiService.delivery?.endpoint?.includes('mock') ||
        process.env.APP_ENV !== 'production';

      if (isInternalMock) {
        // Built-in high-fidelity mock handlers
        if (aiService.code === 'xray-chest') {
          rawResult = mockAiService.mockChestXray(payload);
        } else if (aiService.code === 'mri-brain') {
          rawResult = mockAiService.mockBrainMri(payload);
        } else {
          rawResult = mockAiService.mockGeneric(payload, aiService.name);
        }
      } else {
        // Real HTTP dispatch
        const response = await axios.post(aiService.delivery.endpoint, payload, {
          headers: {
            'Authorization': `Bearer ${serviceToken}`,
            'Content-Type': 'application/json',
          },
          timeout: 45000,
        });

        if (aiService.delivery.mode === 'http-async' && response.status === 202) {
          // Asynchronous delivery mode: wait for callback at /api/ai/v1/runs/:runId/result
          aiRun.status = 'dispatched';
          await aiRun.save();
          return { status: 'dispatched_async', runId: requestId };
        }

        rawResult = response.data;
      }

      const latencyMs = Date.now() - startTime;

      // Strict JSON Schema validation
      const validation = this.validateAiOutput(rawResult);
      if (!validation.valid) {
        throw new Error(`AI contract validation failed: ${validation.error}`);
      }

      // Record successful AiRun
      aiRun.status = 'completed';
      aiRun.finishedAt = new Date();
      aiRun.latencyMs = latencyMs;
      await aiRun.save();

      // Persist Draft AiResult (BR-03: Never visible to patient before specialist sign-off)
      const aiResult = new AiResult({
        run: aiRun._id,
        case: scanCase._id,
        findings: rawResult.findings,
        artifactKeys: rawResult.artifacts || [],
        lowConfidence: Boolean(rawResult.lowConfidence),
        modelName: rawResult.modelName,
        modelVersion: rawResult.modelVersion,
        summary: rawResult.summary || '',
        isDraft: true,
      });
      await aiResult.save();

      // Transition case to in_review
      scanCase.status = 'in_review';
      await scanCase.save();

      return {
        status: 'in_review',
        runId: requestId,
        aiResult,
      };
    } catch (err) {
      aiRun.status = 'failed';
      aiRun.finishedAt = new Date();
      aiRun.error = {
        code: 'DISPATCH_ERROR',
        message: err.message,
      };
      await aiRun.save();

      scanCase.status = 'ai_failed';
      await scanCase.save();

      throw err;
    }
  }

  /**
   * Process async callback from AI service (POST /api/ai/v1/runs/:runId/result)
   */
  static async handleAsyncResult(runId, rawResult, claims) {
    const aiRun = await AiRun.findOne({ requestId: runId });
    if (!aiRun) throw new Error(`AiRun ${runId} not found`);

    const scanCase = await ScanCase.findById(aiRun.case);
    if (!scanCase) throw new Error(`ScanCase for run ${runId} not found`);

    // The verified token must describe exactly this run, its service and its case, and the run
    // must still be waiting. A result for any other run or case is refused before any state changes.
    if (!claims || claims.runId !== aiRun.requestId || claims.serviceCode !== aiRun.serviceCode
      || claims.caseNo !== scanCase.caseNo) {
      throw Object.assign(new Error('AI service token does not match this run.'), { status: 403 });
    }
    if (aiRun.status !== 'dispatched') {
      throw Object.assign(new Error('This run is not waiting for a result.'), { status: 409 });
    }

    const validation = this.validateAiOutput(rawResult);
    if (!validation.valid) {
      aiRun.status = 'failed';
      aiRun.error = { code: 'INVALID_OUTPUT', message: validation.error };
      await aiRun.save();
      scanCase.status = 'ai_failed';
      await scanCase.save();
      throw new Error(`Invalid AI output: ${validation.error}`);
    }

    aiRun.status = 'completed';
    aiRun.finishedAt = new Date();
    aiRun.latencyMs = rawResult.latencyMs || 1000;
    await aiRun.save();

    const aiResult = new AiResult({
      run: aiRun._id,
      case: scanCase._id,
      findings: rawResult.findings,
      artifactKeys: rawResult.artifacts || [],
      lowConfidence: Boolean(rawResult.lowConfidence),
      modelName: rawResult.modelName,
      modelVersion: rawResult.modelVersion,
      summary: rawResult.summary || '',
      isDraft: true,
    });
    await aiResult.save();

    scanCase.status = 'in_review';
    await scanCase.save();

    return { success: true, caseId: scanCase._id, status: 'in_review' };
  }
}

export default DispatcherService;
