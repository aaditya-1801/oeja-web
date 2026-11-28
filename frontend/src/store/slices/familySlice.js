import { createSlice } from '@reduxjs/toolkit';

/**
 * Family context state (Phase 5 + 6).
 *
 * `actingForId` is mirrored into localStorage because the axios request
 * interceptor reads it before Redux is available. It stores a Patient id only —
 * never a token or medical data.
 */

const storedActingFor = localStorage.getItem('actingFor') || null;

const initialState = {
    self: null,
    members: [],
    pendingInvites: [],
    sharedWith: [],
    // Server-confirmed context for the currently selected profile.
    context: null,
    actingForId: storedActingFor,
    isLoading: false,
    error: '',
};

const familySlice = createSlice({
    name: 'family',
    initialState,
    reducers: {
        setFamilyOverview: (state, action) => {
            const overview = action.payload || {};
            state.self = overview.self || null;
            state.members = overview.members || [];
            state.pendingInvites = overview.pendingInvites || [];
            state.sharedWith = overview.sharedWith || [];
        },
        setFamilyContext: (state, action) => {
            state.context = action.payload || null;
        },
        setActingForId: (state, action) => {
            state.actingForId = action.payload || null;
            // Persist for the axios interceptor; an empty value means "self".
            if (state.actingForId) {
                localStorage.setItem('actingFor', state.actingForId);
            } else {
                localStorage.removeItem('actingFor');
            }
        },
        setFamilyLoading: (state, action) => {
            state.isLoading = Boolean(action.payload);
        },
        setFamilyError: (state, action) => {
            state.error = action.payload || '';
        },
        clearFamilyState: () => {
            // A new session must never inherit the previous account's selection.
            localStorage.removeItem('actingFor');
            return { ...initialState, actingForId: null };
        },
    },
});

export const {
    setFamilyOverview,
    setFamilyContext,
    setActingForId,
    setFamilyLoading,
    setFamilyError,
    clearFamilyState,
} = familySlice.actions;

export default familySlice.reducer;
