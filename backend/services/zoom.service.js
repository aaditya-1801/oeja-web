import axios from 'axios';
import logger from '../utils/logger.js';

const configuredValue = (key) => {
  const value = process.env[key]?.trim();
  return value && !/^(your[-_ ]|replace[-_ ]|placeholder|changeme|<)/i.test(value) ? value : '';
};
const credentials = () => ({
  accountId: configuredValue('ZOOM_ACCOUNT_ID'),
  clientId: configuredValue('ZOOM_CLIENT_ID'),
  clientSecret: configuredValue('ZOOM_CLIENT_SECRET'),
  host: configuredValue('ZOOM_USER_ID'),
});

export const zoomConfigured = () => Object.values(credentials()).every(Boolean);

export function isZoomUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['zoom.us', 'zoom.com'].some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch { return false; }
}

export const hasZoomMeeting = (appointment) => appointment?.provider === 'zoom' &&
  /^\d+$/.test(appointment.meetingId || '') && isZoomUrl(appointment.meetingLink);

const unavailable = () => Object.assign(new Error('Zoom video is unavailable. Please try again shortly.'), {
  status: 503, code: 'ZOOM_UNAVAILABLE',
});

let token;
let tokenRequest;

export function zoomEndPermissionMissing() {
  return token?.canEnd === false;
}

async function getAccessToken() {
  if (!zoomConfigured()) throw unavailable();
  if (token?.expiresAt > Date.now() + 60_000) return token.value;
  if (!tokenRequest) {
    const { accountId, clientId, clientSecret } = credentials();
    tokenRequest = axios.post('https://zoom.us/oauth/token', null, {
      params: { grant_type: 'account_credentials', account_id: accountId },
      auth: { username: clientId, password: clientSecret },
      timeout: 10_000,
    }).then(({ data }) => {
      if (typeof data?.access_token !== 'string' || !data.access_token) throw unavailable();
      const canEnd = data.scope ? data.scope.split(/\s+/).some(scope =>
        /^(meeting:update:status|meeting:write)(:admin)?$/.test(scope)) : undefined;
      token = { value: data.access_token, canEnd, expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
      return token.value;
    }).finally(() => { tokenRequest = undefined; });
  }
  return tokenRequest;
}

async function zoomRequest(operation, method, path, data) {
  try {
    const accessToken = await getAccessToken();
    const config = { method, url: `https://api.zoom.us/v2${path}`, data, timeout: 15_000,
      headers: { Authorization: `Bearer ${accessToken}` } };
    try {
      return (await axios(config)).data;
    } catch (error) {
      if (error.response?.status !== 401) throw error;
      // Zoom rejected the request before processing it. Refresh the credential once.
      if (token?.value === accessToken) token = undefined;
      config.headers.Authorization = `Bearer ${await getAccessToken()}`;
      return (await axios(config)).data;
    }
  } catch (error) {
    logger.warn('Zoom request unavailable', { operation, status: error.response?.status });
    throw unavailable();
  }
}

export async function createZoomMeeting({ startTime = new Date(), durationMinutes = 30 } = {}) {
  const start = new Date(startTime);
  if (!Number.isFinite(start.getTime())) throw unavailable();
  const response = await zoomRequest('create meeting', 'POST', `/users/${encodeURIComponent(credentials().host)}/meetings`, {
    topic: 'Oeja SwasthSetu video consultation',
    type: 2,
    start_time: start.toISOString(),
    duration: durationMinutes,
    timezone: 'UTC',
    settings: { waiting_room: true, join_before_host: false, participant_video: true, host_video: true, auto_recording: 'none', use_pmi: false },
  });
  const meetingId = String(response?.id ?? '');
  if (!/^\d+$/.test(meetingId) || !isZoomUrl(response?.join_url)) throw unavailable();
  return { meetingId, joinUrl: response.join_url, password: response.password || '', provider: 'zoom' };
}

async function getMeeting(meetingId) {
  if (!/^\d+$/.test(meetingId)) throw unavailable();
  return zoomRequest('get meeting', 'GET', '/meetings/' + meetingId);
}

export async function getZoomHostLink(meetingId) {
  const response = await getMeeting(meetingId);
  if (!isZoomUrl(response?.start_url)) throw unavailable();
  return response.start_url;
}

export async function zoomMeetingStarted(meetingId) {
  return (await getMeeting(meetingId))?.status === 'started';
}

export async function endZoomMeeting(meetingId) {
  if (!/^\d+$/.test(meetingId)) throw unavailable();
  await zoomRequest('end meeting', 'PUT', '/meetings/' + meetingId + '/status', { action: 'end' });
}
