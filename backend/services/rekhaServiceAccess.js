import { REKHA_SERVICE_TYPES } from '../constants/rekha.js';

// Older clients saved the helper's choices in requestedServices while the
// assignment engine used approvedServices. Preserve both saved lists for a
// verified helper until a service-selection update brings them into sync.
export function effectiveApprovedServices(helper) {
  if (helper.verificationStatus && helper.verificationStatus !== 'Approved') return [];
  const approved = helper.approvedServices ?? [];
  if (helper.approvedServicesExplicit && approved.length === 0) return [];
  const requested = helper.verificationStatus === 'Approved' ? helper.requestedServices ?? [] : [];
  const selected = REKHA_SERVICE_TYPES.filter(service => approved.includes(service) || requested.includes(service));
  return selected.length ? selected : ['hospital_visit'];
}

export function canServeRekhaService(helper, service = 'hospital_visit') {
  return !!helper && effectiveApprovedServices(helper).includes(service);
}

// Match the same effective list in directory queries before applying limits.
export function helperServiceFilter(service) {
  if (!REKHA_SERVICE_TYPES.includes(service)) return { _id: null };
  const eligible = [
    { approvedServices: service },
    { requestedServices: service, $or: [
      { 'approvedServices.0': { $exists: true } },
      { approvedServicesExplicit: { $ne: true } },
    ] },
  ];
  if (service === 'hospital_visit') eligible.push({
    approvedServicesExplicit: { $ne: true },
    'approvedServices.0': { $exists: false },
    'requestedServices.0': { $exists: false },
  });
  return { $or: eligible };
}

// Default hours were assigned to every new profile, even when the helper
// had never chosen a schedule. A custom legacy schedule or an explicit
// setting is an actual availability limit.
export function usesWorkingHoursLimit(hours) {
  if (!hours) return false;
  if (typeof hours.restrictRequests === 'boolean') return hours.restrictRequests;
  const days = hours.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6];
  return (hours.start ?? '07:00') !== '07:00'
    || (hours.end ?? '21:00') !== '21:00'
    || ![0, 1, 2, 3, 4, 5, 6].every(day => days.includes(day));
}

export function presentWorkingHours(hours) {
  return {
    start: hours?.start ?? '07:00',
    end: hours?.end ?? '21:00',
    daysOfWeek: hours?.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
    restrictRequests: usesWorkingHoursLimit(hours),
  };
}
