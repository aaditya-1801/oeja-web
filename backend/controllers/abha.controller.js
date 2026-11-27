// thin HTTP layer. All logic lives in services/abha.service.js.
import {
  AbhaError,
  getAbhaStatus,
  giveAbhaConsent,
  initAbhaVerification,
  confirmAbhaVerification,
  unlinkAbha,
} from '../services/abha.service.js';
import { AbdmError } from '../services/abdmClient.service.js';
import logger from '../utils/logger.js';

const handle = (fn, name, successStatus = 200) => async (req, res) => {
  try {
    return res.status(successStatus).json(await fn(req));
  } catch (error) {
    if (error instanceof AbhaError) {
      return res.status(error.status).json({ message: error.message, code: error.code, ...error.extra });
    }
    if (error instanceof AbdmError) {
      return res.status(error.status).json({ message: error.message, code: error.code });
    }
    logger.error(`${name} failed`, { userId: req.user?._id, errorName: error.name, message: error.message });
    return res.status(500).json({ message: 'Something went wrong with ABHA linking. Please try again.' });
  }
};

export const getAbhaLink = handle(getAbhaStatus, 'getAbhaLink');
export const postAbhaConsent = handle(giveAbhaConsent, 'postAbhaConsent', 201);
export const postAbhaVerifyInit = handle(initAbhaVerification, 'postAbhaVerifyInit');
export const postAbhaVerifyConfirm = handle(confirmAbhaVerification, 'postAbhaVerifyConfirm', 201);
export const deleteAbhaLink = handle(unlinkAbha, 'deleteAbhaLink');
