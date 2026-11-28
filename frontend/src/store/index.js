import { configureStore } from '@reduxjs/toolkit';
import authReducer, { updateAccessToken } from './slices/authSlice';
import chatReducer from './slices/chatSlice';
import familyReducer from './slices/familySlice';
// We will import patientReducer, doctorReducer, etc. here later

const store = configureStore({
    reducer: {
        auth: authReducer,
        chat: chatReducer,
        family: familyReducer,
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
