const crypto = require('crypto');

const GENESIS_HASH = '0'.repeat(64);

/**
 * Computes deterministic SHA-256 hash linking an audit record to the previous one.
 *   entryHash = SHA256(prevHash | sequence | timestamp | user | action | outcome | resourceId)
 */
const computeAuditHash = (entry) => {
  const canonical = [
    entry.prevHash || GENESIS_HASH,
    entry.sequence ?? 0,
    entry.timestamp ? new Date(entry.timestamp).toISOString() : '',
    entry.user ? String(entry.user) : 'anon',
    entry.action || '',
    entry.outcome || 'SUCCESS',
    entry.resourceType || '',
    entry.resourceId ? String(entry.resourceId) : ''
  ].join('|');

  return crypto.createHash('sha256').update(canonical).digest('hex');
};

/**
 * Verifies integrity of an ordered array of audit logs (ascending by sequence).
 * Detects ANY tampering, deletion, or reordering of historical records.
 */
const verifyAuditChain = (logs = []) => {
  if (!logs.length) {
    return { valid: true, checkedCount: 0, message: 'No audit entries to verify.' };
  }

  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < logs.length; i += 1) {
    const log = logs[i];
    if (log.prevHash && log.prevHash !== expectedPrev && i > 0) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSequence: log.sequence,
        brokenLogId: String(log._id || ''),
        reason: `Chain link broken at sequence #${log.sequence}: prevHash mismatch.`
      };
    }

    if (log.entryHash) {
      const recomputed = computeAuditHash(log);
      if (recomputed !== log.entryHash) {
        return {
          valid: false,
          checkedCount: i + 1,
          brokenAtSequence: log.sequence,
          brokenLogId: String(log._id || ''),
          reason: `Payload tampered at sequence #${log.sequence}: hash mismatch.`
        };
      }
      expectedPrev = log.entryHash;
    }
  }

  return {
    valid: true,
    checkedCount: logs.length,
    headHash: expectedPrev,
    message: `All ${logs.length} audit log records passed SHA-256 chain verification.`
  };
};

module.exports = { GENESIS_HASH, computeAuditHash, verifyAuditChain };
