import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { getAccessToken } from './phoneSession';

// Use this counter as a dependency of read effects only. Never resubmit a form on an event.
export function useLiveRevision(topics, { guestToken, doctorId, enabled = true, periodicRefresh = true } = {}) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const readToken = () => guestToken ?? getAccessToken();
    if (!readToken()) return;
    const interested = new Set(topics.split(' '));
    let timer, authenticatedWith, connectedBefore = false;
    const refresh = () => {
      if (document.hidden || timer) return;
      timer = setTimeout(() => {
        timer = null;
        setRevision(value => value + 1);
      }, 150);
    };
    const socket = io((import.meta.env.VITE_API_URL || '/api').replace(/\/api\/?$/, ''), {
      transports: ['websocket', 'polling'], tryAllTransports: true,
      auth: callback => {
        authenticatedWith = readToken();
        callback({ token: authenticatedWith });
      },
    });
    socket.on('connect', () => {
      if (doctorId) socket.emit('watch_booking', doctorId);
      if (connectedBefore) refresh();
      connectedBefore = true;
    });
    socket.on('app:changed', topic => { if (interested.has(topic)) refresh(); });
    if (doctorId) socket.on('booking.slots-changed', refresh);
    const resume = () => {
      if (document.hidden) return;
      if (authenticatedWith !== readToken() || !socket.active) socket.disconnect().connect();
      refresh();
    };
    // Covers missed changes during sleep and servers without change streams.
    const interval = periodicRefresh ? setInterval(resume, 45000) : null;
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      clearInterval(interval);
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [topics, guestToken, doctorId, enabled, periodicRefresh]);
  return revision;
}
