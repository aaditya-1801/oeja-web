/**
 * router.service.js
 * Rule Engine for matching ScanItem facts against AiService manifests and RoutingRule priorities.
 */

import AiService from '../models/AiService.js';
import RoutingRule from '../models/RoutingRule.js';
import RoutePlan from '../models/RoutePlan.js';
import PriceItem from '../models/PriceItem.js';
import ScanCase from '../models/ScanCase.js';

export class RouterService {
  /**
   * Route a case based on its items and detected facts
   * @param {Object} scanCase Mongoose ScanCase document
   * @param {Array} items Array of ScanItem documents
   */
  static async routeCase(scanCase, items) {
    if (!items || items.length === 0) {
      scanCase.status = 'unroutable';
      await scanCase.save();
      return { status: 'unroutable', reason: 'No items found in case.' };
    }

    // Aggregate facts from all items in this case
    const detectedTypes = new Set(items.map((i) => i.detectedType));
    const modalities = new Set(items.map((i) => i.facts?.modality).filter(Boolean));
    const bodyParts = new Set(items.map((i) => i.facts?.bodyPart).filter(Boolean));
    const allSeries = items.flatMap((i) => i.facts?.series || []);
    const seriesDescriptions = allSeries.map((s) => (s.seriesDescription || '').toUpperCase());

    const isDev = process.env.NODE_ENV !== 'production' || process.env.APP_ENV !== 'production';
    const allowedStatuses = isDev ? ['active', 'sandbox'] : ['active'];

    // 1. Fetch active AI services
    const activeServices = await AiService.find({ status: { $in: allowedStatuses } }).lean();

    // 2. Fetch active Routing Rules sorted by priority (lowest number = highest priority)
    const routingRules = await RoutingRule.find({ active: true }).sort({ priority: 1 }).lean();

    let matchedService = null;
    let matchedRule = null;
    let matchReason = '';
    let missingRequiredSeries = [];

    // Evaluate rules first
    for (const rule of routingRules) {
      const candidateService = activeServices.find((s) => s.code === rule.serviceCode);
      if (!candidateService) continue;

      const ruleCond = rule.conditions || {};
      let ruleMatches = true;

      if (ruleCond.dataType && !detectedTypes.has(ruleCond.dataType)) {
        ruleMatches = false;
      }
      if (ruleCond.modality && ruleCond.modality.length > 0) {
        const hasModality = ruleCond.modality.some((m) => modalities.has(m));
        if (!hasModality) ruleMatches = false;
      }
      if (ruleCond.bodyPart && ruleCond.bodyPart.length > 0) {
        const hasBodyPart = ruleCond.bodyPart.some((b) => bodyParts.has(b));
        if (!hasBodyPart) ruleMatches = false;
      }

      if (ruleMatches) {
        matchedService = candidateService;
        matchedRule = rule;
        matchReason = `Matched Routing Rule #${rule.priority} (${rule.description || rule.serviceCode}) for ${[...modalities].join('/')} ${[...bodyParts].join('/')}`;
        break;
      }
    }

    // If not matched by explicit routing rules, match directly against AiService accepts manifests
    if (!matchedService) {
      for (const service of activeServices) {
        for (const spec of service.accepts || []) {
          const typeMatches = detectedTypes.has(spec.dataType);
          const modalityMatches = !spec.modality?.length || spec.modality.some((m) => modalities.has(m));
          const bodyPartMatches = !spec.bodyPart?.length || spec.bodyPart.some((b) => bodyParts.has(b));

          if (typeMatches && modalityMatches && bodyPartMatches) {
            matchedService = service;
            matchReason = `Direct match on ${service.name} manifest (${spec.dataType} / ${spec.modality?.join(',') || 'ANY'} / ${spec.bodyPart?.join(',') || 'ANY'})`;
            break;
          }
        }
        if (matchedService) break;
      }
    }

    // 3. If no matching service found -> UNROUTABLE (BR-05: never charged, never lost)
    if (!matchedService) {
      scanCase.status = 'unroutable';
      await scanCase.save();
      return {
        status: 'unroutable',
        reason: `No active AI service currently accepts ${[...detectedTypes].join(', ')} with modalities ${[...modalities].join(', ')}`,
      };
    }

    // 4. Check for required series (e.g. Brain MRI requires ["T2", "FLAIR"])
    for (const spec of matchedService.accepts || []) {
      if (spec.requiredSeries && spec.requiredSeries.length > 0) {
        for (const reqSeries of spec.requiredSeries) {
          const found = seriesDescriptions.some((desc) => desc.includes(reqSeries.toUpperCase()));
          if (!found) {
            missingRequiredSeries.push(reqSeries);
          }
        }
      }
    }

    if (missingRequiredSeries.length > 0) {
      scanCase.status = 'needs_more';
      scanCase.needsMoreDetails = {
        neededSeries: missingRequiredSeries,
        reason: `Service '${matchedService.name}' requires additional series before analysis can proceed.`,
        message: `Please upload the missing series (${missingRequiredSeries.join(', ')}) to continue your analysis.`,
      };
      await scanCase.save();

      return {
        status: 'needs_more',
        missingSeries: missingRequiredSeries,
        service: matchedService.code,
      };
    }

    // 5. Look up server-side PriceItem (BR-04: server-side pricing only)
    const priceItem = await PriceItem.findOne({ code: matchedService.priceItem, isActive: true });
    const calculatedPrice = priceItem ? priceItem.amount : 299; // Fallback placeholder if not seeded
    const currency = priceItem ? priceItem.currency : 'INR';

    // 6. Persist RoutePlan
    const routePlan = new RoutePlan({
      case: scanCase._id,
      items: items.map((i) => i._id),
      serviceCode: matchedService.code,
      serviceName: matchedService.name,
      serviceVersion: matchedService.version,
      steps: matchedService.prepare || ['deidentify', 'qc'],
      ruleId: matchedRule ? matchedRule._id : null,
      reason: matchReason,
      decidedBy: 'auto',
      priceItemCode: matchedService.priceItem,
      calculatedPrice,
      currency,
      slaMinutes: matchedService.slaMinutes || 720,
    });
    await routePlan.save();

    // 7. Update ScanCase to 'quoted'
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48-hour quote validity
    const dueAt = new Date(Date.now() + (matchedService.slaMinutes || 720) * 60 * 1000);

    scanCase.status = 'quoted';
    scanCase.dueAt = dueAt;
    scanCase.routePlanId = routePlan._id;
    scanCase.quote = {
      price: calculatedPrice,
      currency,
      slaMinutes: matchedService.slaMinutes || 720,
      expiresAt,
      serviceName: matchedService.name,
      serviceCode: matchedService.code,
      priceItemCode: matchedService.priceItem,
      breakdown: {
        basePrice: calculatedPrice,
        tax: 0,
        discount: 0,
      },
    };
    await scanCase.save();

    return {
      status: 'quoted',
      quote: scanCase.quote,
      routePlan,
    };
  }
}

export default RouterService;
