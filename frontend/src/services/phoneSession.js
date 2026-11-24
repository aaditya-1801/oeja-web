import axios from 'axios';

const MARKER = 'oeja:phone-session';
const client = axios.create({ baseURL: import.meta.env?.VITE_API_URL || '/api', withCredentials: true, timeout: 15000 });
let accessToken = null;
let refreshPromise = null;
let epoch = 0;
let onRefresh = () => {};
let onExpired = () => {};

export const hasPhoneSession = () => sessionStorage.getItem(MARKER) === '1';
export const getAccessToken = () => accessToken || localStorage.getItem('token');
export function configurePhoneSession(callbacks) { onRefresh = callbacks.onRefresh; onExpired = callbacks.onExpired; }

export function rememberPhoneSession(token) {
  accessToken = token;
  epoch++;
  sessionStorage.setItem(MARKER, '1'); // Only a non-sensitive restoration hint.
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

export function forgetPhoneSession() {
  epoch++;
  accessToken = null;
  sessionStorage.removeItem(MARKER);
}

const exclusive = operation => globalThis.navigator?.locks
  ? navigator.locks.request('oeja-refresh-cookie', operation)
  : operation();

export function refreshPhoneSession() {
  if (refreshPromise) return refreshPromise;
  const started = epoch;
  refreshPromise = exclusive(async () => {
    if (started !== epoch || !hasPhoneSession()) throw new Error('Session changed');
    try {
      const { data } = await client.post('/auth/phone/refresh', {}, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (started !== epoch) throw new Error('Session changed');
      if (!data.accessToken || !data.user?._id) throw new Error('Invalid session response');
      onRefresh(data);
      return data.accessToken;
    } catch (error) {
      if (started === epoch && [401, 403].includes(error.response?.status)) {
        forgetPhoneSession();
        onExpired();
      }
      throw error;
    }
  }).finally(() => { refreshPromise = null; });
  return refreshPromise;
}

export async function endPhoneSession() {
  if (!hasPhoneSession()) return;
  // Serialize with rotation, including other tabs using the same cookie.
  await exclusive(() => client.post('/auth/phone/logout', {}, { headers: { 'X-Requested-With': 'XMLHttpRequest' } }));
  forgetPhoneSession();
}
