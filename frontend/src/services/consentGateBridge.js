/**
 * Decoupled Promise bridge between the Axios 409 response interceptor (`api.js`)
 * and the React `<ConsentGate />` modal component.
 *
 * Uses a serialized promise queue (`queueTail`) so concurrent `409` responses
 * for *different* consent types open `<ConsentGate />` sequentially rather than
 * coalescing into a single shared result.
 */
let gateHandler = null;
let queueTail = Promise.resolve();

export const registerConsentGateHandler = (handler) => {
  gateHandler = handler;
  return () => {
    if (gateHandler === handler) {
      gateHandler = null;
    }
  };
};

/**
 * Requests user approval via `<ConsentGate />` for `{ type, version, isActingFor }`.
 * Queues concurrent requests sequentially so each distinct consent prompt is
 * evaluated independently.
 *
 * @returns {Promise<boolean>} true if user agreed and consent was recorded; false if declined
 */
export const requestConsentFromGate = (payload) => {
  if (!gateHandler) {
    return Promise.resolve(false);
  }

  // Chain onto the tail of the queue; swallow tail errors so future prompts still run.
  const run = queueTail.then(() => gateHandler(payload));
  queueTail = run.catch(() => {});
  return run;
};
