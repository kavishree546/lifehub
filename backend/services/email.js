const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

let transporter = null;

// Determine if we have custom SMTP credentials in the environment
const hasSmtpConfig = process.env.SMTP_HOST && process.env.SMTP_USER;

if (hasSmtpConfig) {
  try {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_PORT === '465', // true for 465, false for other ports
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
    console.log('Nodemailer SMTP Transporter initialized successfully.');
  } catch (error) {
    console.error('Error creating SMTP transporter, falling back to local file logging:', error.message);
  }
} else {
  console.log('SMTP config not found in env. Email service will run in Log-Fallback mode.');
}

/**
 * Sends an email notification to the registered user.
 * @param {object} options - { to, subject, text, html }
 */
const sendEmail = async ({ to, subject, text, html }) => {
  const from = process.env.EMAIL_FROM || '"LifeHub AI Vault" <no-reply@lifehub-ai.local>';
  
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from,
        to,
        subject,
        text,
        html
      });
      console.log(`Email successfully sent: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Failed to send email via SMTP, logging it locally instead:', error.message);
    }
  }

  // Fallback logging mode: append to backend/sent_emails.log
  const logFilePath = path.join(__dirname, '../sent_emails.log');
  const timestamp = new Date().toISOString();
  
  const emailLogEntry = `
=========================================
TIMESTAMP: ${timestamp}
FROM:      ${from}
TO:        ${to}
SUBJECT:   ${subject}
-----------------------------------------
TEXT:
${text || 'No text version provided.'}
-----------------------------------------
HTML:
${html || 'No HTML version provided.'}
=========================================
\n`;

  try {
    fs.appendFileSync(logFilePath, emailLogEntry, 'utf8');
    console.log(`[EMAIL MOCK LOGGED] To: ${to} | Subject: "${subject}" -> appended to backend/sent_emails.log`);
    return { success: true, mocked: true, logPath: logFilePath };
  } catch (error) {
    console.error('Error writing mock email to log file:', error.message);
    return { success: false, error: error.message };
  }
};

module.exports = { sendEmail };
