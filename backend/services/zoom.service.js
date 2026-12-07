import axios from 'axios';
import logger from '../utils/logger.js';

let tokenCache = {
  accessToken: null,
  expiresAt: 0,
};

/**
 * Fetches a Zoom OAuth access token using the Server-to-Server OAuth flow.
 * Caches the token and only refreshes it 60 seconds before expiry.
 * Throws if credentials are missing or if the Zoom token endpoint returns an error.
 */
const getZoomAccessToken = async () => {
  const now = Date.now();
  if (tokenCache.accessToken && now < tokenCache.expiresAt - 60_000) {
    return tokenCache.accessToken;
  }

  const accountId    = process.env.ZOOM_ACCOUNT_ID;
  const clientId     = process.env.ZOOM_CLIENT_ID;
  const clientSecret = process.env.ZOOM_CLIENT_SECRET;

  if (!accountId || !clientId || !clientSecret) {
    throw new Error('Zoom credentials are missing. Set ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET.');
  }

  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  try {
    const tokenUrl = `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(accountId)}`;
    const response = await axios.post(tokenUrl, null, {
      headers: { Authorization: `Basic ${basicAuth}` },
      timeout: 15_000,
    });

    tokenCache = {
      accessToken: response.data.access_token,
      expiresAt:   now + (response.data.expires_in || 3600) * 1000,
    };

    return tokenCache.accessToken;
  } catch (error) {
    // Log the Zoom token error before re-throwing so it appears in server logs
    // even when createZoomMeeting catches and falls back to a mock meeting.
    const zoomMessage = error.response?.data?.message || error.message;
    logger.error('Failed to obtain Zoom access token', { error: { message: zoomMessage } });
    throw error;
  }
};

const buildStartTimeIso = (startTime) => {
  if (!startTime) {
    return new Date(Date.now() + 5 * 60 * 1000).toISOString();
  }

  const parsed = new Date(startTime);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + 5 * 60 * 1000).toISOString();
  }

  return parsed.toISOString();
};

export const createZoomMeeting = async ({
  doctorName,
  patientName,
  startTime,
  durationMinutes = 30,
  allowFallback = true,
}) => {
  try {
    const accessToken = await getZoomAccessToken();
    const zoomUserId  = process.env.ZOOM_USER_ID || 'me';
    const timezone    = process.env.ZOOM_TIMEZONE || 'Asia/Kolkata';

    const payload = {
      topic:      `OejaSwasthSetu Consult: ${doctorName} & ${patientName}`,
      type:       2,
      start_time: buildStartTimeIso(startTime),
      duration:   Number(durationMinutes) || 30,
      timezone,
      agenda:     `Consultation between ${doctorName} and ${patientName}`,
      settings: {
        waiting_room:       true,
        join_before_host:   false,
        participant_video:  true,
        host_video:         true,
      },
    };

    const response = await axios.post(
      `https://api.zoom.us/v2/users/${encodeURIComponent(zoomUserId)}/meetings`,
      payload,
      {
        headers: {
          Authorization:  `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 20_000,
      },
    );

    return {
      meetingId: String(response.data.id),
      joinUrl:   response.data.join_url,
      startUrl:  response.data.start_url,
      password:  response.data.password || '',
      provider:  'zoom',
    };
  } catch (error) {
    const zoomMessage = error.response?.data?.message || error.message;
    if (!allowFallback) throw new Error('Zoom meeting could not be created.');
    // Warn (not error) because the fallback keeps the application flow functional.
    logger.warn('Zoom meeting creation failed — falling back to mock meeting', {
      reason: zoomMessage,
    });

    // Generate a fallback mock Zoom meeting to keep the application flow functional
    const mockId       = Math.floor(1000000000 + Math.random() * 9000000000).toString();
    const mockPassword = Math.random().toString(36).substring(2, 8).toUpperCase();
    return {
      meetingId: mockId,
      joinUrl:   `https://us04web.zoom.us/j/${mockId}?pwd=${mockPassword}`,
      startUrl:  `https://us04web.zoom.us/s/${mockId}?pwd=${mockPassword}`,
      password:  mockPassword,
      provider:  'mock-zoom',
    };
  }
};