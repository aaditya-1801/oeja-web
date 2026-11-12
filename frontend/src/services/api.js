import axios from 'axios';
// Ensure it points to your backend
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

let refreshInFlight = null;

const clearLocalSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
};

const isAuthenticationEndpoint = (url = '') =>
  ['/auth/login', '/auth/register', '/auth/register-helper', '/auth/refresh'].some((path) => url.endsWith(path));

// The Interceptor: This runs before EVERY request sent to the backend
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');

    // If a token exists and isn't the string "undefined", attach it!
    if (token && token !== 'undefined') {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status !== 401 || !originalRequest || originalRequest._authRetry || isAuthenticationEndpoint(originalRequest.url)) {
      return Promise.reject(error);
    }

    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      if (localStorage.getItem('token')) {
        try { sessionStorage.setItem('auth:returnTo', `${window.location.pathname}${window.location.search}`); } catch { /* storage may be disabled */ }
        clearLocalSession();
        window.location.replace('/login?session=expired');
      }
      return Promise.reject(error);
    }

    originalRequest._authRetry = true;
    try {
      if (!refreshInFlight) {
        refreshInFlight = axios.post(`${api.defaults.baseURL}/auth/refresh`, { refreshToken })
          .then(({ data }) => {
            if (typeof data?.token !== 'string' || !data.token) throw new Error('Refresh response did not include an access token.');
            localStorage.setItem('token', data.token);
            window.dispatchEvent(new CustomEvent('oeja:auth-token-refreshed', { detail: { token: data.token } }));
            return data.token;
          })
          .finally(() => { refreshInFlight = null; });
      }
      const token = await refreshInFlight;
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return api(originalRequest);
    } catch (refreshError) {
      try { sessionStorage.setItem('auth:returnTo', `${window.location.pathname}${window.location.search}`); } catch { /* storage may be disabled */ }
      clearLocalSession();
      window.location.replace('/login?session=expired');
      return Promise.reject(refreshError);
    }
  },
);

export default api;
