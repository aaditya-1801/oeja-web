import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
// We will import patientReducer, doctorReducer, etc. here later

const store = configureStore({
  reducer: {
    auth: authReducer,
  },
  // We use import.meta.env.MODE for Vite instead of process.env
  devTools: import.meta.env.MODE !== 'production', 
});

export default store;