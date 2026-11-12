import { createSlice } from '@reduxjs/toolkit';

// 1. Check local storage for existing session data before setting initial state
const storedToken = localStorage.getItem('token') || null;
const storedRefreshToken = localStorage.getItem('refreshToken') || null;
const storedUser = localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;

const initialState = {
  user: storedUser,
  token: storedToken,
  refreshToken: storedRefreshToken,
  isAuthenticated: !!storedToken, // Converts to true if a token exists
  role: storedUser?.role || null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.refreshToken = action.payload.refreshToken || state.refreshToken;
      state.isAuthenticated = true;
      state.role = action.payload.user.role;

      // 2. Automatically save BOTH the token and user data to localStorage
      localStorage.setItem('token', action.payload.token);
      if (action.payload.refreshToken) localStorage.setItem('refreshToken', action.payload.refreshToken);
      localStorage.setItem('user', JSON.stringify(action.payload.user));
    },
    updateAccessToken: (state, action) => {
      state.token = action.payload.token;
    },
    logout: (state) => {
      state.user = null;
      state.token = null;
      state.refreshToken = null;
      state.isAuthenticated = false;
      state.role = null;

      // 3. Clear storage on logout
      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
    },
  },
});

export const { setCredentials, updateAccessToken, logout } = authSlice.actions;
export default authSlice.reducer;
