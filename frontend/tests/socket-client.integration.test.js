import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { Decoder } from 'socket.io-parser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmergencyStatusSocket } from '../src/services/emergencyStatusSocket.js';

describe('authenticated emergency Socket.IO client', () => {
  let httpServer;
  let socketServer;
  let baseUrl;
  let client;
  const connectedServerSockets = [];

  beforeEach(async () => {
    connectedServerSockets.length = 0;
    httpServer = createServer();
    socketServer = new Server(httpServer, {
      transports: ['polling'],
      pingInterval: 1000,
      pingTimeout: 1000,
    });
    socketServer.use((socket, next) => {
      if (socket.handshake.auth?.token !== 'valid-test-token') {
        next(new Error('unauthorized'));
        return;
      }
      next();
    });
    socketServer.on('connection', (socket) => {
      connectedServerSockets.push(socket);
      socket.on('join', (userId) => {
        socket.join(userId);
        socketServer.to(userId).emit('emergency.status', { emergencyId: 'emergency-1', status: 'Accepted' });
      });
    });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${httpServer.address().port}/api`;
  });

  afterEach(async () => {
    client?.disconnect();
    client = undefined;
    await new Promise((resolve) => socketServer.close(resolve));
  });

  it('authenticates, receives status events, falls back to polling and reconnects', async () => {
    const statusEvent = new Promise((resolve) => {
      client = createEmergencyStatusSocket('valid-test-token', 'patient-1', baseUrl);
      client.once('emergency.status', resolve);
    });
    const firstConnection = new Promise((resolve) => client.once('connect', resolve));

    await firstConnection;
    const status = await statusEvent;
    expect(status).toEqual({ emergencyId: 'emergency-1', status: 'Accepted' });
    expect(client.io.engine.transport.name).toBe('polling');
    expect(connectedServerSockets[0].handshake.auth.token).toBe('valid-test-token');

    const secondConnection = new Promise((resolve) => {
      let connectionCount = 0;
      client.on('connect', () => {
        connectionCount += 1;
        if (connectionCount === 1) resolve();
      });
    });
    connectedServerSockets[0].conn.close();
    await secondConnection;
    expect(connectedServerSockets.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects malformed zero-attachment Socket.IO packets', () => {
    const decoder = new Decoder();
    expect(() => decoder.add('5')).toThrow();
  });

  it('rejects an invalid authentication token', async () => {
    client = createEmergencyStatusSocket('invalid-test-token', 'patient-1', baseUrl);
    const connectionError = new Promise((resolve) => client.once('connect_error', resolve));
    expect((await connectionError).message).toBe('unauthorized');
  });
});
