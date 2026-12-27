/**
 * Distributed Mutual Exclusion Lease Lock (OS / Concurrency / Distributed Systems).
 *
 * Uses MongoDB atomic `findOneAndUpdate` with a lease expiration timestamp so
 * even if multiple LifeHub backend replicas run side-by-side, ONLY ONE instance
 * executes the scheduled reminder audit at a time (preventing duplicate SMS/email).
 *
 * In a Redis deployment, this interface swaps seamlessly for SET NX PX (Redlock).
 */
const os = require('os');
const SchedulerLock = require('../../models/SchedulerLock');

const DEFAULT_OWNER = `${os.hostname()}-${process.pid}`;

const withDistributedLock = async (lockName, ttlMs, fn, ownerId = DEFAULT_OWNER) => {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + ttlMs);

  let acquired = null;
  try {
    acquired = await SchedulerLock.findOneAndUpdate(
      {
        _id: lockName,
        $or: [
          { leaseUntil: { $lte: now } },
          { ownerId }
        ]
      },
      {
        $set: { ownerId, leaseUntil, acquiredAt: now }
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    // Duplicate key error (11000) means another instance won the race right now
    if (err.code === 11000) {
      return { acquired: false, skipped: true };
    }
    throw err;
  }

  if (!acquired || acquired.ownerId !== ownerId) {
    return { acquired: false, skipped: true };
  }

  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    // Release lease only if we still own it
    await SchedulerLock.deleteOne({ _id: lockName, ownerId }).catch(() => {});
  }
};

module.exports = { withDistributedLock, DEFAULT_OWNER };
