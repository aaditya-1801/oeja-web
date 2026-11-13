import { createSlice } from '@reduxjs/toolkit';
import { forgetPhoneSession, rememberPhoneSession } from '../../services/phoneSession';

// Password sessions use the existing local access/refresh token pair. Phone
// sessions keep their refresh credential in an HttpOnly cookie and only keep
// a non-sensitive session marker in sessionStorage.
const storedToken = localStorage.getItem('token') || null;
const storedRefreshToken = localStorage.getItem('refreshToken') || null;
const storedUser = localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;

const initialState = {
  user: storedUser,
  token: storedToken,
  refreshToken: storedRefreshToken,
  isAuthenticated: !!storedToken,
  role: storedUser?.role || null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      forgetPhoneSession();
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.refreshToken = action.payload.refreshToken || null;
      state.isAuthenticated = true;
      state.role = action.payload.user.role;

      localStorage.setItem('token', action.payload.token);
      if (action.payload.refreshToken) localStorage.setItem('refreshToken', action.payload.refreshToken);
      else localStorage.removeItem('refreshToken');
      localStorage.setItem('user', JSON.stringify(action.payload.user));
    },
    setPhoneCredentials: (state, action) => {
      state.user = action.payload.user;
      state.token = action.payload.accessToken;
      state.refreshToken = null;
      state.isAuthenticated = true;
      state.role = action.payload.user.role;
      localStorage.removeItem('refreshToken');
      rememberPhoneSession(action.payload.accessToken);
    },
    updateAccessToken: (state, action) => {
      state.token = action.payload.token;
    },
    logout: (state) => {
      forgetPhoneSession();
      state.user = null;
      state.token = null;
      state.refreshToken = null;
      state.isAuthenticated = false;
      state.role = null;

      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
    },
  },
});

export const { setCredentials, setPhoneCredentials, updateAccessToken, logout } = authSlice.actions;
export default authSlice.reducer;
