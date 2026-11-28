import axios from 'axios';
import { getAccessToken, hasPhoneSession, refreshPhoneSession } from './phoneSession';
import { requestConsentFromGate } from './consentGateBridge';
// Ensure it points to your backend

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

let refreshInFlight = null;

const clearLocalSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
};

const isAuthenticationEndpoint = (url = '') => url.includes('/auth/');
const rememberReturnPath = () => {
  try {
    sessionStorage.setItem('auth:returnTo', `${window.location.pathname}${window.location.search}`);
  } catch { /* storage may be disabled */ }
};
const redirectToLogin = () => {
  rememberReturnPath();
  clearLocalSession();
  window.location.replace('/login?session=expired');
};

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
  (error) => Promise.reject(error),
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    if (error.response?.status !== 401 || !request || request._authRetry || isAuthenticationEndpoint(request.url)) {
      return Promise.reject(error);
    }

    request._authRetry = true;

    if (hasPhoneSession()) {
      try {
        const currentToken = getAccessToken();
        const failedToken = request.headers?.Authorization?.replace(/^Bearer\s+/i, '');
        // If another request already rotated this session's access token, retry
        // with it instead of rotating the shared cookie a second time.
        const token = currentToken && failedToken !== currentToken
          ? currentToken
          : await refreshPhoneSession();
        request.headers = request.headers || {};
        request.headers.Authorization = `Bearer ${token}`;
        return api(request);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      if (localStorage.getItem('token')) redirectToLogin();
      return Promise.reject(error);
    }

    const currentToken = localStorage.getItem('token');
    const failedToken = request.headers?.Authorization?.replace(/^Bearer\s+/i, '');
    if (currentToken && failedToken !== currentToken) {
      request.headers = request.headers || {};
      request.headers.Authorization = `Bearer ${currentToken}`;
      return api(request);
    }

    try {
      if (!refreshInFlight) {
        refreshInFlight = axios.post(`${api.defaults.baseURL}/auth/refresh`, { refreshToken }, { withCredentials: true })
          .then(({ data }) => {
            if (typeof data?.token !== 'string' || !data.token) throw new Error('Refresh response did not include an access token.');
            localStorage.setItem('token', data.token);
            if (typeof data.refreshToken === 'string' && data.refreshToken) {
              localStorage.setItem('refreshToken', data.refreshToken);
            }
            window.dispatchEvent(new CustomEvent('oeja:auth-token-refreshed', { detail: { token: data.token } }));
            return data.token;
          })
          .finally(() => { refreshInFlight = null; });
      }
      const token = await refreshInFlight;
      request.headers = request.headers || {};
      request.headers.Authorization = `Bearer ${token}`;
      return api(request);
    } catch (refreshError) {
      redirectToLogin();
      return Promise.reject(refreshError);
    }
  },
);

export default api;
