import transporter from '../config/emailConfig.js';
import logger from '../utils/logger.js';

/**
 * Sends an email notification via the configured nodemailer transporter.
 *
 * Design decision: this function logs the error and re-throws so the *caller*
 * can decide whether an email failure is fatal (and return 500) or non-fatal
 * (and just log a warning). Most callers already wrap this in its own try-catch.
 */
export const sendEmailNotification = async (to, subject, text) => {
  try {
    const mailOptions = {
      from: `"OejaSwasthSetu Alerts" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html: `<div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee;">
               <h2 style="color: #185FA5;">OejaSwasthSetu Notification</h2>
               <p>${text}</p>
               <hr />
               <small>This is an automated message from your healthcare provider.</small>
             </div>`,
    };

    await transporter.sendMail(mailOptions);
    logger.info('Email sent successfully', { to, subject });
  } catch (error) {
    // Log the full error (including stack) so the root cause is visible in logs,
    // then re-throw so the caller can handle it appropriately.
    logger.error('Email send failed', { to, subject, error });
    throw error;
  }
};