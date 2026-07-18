import api from './api';

export const startChatSession = async () => {
  const { data } = await api.post('/chat/start');
  return data;
};

export const sendChatMessage = async (sessionId, message) => {
  const { data } = await api.post(`/chat/${sessionId}/message`, { message });
  return data;
};

export const getChatHistory = async (sessionId) => {
  const { data } = await api.get(`/chat/${sessionId}/history`);
  return data;
};

export const closeChatSession = async (sessionId) => {
  const { data } = await api.put(`/chat/${sessionId}/close`);
  return data;
};
