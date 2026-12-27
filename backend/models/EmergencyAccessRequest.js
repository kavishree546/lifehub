const mongoose = require('mongoose');

/**
 * Dead-Man's Switch / Emergency Family Access Request.
 *
 * State machine:
 *   PENDING_COOLDOWN -> CANCELLED_BY_OWNER (owner checks in & blocks)
 *   PENDING_COOLDOWN -> APPROVED (owner explicitly approves immediately)
 *   PENDING_COOLDOWN -> UNLOCKED (cooldown timer expires without response!)
 */
const EmergencyAccessRequestSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  nomineeEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },
  reason: {
    type: String,
    default: 'Emergency family access requested'
  },
  requestedCategories: {
    type: [String],
    default: []
  },
  status: {
    type: String,
    enum: ['PENDING_COOLDOWN', 'CANCELLED_BY_OWNER', 'APPROVED', 'UNLOCKED', 'EXPIRED'],
    default: 'PENDING_COOLDOWN'
  },
  unlockAt: {
    type: Date,
    required: true
  },
  resolvedAt: {
    type: Date,
    default: null
  },
  // Stored as SHA-256 hash
  accessTokenHash: {
    type: String,
    default: null
  },
  accessExpiresAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

EmergencyAccessRequestSchema.index({ owner: 1, status: 1, createdAt: -1 });
EmergencyAccessRequestSchema.index({ status: 1, unlockAt: 1 });

module.exports = mongoose.model('EmergencyAccessRequest', EmergencyAccessRequestSchema);
