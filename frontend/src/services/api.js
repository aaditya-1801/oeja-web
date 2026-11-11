import axios from 'axios';
import { getAccessToken, hasPhoneSession, refreshPhoneSession } from './phoneSession';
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
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(response => response, async error => {
  const request = error.config;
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
