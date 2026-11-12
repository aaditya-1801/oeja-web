import test from 'node:test';
import assert from 'node:assert/strict';

process.env.EMAIL_USER = 'test-notifications@example.test';
process.env.EMAIL_PASS = 'test-only-not-a-real-secret';

const [{ default: transporter }, { sendEmailNotification }] = await Promise.all([
  import('../config/emailConfig.js'),
  import('../services/email.service.js'),
]);

test('email notifications preserve the existing recipient, subject, text, HTML, and sender contract without sending mail', async () => {
  const originalSendMail = transporter.sendMail;
  let captured;
  transporter.sendMail = async (options) => {
    captured = options;
    return { messageId: 'local-test-only' };
  };
  try {
    await sendEmailNotification('recipient@example.test', 'Appointment update', 'Your appointment is confirmed.');
    assert.deepEqual(captured, {
      from: '"OejaSwasthSetu Alerts" <test-notifications@example.test>',
      to: 'recipient@example.test',
      subject: 'Appointment update',
      text: 'Your appointment is confirmed.',
      html: '<div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee;">\n               <h2 style="color: #185FA5;">OejaSwasthSetu Notification</h2>\n               <p>Your appointment is confirmed.</p>\n               <hr />\n               <small>This is an automated message from your healthcare provider.</small>\n             </div>',
    });
  } finally {
    transporter.sendMail = originalSendMail;
  }
});

test('email notifications preserve send failure propagation without contacting SMTP', async () => {
  const originalSendMail = transporter.sendMail;
  const expected = new Error('test transport failure');
  transporter.sendMail = async () => { throw expected; };
  try {
    await assert.rejects(sendEmailNotification('recipient@example.test', 'Test', 'Test body'), (error) => error === expected);
  } finally {
    transporter.sendMail = originalSendMail;
  }
});
