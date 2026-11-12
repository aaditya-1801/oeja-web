import Helper from '../models/Helper.js';
import logger from '../utils/logger.js';

export const getMyHelperProfile = async (req, res) => {
  try {
    const helper = await Helper.findOne({ user: req.user._id }).select('-documents.objectKey');
    if (!helper) return res.status(404).json({ message: 'Helper profile not found.' });

    return res.json({
      helper: {
        id: helper._id,
        verificationStatus: helper.verificationStatus,
        documents: helper.documents.map(({ documentType, originalName, submittedAt }) => ({
          documentType,
          originalName,
          submittedAt,
        })),
        reviewedAt: helper.reviewedAt,
        rejectionReason: helper.rejectionReason,
      },
    });
  } catch (error) {
    logger.error('getMyHelperProfile failed', { userId: req.user?._id, error });
    return res.status(500).json({ message: 'Unable to load Helper profile.' });
  }
};
