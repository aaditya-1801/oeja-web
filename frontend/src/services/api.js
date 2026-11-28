import axios from 'axios';
import { getAccessToken, hasPhoneSession, refreshPhoneSession } from './phoneSession';
import { requestConsentFromGate } from './consentGateBridge';
// Ensure it points to your backend
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

// The Interceptor: This runs before EVERY request sent to the backend
api.interceptors.request.use(
  (config) => {
    const token = getAccessToken();

    // If a token exists and isn't the string "undefined", attach it!
    if (token && token !== 'undefined') {
      config.headers.Authorization = `Bearer ${token}`;

      // Family context: the profile selected in the dashboard switcher travels on
      // every authenticated request. The backend re-checks that this account
      // actually owns the link, so the header is a hint and never a grant.
      const actingFor = localStorage.getItem('actingFor');
      if (actingFor) config.headers['X-Acting-For'] = actingFor;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(response => response, async error => {
  const request = error.config;

  // Intercept 409 CONSENT_REQUIRED responses, prompt via <ConsentGate/>, and
  // replay the paused request at most once (`_consentRetried = true`).
  if (
    error.response?.status === 409 &&
    error.response?.data?.code === 'CONSENT_REQUIRED' &&
    request &&
    !request._consentRetried
  ) {
    const { type, version } = error.response.data;
    const isActingFor = Boolean(localStorage.getItem('actingFor'));
    const approved = await requestConsentFromGate({ type, version, isActingFor });

    if (approved) {
      request._consentRetried = true;
      return api(request);
    }

    const cancelledError = new Error('Consent declined by user');
    cancelledError.code = 'CONSENT_DECLINED';
    return Promise.reject(cancelledError);
  }

  if (error.response?.status !== 401 || !request || request._retriedPhoneSession ||
      request.url?.startsWith('/auth/') || !hasPhoneSession()) return Promise.reject(error);
  request._retriedPhoneSession = true;
  const current = getAccessToken();
  // Another request may already have refreshed while this one was in flight.
  const token = current && request.headers.Authorization !== `Bearer ${current}`
    ? current : await refreshPhoneSession();
  request.headers.Authorization = `Bearer ${token}`;
  return api(request);
});

export default api;
