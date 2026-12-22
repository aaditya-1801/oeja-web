import Helper from '../models/Helper.js';
import { sendEmailNotification } from './email.service.js';
import logger from '../utils/logger.js';

// Older helpers received Approved user accounts before their documents were reviewed.
export async function registrationStatus(user) {
  if (user.role !== 'Helper' || user.status !== 'Approved') return user.status;
  const helper = await Helper.findOne({ user: user._id }).select('verificationStatus');
  return helper?.verificationStatus ?? 'Pending';
}

export const reviewPendingMessage = 'An admin is reviewing your application. You can sign in only after approval. We will email you the decision.';
export const reviewRejectedMessage = 'Your application was rejected. You cannot sign in with this account. Please contact support if you have questions.';

// Only fixed copy goes into the HTML email. Do not include private documents or internal review notes.
export async function notifyRegistration(user, status) {
  const role = user.role === 'Helper' ? 'Rekha Helper' : 'Doctor';
  const application = 'Your Oeja SwasthSetu ' + role + ' application';
  const messages = {
    Pending: ['is under review', reviewPendingMessage],
    Approved: ['has been approved', 'You can now sign in to Oeja SwasthSetu with your registered email and password.'
      + (user.role === 'Doctor' ? ' Enter the verification code sent to your registered mobile number to complete sign-in.' : '')],
    Rejected: ['has been rejected', 'You cannot sign in with this account. Please contact support if you have questions about the decision.'],
  };
  const [result, instructions] = messages[status];
  const subject = application + ' ' + result;
  try {
    await sendEmailNotification(user.email, subject, subject + '. ' + instructions);
  } catch (error) {
    // A delivery failure must never roll back a submitted application or an admin decision.
    logger.warn('Registration email failed', { userId: user._id, status, errorName: error.name });
  }
}
