import EmergencyRequest from '../models/EmergencyRequest.js';
import User from '../models/User.js';
import Volunteer from '../models/Volunteer.js';
import VolunteerPushDevice from '../models/VolunteerPushDevice.js';
import { RefreshToken } from '../src/modules/auth/models.js';
import logger from '../utils/logger.js';
import { startResilientWorkerLoop } from '../utils/rekhaWorkerLoop.js';

const EXPO_URL = 'https://exp.host/--/api/v2/push';
const OFFER_ALERT_MS = 5 * 60_000;
const LEASE_MS = 30_000;
const MAX_ATTEMPTS = 4;

const deviceFilter = ({ _id, familyId, expoToken }) => ({ _id, familyId, expoToken });

async function requestExpo(fetchImpl, endpoint, body) {
  const accessToken = process.env.EXPO_ACCESS_TOKEN;
  const response = await fetchImpl(`${EXPO_URL}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) {
    const error = new Error(`Expo Push Service returned HTTP ${response.status}`);
    error.retryable = response.status === 429 || response.status >= 500;
    throw error;
  }
  return (await response.json()).data;
}

async function getActiveDevices(volunteerId, now) {
  const volunteer = await Volunteer.findById(volunteerId).select('user').lean();
  if (!volunteer) return [];
  const approved = await User.exists({ _id: volunteer.user, role: 'Volunteer', status: 'Approved', isActive: true });
  if (!approved) return [];
  const devices = await VolunteerPushDevice.find({ userId: volunteer.user, expiresAt: { $gt: now } }).lean();
  if (!devices.length) return [];
  const families = await RefreshToken.distinct('familyId', {
    userId: volunteer.user, familyId: { $in: devices.map((device) => device.familyId) },
    state: 'active', mfa: true, expiresAt: { $gt: now },
  });
  const activeFamilies = new Set(families);
  return devices.filter((device) => activeFamilies.has(device.familyId));
}

async function deliverAlert(fetchImpl, offer, now) {
  const devices = await getActiveDevices(offer.volunteer, now);
  if (!devices.length) return;
  const ttl = Math.max(1, Math.floor((offer.notifiedAt.getTime() + OFFER_ALERT_MS - now.getTime()) / 1000));
  const tickets = await requestExpo(fetchImpl, 'send', devices.map(({ expoToken }) => ({
    to: expoToken,
    title: 'Volunteer needed nearby',
    body: 'Open SwasthSetu to review the emergency offer.',
    data: { type: 'volunteer-dispatch' },
    channelId: 'volunteer-dispatch',
    priority: 'high',
    sound: 'default',
    ttl,
  })));
  if (!Array.isArray(tickets) || tickets.length !== devices.length) throw new Error('Unexpected Expo push ticket response');

  await Promise.all(devices.map((device, index) => {
    const ticket = tickets[index];
    const filter = deviceFilter(device);
    if (ticket?.details?.error === 'DeviceNotRegistered') return VolunteerPushDevice.deleteOne(filter);
    if (ticket?.status === 'ok' && typeof ticket.id === 'string') {
      return VolunteerPushDevice.updateOne(filter, {
        $set: { receiptId: ticket.id, receiptCheckAt: new Date(now.getTime() + 15 * 60_000) },
      });
    }
    logger.warn('Expo rejected a volunteer push ticket', { errorCode: ticket?.details?.error });
    return undefined;
  }));
}

async function checkReceipts(fetchImpl, now) {
  const devices = await VolunteerPushDevice.find({ receiptCheckAt: { $lte: now } }).limit(100).lean();
  if (!devices.length) return;
  const receipts = await requestExpo(fetchImpl, 'getReceipts', { ids: devices.map(({ receiptId }) => receiptId) });
  if (!receipts || typeof receipts !== 'object') throw new Error('Unexpected Expo push receipt response');

  await Promise.all(devices.map((device) => {
    const filter = { ...deviceFilter(device), receiptId: device.receiptId };
    const receipt = receipts[device.receiptId];
    if (receipt?.details?.error === 'DeviceNotRegistered') return VolunteerPushDevice.deleteOne(filter);
    if (receipt?.status === 'error') logger.warn('Expo reported an undelivered volunteer alert', { errorCode: receipt.details?.error });
    return VolunteerPushDevice.updateOne(filter, { $unset: { receiptId: '', receiptCheckAt: '' } });
  }));
}

export async function processVolunteerPush({ fetchImpl = fetch, now = new Date() } = {}) {
  const pending = {
    action: 'Pending',
    notifiedAt: { $gt: new Date(now.getTime() - OFFER_ALERT_MS) },
    'pushNotification.nextAttemptAt': { $lte: now, $type: 'date' },
    'pushNotification.attempts': { $lt: MAX_ATTEMPTS },
  };
  for (let index = 0; index < 10; index += 1) {
    const emergency = await EmergencyRequest.findOneAndUpdate({
      status: 'Notified', acceptedVolunteer: null, dispatchLogs: { $elemMatch: pending },
    }, {
      $set: { 'dispatchLogs.$.pushNotification.nextAttemptAt': new Date(now.getTime() + LEASE_MS) },
      $inc: { 'dispatchLogs.$.pushNotification.attempts': 1 },
    }, {
      projection: { dispatchLogs: { $elemMatch: pending } },
    }).lean();
    if (!emergency) break;

    const [offer] = emergency.dispatchLogs;
    const attempts = offer.pushNotification.attempts + 1;
    let nextAttemptAt = null;
    try {
      await deliverAlert(fetchImpl, offer, now);
    } catch (error) {
      if (error.retryable !== false && attempts < MAX_ATTEMPTS) {
        nextAttemptAt = new Date(now.getTime() + 5_000 * 2 ** (attempts - 1));
      }
      logger.warn('Volunteer push delivery attempt failed', { emergencyId: emergency._id, attempts, errorName: error.name });
    }
    await EmergencyRequest.updateOne({
      _id: emergency._id,
      dispatchLogs: { $elemMatch: { volunteer: offer.volunteer, 'pushNotification.attempts': attempts } },
    }, { $set: { 'dispatchLogs.$.pushNotification.nextAttemptAt': nextAttemptAt } });
  }

  await checkReceipts(fetchImpl, now).catch((error) => {
    logger.warn('Could not check volunteer push receipts', { errorName: error.name });
  });
}

export const startVolunteerPushWorker = () => startResilientWorkerLoop({
  name: 'Volunteer push notifications',
  intervalMs: 3_000,
  task: () => processVolunteerPush(),
});
