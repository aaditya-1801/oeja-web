import Helper from '../models/Helper.js';
import logger from '../utils/logger.js';

export const requireApprovedHelper = async (req, res, next) => {
  try {
    if (req.user?.isActive === false) {
      return res.status(403).json({ message: 'Active Helper account required.' });
    }
    const helper = await Helper.findOne({ user: req.user._id }).select('verificationStatus');
    if (!helper || helper.verificationStatus !== 'Approved') {
      return res.status(403).json({ message: 'Approved Helper verification is required for this action.' });
    }
    req.helper = helper;
    return next();
  } catch (error) {
    logger.error('Helper duty authorization failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to verify Helper authorization.' });
  }
};
