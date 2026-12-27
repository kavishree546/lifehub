const mongoose = require('mongoose');

// Mongo-backed distributed lease lock for multi-instance scheduler mutual exclusion
const SchedulerLockSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  ownerId: { type: String, required: true },
  leaseUntil: { type: Date, required: true },
  acquiredAt: { type: Date, default: Date.now }
});

SchedulerLockSchema.index({ leaseUntil: 1 }, { expireAfterSeconds: 300 });

module.exports = mongoose.model('SchedulerLock', SchedulerLockSchema);
