const dns = require('dns');

/**
 * Multi-layer Email Validator (CN / DNS + Input Hygiene):
 *  1. Strict RFC-style format validation
 *  2. Common domain typo detection (e.g. gmial.com -> gmail.com)
 *  3. Disposable / throwaway email domain blocker
 *  4. Real DNS MX record lookup (verifies the domain actually accepts email)
 */

const COMMON_DOMAIN_TYPOS = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yhaoo.com': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'icloud.con': 'icloud.com'
};

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'throwawaymail.com',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'getnada.com',
  'dispostable.com',
  'fakeinbox.com'
]);

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

const resolveMxWithTimeout = (domain, timeoutMs = 2500) =>
  Promise.race([
    dns.promises.resolveMx(domain),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('DNS_TIMEOUT')), timeoutMs)
    )
  ]);

/**
 * Synchronous format + typo + disposable checks (fast, unit-testable, no network).
 */
const checkEmailSyntax = (rawEmail = '') => {
  const email = String(rawEmail || '').trim().toLowerCase();

  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { valid: false, reason: 'Please enter a valid email address (e.g., name@gmail.com).' };
  }

  const [localPart, domain] = email.split('@');
  if (!localPart || !domain || localPart.length > 64 || domain.startsWith('-') || domain.endsWith('-') || email.includes('..')) {
    return { valid: false, reason: 'Email address format is invalid.' };
  }

  if (COMMON_DOMAIN_TYPOS[domain]) {
    const suggestedEmail = `${localPart}@${COMMON_DOMAIN_TYPOS[domain]}`;
    return {
      valid: false,
      reason: `Did you mean ${suggestedEmail}?`,
      suggestedEmail
    };
  }

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return {
      valid: false,
      reason: 'Disposable/temporary email addresses are not allowed. Use a real email so reminders reach you.'
    };
  }

  return { valid: true, email, domain };
};

/**
 * Full async email validation including real DNS MX record verification.
 * Gracefully allows through if local network blocks DNS lookups (ETIMEOUT/ECONNREFUSED)
 * while strictly rejecting domains proven not to exist (ENOTFOUND/ENODATA).
 */
const validateEmailAddress = async (rawEmail = '', { verifyMx = true } = {}) => {
  const syntax = checkEmailSyntax(rawEmail);
  if (!syntax.valid) return syntax;

  if (!verifyMx) {
    return { ...syntax, mxChecked: false };
  }

  try {
    const records = await resolveMxWithTimeout(syntax.domain, 2500);
    if (!Array.isArray(records) || records.length === 0) {
      return {
        valid: false,
        reason: `The domain "${syntax.domain}" does not appear to accept emails. Check for typos.`
      };
    }
    return { ...syntax, mxChecked: true, mxValid: true };
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA') {
      return {
        valid: false,
        reason: `The email domain "${syntax.domain}" does not exist or cannot receive emails. Please check for typos.`
      };
    }
    // Network/ISP blocked DNS lookup — don't falsely reject real users; email verification link confirms ownership.
    return { ...syntax, mxChecked: false, mxValid: null };
  }
};

module.exports = { checkEmailSyntax, validateEmailAddress, COMMON_DOMAIN_TYPOS, DISPOSABLE_DOMAINS };
