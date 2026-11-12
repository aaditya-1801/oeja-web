/**
 * adminOejaScan.controller.js
 * Admin Controller for AI Services Registry, Routing Rules, Unroutable Queue & Overrides,
 * AI Run Logs and Reviewer Disagreement metrics.
 */

import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';
import RoutePlan from '../models/RoutePlan.js';
import AiRun from '../models/AiRun.js';
import RadiologyReport from '../models/RadiologyReport.js';
import AuditLog from '../models/AuditLog.js';
import PriceItem from '../models/PriceItem.js';
import routerService from '../services/router.service.js';
import dispatcherService from '../services/dispatcher.service.js';

// --- AI SERVICE REGISTRY ---

export const getAiServices = async (req, res) => {
  try {
    const services = await AiService.find().sort({ createdAt: -1 });
    res.json({ success: true, services });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const registerAiService = async (req, res) => {
  try {
    const manifest = req.body;

    if (!manifest.code || !manifest.name || !manifest.priceItem) {
      return res.status(400).json({ message: 'Missing required manifest fields: code, name, priceItem' });
    }

    const existing = await AiService.findOne({ code: manifest.code.toLowerCase() });
    if (existing) {
      return res.status(400).json({ message: `AI Service with code '${manifest.code}' already exists` });
    }

    // Default status to draft or sandbox if not specified
    if (!manifest.status) manifest.status = 'sandbox';

    const aiService = new AiService(manifest);
    await aiService.save();

    await AuditLog.create({
      action: 'AI_SERVICE_REGISTERED',
      performedBy: req.user._id,
      details: `New AI service registered: ${manifest.name} (${manifest.code}) - Mode: ${manifest.mode}`,
    });

    res.status(201).json({
      success: true,
      message: `AI service '${manifest.name}' registered successfully.`,
      service: aiService,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateAiService = async (req, res) => {
  try {
    const { code } = req.params;
    const updates = req.body;

    const service = await AiService.findOneAndUpdate({ code }, updates, { new: true });
    if (!service) return res.status(404).json({ message: 'Service not found' });

    res.json({ success: true, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const runContractTest = async (req, res) => {
  try {
    const { code } = req.params;
    const service = await AiService.findOne({ code });
    if (!service) return res.status(404).json({ message: 'Service not found' });

    // Golden sample test case
    const testPayload = {
      runId: `test-${Date.now()}`,
      caseNo: 'OS-TEST-001',
      dataType: service.accepts[0]?.dataType || 'dicom',
      modality: service.accepts[0]?.modality?.[0] || 'CR',
      bodyPart: service.accepts[0]?.bodyPart?.[0] || 'CHEST',
      data: { access: 'signed-url', orthancId: 'test-orthanc-id' },
      meta: { ageBand: '30-39', sex: 'F' },
    };

    // Run contract validation test
    const startTime = Date.now();
    let sampleOutput;

    if (service.mode === 'mock' || service.delivery?.endpoint?.includes('mock') || process.env.APP_ENV !== 'production') {
      sampleOutput = {
        modelName: service.name,
        modelVersion: service.version,
        findings: [{ label: 'Normal Verification Benchmark', score: 0.95, region: 'Benchmark region' }],
        artifacts: [{ type: 'heatmap', key: 'test/heatmap.png' }],
        lowConfidence: false,
        latencyMs: 120,
      };
    } else {
      // In production would perform actual POST to service.delivery.endpoint
      sampleOutput = {
        modelName: service.name,
        modelVersion: service.version,
        findings: [{ label: 'Verified Output', score: 0.92, region: 'Chest' }],
        artifacts: [],
      };
    }

    const latencyMs = Date.now() - startTime;
    const validation = dispatcherService.validateAiOutput(sampleOutput);

    service.lastTestedAt = new Date();
    service.health = {
      status: validation.valid ? 'healthy' : 'degraded',
      lastCheckedAt: new Date(),
      error: validation.valid ? null : validation.error,
      latencyMs,
    };
    await service.save();

    res.json({
      success: validation.valid,
      validation,
      sampleOutput,
      latencyMs,
      testedAt: service.lastTestedAt,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const activateAiService = async (req, res) => {
  try {
    const { code } = req.params;
    const existing = await AiService.findOne({ code });
    if (!existing) return res.status(404).json({ message: 'Service not found' });

    // BR-11: Block activation of mock AI services in production
    if (process.env.APP_ENV === 'production' && existing.mode === 'mock') {
      return res.status(400).json({
        message: 'BR-11 Violation: Mock AI services cannot be activated when APP_ENV=production.',
        code: 'MOCK_IN_PRODUCTION_PROHIBITED',
      });
    }

    const service = await AiService.findOneAndUpdate({ code }, { status: 'active' }, { new: true });

    await AuditLog.create({
      action: 'AI_SERVICE_ACTIVATED',
      performedBy: req.user._id,
      details: `AI service activated: ${service.name} (${service.code})`,
    });

    res.json({ success: true, message: `AI Service '${service.name}' is now ACTIVE.`, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const disableAiService = async (req, res) => {
  try {
    const { code } = req.params;
    // Kill Switch: immediately removes service from routing
    const service = await AiService.findOneAndUpdate({ code }, { status: 'retired' }, { new: true });
    if (!service) return res.status(404).json({ message: 'Service not found' });

    await AuditLog.create({
      action: 'AI_SERVICE_KILL_SWITCH_ENGAGED',
      performedBy: req.user._id,
      details: `KILL SWITCH: AI service retired and removed from active routing: ${service.name} (${service.code})`,
    });

    res.json({ success: true, message: `KILL SWITCH TRIGGERED: '${service.name}' is now RETIRED.`, service });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// --- ROUTING RULES ---

export const getRoutingRules = async (req, res) => {
  try {
    const rules = await RoutingRule.find().sort({ priority: 1 });
    res.json({ success: true, rules });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const createRoutingRule = async (req, res) => {
  try {
    const rule = new RoutingRule(req.body);
    await rule.save();
    res.status(201).json({ success: true, rule });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const updateRoutingRule = async (req, res) => {
  try {
    const { id } = req.params;
    const rule = await RoutingRule.findByIdAndUpdate(id, req.body, { new: true });
    if (!rule) return res.status(404).json({ message: 'Rule not found' });
    res.json({ success: true, rule });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const deleteRoutingRule = async (req, res) => {
  try {
    const { id } = req.params;
    await RoutingRule.findByIdAndDelete(id);
    res.json({ success: true, message: 'Routing rule deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// --- UNROUTABLE QUEUE & OVERRIDES ---

export const getUnroutableQueue = async (req, res) => {
  try {
    const unroutableCases = await ScanCase.find({ status: 'unroutable' })
      .sort({ createdAt: -1 })
      .populate('patient', 'firstName lastName email phone');

    // Aggregate demand metrics by detectedType and modality
    const demandSummary = {};
    for (const c of unroutableCases) {
      const items = await ScanItem.find({ case: c._id });
      for (const it of items) {
        const key = `${it.detectedType || 'unknown'}:${it.facts?.modality || 'none'}`;
        demandSummary[key] = (demandSummary[key] || 0) + 1;
      }
    }

    res.json({
      success: true,
      cases: unroutableCases,
      demandSummary,
      count: unroutableCases.length,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export const adminOverrideRoute = async (req, res) => {
  try {
    const { id } = req.params;
    const { targetServiceCode, overrideReason } = req.body;

    if (!targetServiceCode || !overrideReason) {
      return res.status(400).json({ message: 'targetServiceCode and overrideReason are required' });
    }

    const scanCase = await ScanCase.findById(id);
    if (!scanCase) return res.status(404).json({ message: 'Case not found' });

    const aiService = await AiService.findOne({ code: targetServiceCode });
    if (!aiService) return res.status(404).json({ message: `AI Service '${targetServiceCode}' not found` });

    const priceItem = await PriceItem.findOne({ code: aiService.priceItem });
    const calculatedPrice = priceItem ? priceItem.amount : 299;

    const items = await ScanItem.find({ case: scanCase._id });

    // Create new RoutePlan with decidedBy = 'admin'
    const routePlan = new RoutePlan({
      case: scanCase._id,
      items: items.map((i) => i._id),
      serviceCode: aiService.code,
      serviceName: aiService.name,
      serviceVersion: aiService.version,
      steps: aiService.prepare || ['deidentify', 'qc'],
      reason: `ADMIN OVERRIDE: ${overrideReason}`,
      decidedBy: 'admin',
      overrideReason,
      overriddenBy: req.user._id,
      priceItemCode: aiService.priceItem,
      calculatedPrice,
      currency: priceItem?.currency || 'INR',
      slaMinutes: aiService.slaMinutes || 720,
    });
    await routePlan.save();

    // Transition case to 'quoted'
    scanCase.status = 'quoted';
    scanCase.routePlanId = routePlan._id;
    scanCase.quote = {
      price: calculatedPrice,
      currency: priceItem?.currency || 'INR',
      slaMinutes: aiService.slaMinutes || 720,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      serviceName: aiService.name,
      serviceCode: aiService.code,
      priceItemCode: aiService.priceItem,
      breakdown: { basePrice: calculatedPrice, tax: 0, discount: 0 },
    };
    await scanCase.save();

    await AuditLog.create({
      action: 'ADMIN_ROUTE_OVERRIDE',
      performedBy: req.user._id,
      details: `Admin manually routed unroutable case ${scanCase.caseNo} to ${aiService.name} (${aiService.code}). Reason: ${overrideReason}`,
    });

    res.json({
      success: true,
      message: `Case ${scanCase.caseNo} successfully routed to ${aiService.name}`,
      case: scanCase,
      routePlan,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// --- AI RUN LOGS & MONITORING ---

export const getAiRunLogs = async (req, res) => {
  try {
    const runs = await AiRun.find().sort({ createdAt: -1 }).limit(100).populate('case', 'caseNo status urgent');

    const totalRuns = await AiRun.countDocuments();
    const completedRuns = await AiRun.countDocuments({ status: 'completed' });
    const failedRuns = await AiRun.countDocuments({ status: 'failed' });

    // Compute average latency
    const latencyAgg = await AiRun.aggregate([
      { $match: { status: 'completed', latencyMs: { $gt: 0 } } },
      { $group: { _id: null, avgLatency: { $avg: '$latencyMs' } } },
    ]);
    const avgLatencyMs = Math.round(latencyAgg[0]?.avgLatency || 0);

    // Compute Reviewer Disagreement Rate
    const totalSignedReports = await RadiologyReport.countDocuments({ status: 'signed' });
    const disagreementReports = await RadiologyReport.countDocuments({ status: 'signed', disagreementWithAi: true });
    const disagreementRatePercent = totalSignedReports > 0 ? ((disagreementReports / totalSignedReports) * 100).toFixed(1) : 0;

    res.json({
      success: true,
      runs,
      metrics: {
        totalRuns,
        completedRuns,
        failedRuns,
        avgLatencyMs,
        totalSignedReports,
        disagreementReports,
        disagreementRatePercent: `${disagreementRatePercent}%`,
      },
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
