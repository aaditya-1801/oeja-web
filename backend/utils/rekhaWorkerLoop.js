import logger from './logger.js';

export const INFRASTRUCTURE_READINESS_ERROR_CODES = new Set([
  'REKHA_INDEXES_MISSING',
  'PAYMENT_INDEXES_MISSING',
  'PAYMENT_TRANSACTIONS_UNAVAILABLE',
  'PAYMENT_READINESS_PROBE_MISSING',
  'PAYMENT_DATABASE_NOT_READY',
]);

export const isInfrastructureReadinessError = (error) =>
  Boolean(error && INFRASTRUCTURE_READINESS_ERROR_CODES.has(error.code));

/**
 * Runs a background worker on a non-overlapping schedule.
 * When infrastructure prerequisites (indexes or replica-set transactions) are
 * not yet ready, logs a single warning per state transition and backs off to
 * `notReadyIntervalMs` instead of flooding error logs every tick. Normal
 * polling resumes automatically once prerequisites are satisfied.
 */
export const startResilientWorkerLoop = ({
  name,
  task,
  intervalMs = 5_000,
  notReadyIntervalMs = Number(process.env.REKHA_WORKER_NOT_READY_RECHECK_MS) || 60_000,
  loggerImpl = logger,
  schedule = setTimeout,
  cancel = clearTimeout,
}) => {
  if (typeof task !== 'function') {
    throw new TypeError(`startResilientWorkerLoop(${name || 'unnamed'}) requires a task function`);
  }

  let stopped = false;
  let timer = null;
  let lastReadinessCode = null;

  const scheduleNext = (delayMs) => {
    if (stopped) return;
    timer = schedule(() => {
      void tick();
    }, delayMs);
    timer?.unref?.();
  };

  const tick = async () => {
    if (stopped) return;
    let nextDelay = intervalMs;
    try {
      await task();
      if (lastReadinessCode !== null) {
        loggerImpl.info(`${name} prerequisites ready — resuming normal polling`, {
          previousCode: lastReadinessCode,
          intervalMs,
        });
        lastReadinessCode = null;
      }
    } catch (error) {
      if (isInfrastructureReadinessError(error)) {
        nextDelay = notReadyIntervalMs;
        if (lastReadinessCode !== error.code) {
          lastReadinessCode = error.code;
          loggerImpl.warn(`${name} paused until database prerequisites are ready`, {
            code: error.code,
            message: error.message,
            recheckIntervalMs: notReadyIntervalMs,
          });
        }
      } else {
        loggerImpl.error(`${name} failed`, {
          code: error?.code,
          errorName: error?.name,
        });
      }
    }
    scheduleNext(nextDelay);
  };

  void tick();

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        cancel(timer);
        timer = null;
      }
    },
    unref() {
      timer?.unref?.();
    },
  };
};
