/**
 * Local PII Redaction Firewall ("Privacy Firewall").
 *
 * Masks sensitive personal identifiers (Aadhaar, PAN, Passport, Phone,
 * Email, Bank Account / Card numbers) into reversible placeholders
 * (<AADHAAR_1>, <PAN_1>, etc.) BEFORE any document text leaves the server
 * to an external LLM API (Gemini). Re-hydrates tokens ONLY on the server
 * before returning the answer to the authenticated owner.
 */

const PII_RULES = [
  { type: 'AADHAAR', regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g },
  { type: 'PAN', regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { type: 'PASSPORT', regex: /\b[A-Z]\d{7}\b/g },
  { type: 'DL', regex: /\b[A-Z]{2}[- ]?\d{2}[- ]?\d{4}[- ]?\d{7}\b/g },
  { type: 'EMAIL', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { type: 'PHONE', regex: /(?:\+91[\s-]?)?[6-9]\d{9}\b/g },
  { type: 'ACCOUNT', regex: /\b(?:AC|A\/C|Acct|Account)\s*[:#-]?\s*(\d{9,18})\b/gi }
];

class PiiFirewall {
  constructor() {
    this.tokenToValue = new Map();
    this.valueToToken = new Map();
    this.counts = new Map();
  }

  _mintToken(type, rawValue) {
    const normalized = String(rawValue).trim();
    if (this.valueToToken.has(normalized)) {
      return this.valueToToken.get(normalized);
    }
    const next = (this.counts.get(type) || 0) + 1;
    this.counts.set(type, next);
    const token = `<${type}_${next}>`;
    this.valueToToken.set(normalized, token);
    this.tokenToValue.set(token, normalized);
    return token;
  }

  redactText(text) {
    if (text === null || text === undefined) return '';
    let result = String(text);

    for (const rule of PII_RULES) {
      result = result.replace(rule.regex, (match, group1) => {
        // For ACCOUNT rule, preserve label and redact only the digits
        if (rule.type === 'ACCOUNT' && group1) {
          const token = this._mintToken(rule.type, group1);
          return match.replace(group1, token);
        }
        return this._mintToken(rule.type, match);
      });
    }
    return result;
  }

  /**
   * Deep-redact an extracted fields object so sensitive values never go raw to Gemini.
   */
  redactObject(obj = {}) {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map((item) => this.redactObject(item));

    const out = {};
    const sensitiveKeyPattern = /aadhaar|pan|passport|licence|license|policy\s*number|loan\s*number|account|phone|mobile|email|card/i;

    for (const [key, value] of Object.entries(obj)) {
      if (value === null || value === undefined || value === '') {
        out[key] = value;
      } else if (typeof value === 'object') {
        out[key] = this.redactObject(value);
      } else if (sensitiveKeyPattern.test(key)) {
        const type = key.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 14);
        out[key] = this._mintToken(type || 'PII', String(value));
      } else {
        out[key] = this.redactText(String(value));
      }
    }
    return out;
  }

  /**
   * Replace placeholder tokens back with real values strictly on the server
   * when rendering the response for the authenticated vault owner.
   */
  rehydrate(text = '') {
    let result = String(text);
    for (const [token, original] of this.tokenToValue.entries()) {
      result = result.split(token).join(original);
    }
    return result;
  }

  getSummary() {
    const breakdown = {};
    let total = 0;
    for (const [type, count] of this.counts.entries()) {
      breakdown[type] = count;
      total += count;
    }
    return { totalRedacted: total, breakdown };
  }
}

module.exports = { PiiFirewall, PII_RULES };
