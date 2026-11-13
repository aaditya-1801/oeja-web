import { createSlice } from '@reduxjs/toolkit';

const initialState = {
    session: null,
    messages: [],
    isLoading: false,
    isSending: false,
    error: '',
};

const chatSlice = createSlice({
    name: 'chat',
    initialState,
    reducers: {
        setChatLoading: (state, action) => {
            state.isLoading = action.payload;
        },
        setChatSending: (state, action) => {
            state.isSending = action.payload;
        },
        setChatError: (state, action) => {
            state.error = action.payload;
        },
        setChatSession: (state, action) => {
            state.session = action.payload;
        },
        setChatMessages: (state, action) => {
            state.messages = action.payload;
        },
        addChatMessages: (state, action) => {
            state.messages.push(...action.payload);
        },
        clearChatState: () => initialState,
    },
});

export const {
    setChatLoading,
    setChatSending,
    setChatError,
    setChatSession,
    setChatMessages,
    addChatMessages,
    clearChatState,
} = chatSlice.actions;

export default chatSlice.reducer;
