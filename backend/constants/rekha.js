// Reserved value for inventory shared across departments using the hospital's
// default capacity. Hospital validation forbids this from being a department.
export const SHARED_CAPACITY_DEPARTMENT_KEY = '__shared__';

export const REKHA_SERVICE_TYPES = Object.freeze([
  'hospital_visit',
  'report_pickup',
  'park_walk',
  'approved_addon',
]);

export const REKHA_SERVICE_LABELS = Object.freeze({
  hospital_visit: 'Core Hospital Visit',
  report_pickup: 'Report Collection & Drop',
  park_walk: 'Park Walk (Approved Add-on)',
  approved_addon: 'Oeja Approved Add-on',
});

export const REKHA_BOOKING_MODES = Object.freeze(['instant', 'scheduled']);

export const REKHA_TRAVEL_MODES = Object.freeze(['cab', 'auto', 'ambulance', 'own_vehicle']);

export const REKHA_VISIT_STATUSES = Object.freeze([
  'unassigned',
  'assigned',
  'on_the_way',
  'met_patient',
  'checked_in',
  'at_hospital',
  'in_queue',
  'in_progress',
  'test_done',
  'leaving',
  'pending_closure_confirmation',
  'closure_disputed',
  'service_ended',
  'completed',
  'closed',
]);

export const REKHA_CLOSURE_AUTO_CONFIRM_MS = 24 * 60 * 60 * 1000;
export const REKHA_CLOSURE_REMINDER_1_MS = 15 * 60 * 1000;
export const REKHA_CLOSURE_REMINDER_2_MS = 2 * 60 * 60 * 1000;

export const REKHA_AGE_BRACKETS = Object.freeze([
  { id: '18-25', label: '18–25 yrs', min: 18, max: 25 },
  { id: '26-35', label: '26–35 yrs', min: 26, max: 35 },
  { id: '36-50', label: '36–50 yrs', min: 36, max: 50 },
  { id: '50+', label: '50+ yrs', min: 50, max: 80 },
]);

export const REKHA_BLUEPRINT_TIMELINE = Object.freeze([
  { key: 'booked', label: 'Booked' },
  { key: 'locked', label: 'Locked' },
  { key: 'on_the_way', label: 'Worker on the way' },
  { key: 'met_patient', label: 'Met patient, timer starts' },
  { key: 'at_hospital', label: 'At hospital' },
  { key: 'in_queue', label: 'In queue' },
  { key: 'test_done', label: 'Test done' },
  { key: 'leaving', label: 'Leaving' },
  { key: 'service_ended', label: 'Dropped, service ended' },
  { key: 'closed', label: 'Bill, ABHA & ratings' },
]);

export const REKHA_DEFAULT_HOURLY_CONFIG = Object.freeze({
  upToThreeHoursDayPaise: 10000,   // ₹100/hr (before 8 PM, <= 3 hrs)
  upToThreeHoursNightPaise: 12500, // ₹125/hr (after 8 PM, <= 3 hrs)
  overThreeHoursDayPaise: 8000,    // ₹80/hr  (before 8 PM, > 3 hrs, from hour zero)
  overThreeHoursNightPaise: 10000, // ₹100/hr (after 8 PM, > 3 hrs, from hour zero)
  nightStartHour: 20,              // 8:00 PM
  nightEndHour: 6,                 // 6:00 AM (configurable before launch)
  graceMinutesUpToTwoHours: 0,     // <= 2 hrs: None
  graceMinutesTwoToSixHours: 10,   // 2 to 6 hrs: 10 min free
  graceMinutesOverSixHours: 20,    // > 6 hrs: 20 min free
  extraBlockMinutes: 30,           // Half-hour blocks; any fraction counts as full block
  rateDiscountThresholdHours: 3,   // > 3 hrs unlocks the discounted hourly rate from hour zero
  prepayThresholdHours: 2,         // 1-2 hrs upfront booking deposit; extra hours paid at End Job
  prepayHoursOverThreshold: 2,     // Cap upfront deposit at 2 hours (1h booking -> 1h, >=2h -> 2h)
  tripProtectionFeePaise: 1500,    // ₹15 transparent insurance fee paid by family
  platformFeeBps: 1500,            // 15% draft platform fee
  defaultLockLeadMinutes: 120,     // 2 hours before scheduled start
  workerFreeCancelWindowMinutes: 4,
  workerLateCancelPenaltyHours: 4,
  maxContinuousShiftHours: 8,
  mandatoryBreakHours: 5,
  handoverOverlapMinutes: 5,
  payoutCycleDays: 30,             // Configurable: 30/31 days or 7 days weekly
  overtimeMultiplierBps: 12500,    // 1.25x past 8 hrs if handover delayed
  gigWorkerFundBps: 0,             // Configurable pending SSC 2020 legal confirmation
  addonPricesPaise: Object.freeze({
    report_pickup: 10000,
    park_walk: 8000,
    approved_addon: 10000,
  }),
});
