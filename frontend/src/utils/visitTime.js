export function startOfVisit(visit) {
  if (visit.testName === 'AskDoc consultation') return Date.parse(visit.date);
  return Date.parse(String(visit.date).slice(0, 10) + 'T' + visit.timeSlot + ':00+05:30');
}

export const upcomingVisit = (visit, now) =>
  ['Scheduled', 'Accepted'].includes(visit.status) && startOfVisit(visit) > now;

export const liveVisit = (visit, now) => visit.mode === 'Online' && visit.status === 'Accepted' &&
  (visit.zoomEndsAt ? Date.parse(visit.zoomEndsAt) :
    startOfVisit(visit) + (visit.testName === 'AskDoc consultation' ? visit.durationMinutes || 30 : 5) * 60000) > now;
