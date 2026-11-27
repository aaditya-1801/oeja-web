//  ABDM gateway callbacks. Mounted at /abdm/* (served on abdm.<domain>, blueprint §4.1).

import abdmConfig from '../config/abdm.js';
import { logRawCallback, queueCallback } from '../services/abdmCallback.service.js';

export const receiveAbdmCallback = async (req, res) => {
  if (!abdmConfig.enabled) return res.status(503).json({ message: 'ABDM is disabled on this server.', code: 'ABDM_DISABLED' });
  const logDoc = await logRawCallback(req);
  res.status(202).json({ accepted: true });
  queueCallback(logDoc);
};

// Lets you (and the bridge-registration script) confirm the tunnel reaches this server.
export const abdmCallbackHealth = (req, res) => res.status(200).json({ ok: true, abdmEnv: abdmConfig.env });
