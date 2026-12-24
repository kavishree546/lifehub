const AuditLog = require('../models/AuditLog');
const { GENESIS_HASH, computeAuditHash } = require('../core/security/HashChain');

/**
 * Append-only tamper-evident AuditLog writer (Hash Chain).
 * Serialized in-process with a promise chain so concurrent events within the
 * same node process never fork the `prevHash` pointer.
 */
let appendChain = Promise.resolve();

const recordAudit = ({
  user = null,
  action,
  outcome = 'SUCCESS',
  resourceType = 'SYSTEM',
  resourceId = null,
  metadata = {},
  ipAddress = '',
  userAgent = '',
  session = null
}) => {
  const task = async () => {
    const lastQuery = AuditLog.findOne().sort({ sequence: -1 }).select('sequence entryHash');
    if (session) lastQuery.session(session);
    const last = await lastQuery.lean();

    const sequence = last ? (last.sequence || 0) + 1 : 1;
    const prevHash = last && last.entryHash ? last.entryHash : GENESIS_HASH;
    const timestamp = new Date();

    const entryHash = computeAuditHash({
      prevHash,
      sequence,
      timestamp,
      user,
      action,
      outcome,
      resourceType,
      resourceId
    });

    const doc = {
      sequence,
      user,
      action,
      outcome,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      metadata,
      ipAddress,
      userAgent,
      prevHash,
      entryHash,
      timestamp
    };

    if (session) {
      const [created] = await AuditLog.create([doc], { session });
      return created;
    }
    return AuditLog.create(doc);
  };

  // Serialize writes in-process while allowing errors to resolve safely
  const next = appendChain.then(task, task);
  appendChain = next.catch(() => {});
  return next;
};

module.exports = { recordAudit };
