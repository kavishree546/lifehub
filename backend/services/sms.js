const https = require('https');
const { smsBreaker } = require('../core/security/ResilientHttp');

const hasTwilioConfig = Boolean(
  process.env.TWILIO_ACCOUNT_SID &&
  process.env.TWILIO_AUTH_TOKEN &&
  process.env.TWILIO_FROM_NUMBER
);

const postForm = (host, reqPath, auth, form, timeoutMs = 8000) =>
  new Promise((resolve, reject) => {
    const body = new URLSearchParams(form).toString();
    const request = https.request({
      hostname: host,
      path: reqPath,
      method: 'POST',
      timeout: timeoutMs,
      headers: {
        Authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (response) => {
      let result = '';
      response.on('data', (chunk) => { result += chunk; });
      response.on('end', () => {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(JSON.parse(result));
        } else {
          reject(new Error(`SMS provider returned ${response.statusCode}: ${result}`));
        }
      });
    });

    request.on('timeout', () => {
      request.destroy(new Error(`Twilio SMS request timed out after ${timeoutMs}ms`));
    });
    request.on('error', reject);
    request.write(body);
    request.end();
  });

const sendSms = async ({ to, body }) => {
  if (!to) return { success: false, skipped: true, reason: 'No phone number configured' };
  if (!hasTwilioConfig) {
    console.log(`[SMS MOCK] To: ${to} | ${body}`);
    return { success: true, mocked: true };
  }

  const result = await smsBreaker.execute(
    () => postForm(
      'api.twilio.com',
      `/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
      { username: process.env.TWILIO_ACCOUNT_SID, password: process.env.TWILIO_AUTH_TOKEN },
      { To: to, From: process.env.TWILIO_FROM_NUMBER, Body: body },
      8000
    ),
    { retries: 1, timeoutMs: 10000 }
  );

  return { success: true, messageId: result.sid };
};

module.exports = { sendSms };
