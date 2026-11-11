import { createSlice } from '@reduxjs/toolkit';
import { forgetPhoneSession, rememberPhoneSession } from '../../services/phoneSession';

// 1. Check local storage for existing session data before setting initial state
const storedToken = localStorage.getItem('token') || null;
const storedUser = localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;

const initialState = {
    user: storedUser,
    token: storedToken,
    isAuthenticated: !!storedToken, // Converts to true if a token exists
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
            state.isAuthenticated = true;
            state.role = action.payload.user.role;

            // 2. Automatically save BOTH the token and user data to localStorage
            localStorage.setItem('token', action.payload.token);
            localStorage.setItem('user', JSON.stringify(action.payload.user));
        },
        setPhoneCredentials: (state, action) => {
            state.user = action.payload.user;
            state.token = action.payload.accessToken;
            state.isAuthenticated = true;
            state.role = action.payload.user.role;
            rememberPhoneSession(action.payload.accessToken);
        },
        logout: (state) => {
            forgetPhoneSession();
            state.user = null;
            state.token = null;
            state.isAuthenticated = false;
            state.role = null;

            // 3. Clear storage on logout
            localStorage.removeItem('token');
            localStorage.removeItem('user');
        },
    },
});

export const { setCredentials, setPhoneCredentials, logout } = authSlice.actions;
export default authSlice.reducer;
