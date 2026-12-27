import Appointment from '../models/Appointment.js';
import { endZoomMeeting, zoomMeetingStarted } from './zoom.service.js';
import logger from '../utils/logger.js';

const duration = 5 * 60_000;

// Only scheduled visits launched by their doctor enter this queue. Keep the
// deadline in Mongo so a server restart or a second host click cannot reset it.
export async function checkNextMeeting(now = new Date()) {
  const until = new Date(+now + 60_000);
  const item = await Appointment.findOneAndUpdate({
    zoomCheckAt: { $lte: now }, zoomEndedAt: null, mode: 'Online', provider: 'zoom',
    testName: { $ne: 'AskDoc consultation' }, guestUser: null,
  }, { $set: { zoomCheckAt: until } }, {
    new: true, sort: { zoomCheckAt: 1 }, timestamps: false,
  }).select('meetingId status zoomEndsAt +zoomWatchUntil');
  if (!item) return false;
  const lease = { _id: item._id, meetingId: item.meetingId, zoomCheckAt: until };
  const save = update => Appointment.updateOne(lease, update, { timestamps: false });
  const clear = { zoomWatchUntil: 1, zoomCheckAt: 1 };
  try {
    if (item.zoomEndsAt) {
      if (item.zoomEndsAt > now) {
        await save({ $set: { zoomCheckAt: item.zoomEndsAt } });
      } else {
        // On a retry the host or a previous request may already have ended the call.
        if (+now - item.zoomEndsAt < 5000 || await zoomMeetingStarted(item.meetingId)) {
          await endZoomMeeting(item.meetingId);
        }
        // Preserve an earlier cancellation or a completed prescription.
        const done = { $set: { zoomEndedAt: now }, $unset: clear };
        const result = await Appointment.updateOne({ ...lease, status: 'Accepted' },
          { ...done, $set: { ...done.$set, status: 'Completed', completedAt: now, completionDueAt: now } });
        if (!result.matchedCount) await save(done);
      }
    } else if (await zoomMeetingStarted(item.meetingId)) {
      const deadline = new Date(+now + duration);
      await save({ $set: { zoomEndsAt: deadline, zoomCheckAt: deadline }, $unset: { zoomWatchUntil: 1 } });
    } else if (item.zoomWatchUntil <= now || item.status !== 'Accepted') {
      await save({ $unset: clear });
    } else {
      await save({ $set: { zoomCheckAt: new Date(+now + 3000) } });
    }
  } catch {
    const overdue = now - (item.zoomEndsAt || item.zoomWatchUntil);
    if (overdue > 12 * 3600_000) {
      logger.error('Zoom consultation could not be closed. Review meeting status.', { appointmentId: item._id });
      await save({ $unset: clear });
    } else {
      logger.warn('Zoom consultation timer will retry', { appointmentId: item._id });
      await save({ $set: { zoomCheckAt: new Date(+now + (overdue > 60_000 ? 60_000 : 5000)) } });
    }
  }
  return true;
}

export function startZoomLimitWorker() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      for (let n = 0; n < 25 && await checkNextMeeting(); n++) { /* drain due work */ }
    } catch {
      logger.warn('Zoom timer queue unavailable');
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(tick, 1000);
  timer.unref();
  return timer;
}
