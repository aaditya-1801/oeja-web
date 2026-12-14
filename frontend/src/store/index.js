import { configureStore } from '@reduxjs/toolkit';
import authReducer, { updateAccessToken } from './slices/authSlice';

const store = configureStore({
    reducer: {
        auth: authReducer,
    },
    
    // We use import.meta.env.MODE for Vite instead of process.env
    devTools: import.meta.env.MODE !== 'production',
});

if (typeof window !== 'undefined') {
  window.addEventListener('oeja:auth-token-refreshed', (event) => {
    if (event.detail?.token) store.dispatch(updateAccessToken({ token: event.detail.token }));
  });
}

export default store;
