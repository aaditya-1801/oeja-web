import api from './api';

/**
 * Frontend service for Phase 7 & 8 consent endpoints.
 * `X-Acting-For` is attached automatically by the `api` request interceptor
 * whenever a family profile is selected in localStorage.
 */
export const getConsentVersion = async (type) => {
  const { data } = await api.get('/consents/versions', { params: { type } });
  return data;
};

export const listConsents = async () => {
  const { data } = await api.get('/consents');
  return data;
};

export const grantConsent = async ({ type, version, granted = true }) => {
  const { data } = await api.post('/consents', { type, version, granted });
  return data;
};

export const withdrawConsent = async (type) => {
  const { data } = await api.post(`/consents/${encodeURIComponent(type)}/withdraw`);
  return data;
};
