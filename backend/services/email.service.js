import transporter from '../config/emailConfig.js';

export const sendEmailNotification = async (to, subject, text) => {
  try {
    const mailOptions = {
      from: `"SwasthSetu Alerts" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html: `<div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee;">
               <h2 style="color: #185FA5;">SwasthSetu Notification</h2>
               <p>${text}</p>
               <hr />
               <small>This is an automated message from your healthcare provider.</small>
             </div>`,
    };

    await transporter.sendMail(mailOptions);
    console.log(`Email sent to ${to}`);
  } catch (error) {
    console.error('Email Error:', error.message);
  }
};