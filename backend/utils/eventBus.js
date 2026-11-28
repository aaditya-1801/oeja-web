import { EventEmitter } from 'node:events';
import logger from './logger.js';

/**
 * Singleton in-process domain event bus (Assumption A4).
 *
 * Node.js terminates the process if an 'error' event is emitted with no
 * listener, or if an async listener rejects unhandled. We attach a global
 * error handler here and provide `safeSubscribe()` to isolate every listener.
 */
class DomainEventBus extends EventEmitter {}

const eventBus = new DomainEventBus();

// Prevent unhandled 'error' events from terminating the Node.js process.
eventBus.on('error', (err) => {
  logger.error('Domain eventBus error', {
    message: err instanceof Error ? err.message : String(err),
  });
});

/**
 * Registers an async event subscriber wrapped in try/catch so a downstream
 * failure never crashes Node.js or breaks the HTTP response of the emitter.
 *
 * @param {string} eventName
 * @param {string} subscriberName
 * @param {(payload: any) => Promise<void> | void} handler
 * @returns {() => void} unsubscribe function
 */
export const safeSubscribe = (eventName, subscriberName, handler) => {
  const wrappedListener = async (payload) => {
    try {
      await handler(payload);
    } catch (error) {
      // Log only non-PII metadata so subscriber errors are observable without leaking patient data.
      logger.error('Domain event subscriber failed', {
        eventName,
        subscriberName,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  eventBus.on(eventName, wrappedListener);
  return () => eventBus.off(eventName, wrappedListener);
};

export default eventBus;
