const crypto = require('crypto');
const config = require('../../config/env');

/**
 * HMAC-SHA256 Signed URL generator & verifier (timing-safe).
 *
 * Replaces static unauthenticated `/uploads/<file>` exposure!
 * Every download link binds:
 *   - documentId
 *   - scope ('owner' or 'share:<shareToken>' or 'emergency:<reqId>')
 *   - expiresAt (Unix ms)
 *
 * Modifying even 1 bit or waiting past expiresAt invalidates the signature.
 */
const signDownloadPayload = (docId, scope = 'owner', expiresAtMs) => {
  const payload = `${docId}:${scope}:${expiresAtMs}`;
  return crypto
    .createHmac('sha256', config.fileUrlSecret)
    .update(payload)
    .digest('hex');
};

const createSignedFileUrl = (docId, options = {}) => {
  const ttlSeconds = options.ttlSeconds || 300; // Default 5 minutes
  const scope = options.scope || 'owner';
  const expiresAtMs = Date.now() + ttlSeconds * 1000;
  const sig = signDownloadPayload(String(docId), scope, expiresAtMs);

  const params = new URLSearchParams({
    expires: String(expiresAtMs),
    scope,
    sig
  });
  return `/api/documents/${docId}/file?${params.toString()}`;
};

const verifySignedFileQuery = (docId, query = {}) => {
  const { expires, scope = 'owner', sig } = query;
  if (!expires || !sig) {
    return { valid: false, reason: 'Missing signature parameters' };
  }

  const expiresAtMs = Number(expires);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) {
    return { valid: false, reason: 'Signed URL expired' };
  }

  const expected = signDownloadPayload(String(docId), String(scope), expiresAtMs);
  const providedBuf = Buffer.from(String(sig), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, reason: 'Invalid signature' };
  }

  // Constant-time comparison prevents timing side-channel attacks
  const ok = crypto.timingSafeEqual(providedBuf, expectedBuf);
  return ok ? { valid: true, scope: String(scope) } : { valid: false, reason: 'Signature mismatch' };
};

module.exports = { createSignedFileUrl, verifySignedFileQuery, signDownloadPayload };
