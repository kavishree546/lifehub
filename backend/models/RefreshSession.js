const mongoose = require('mongoose');

/**
 * Tracks issued refresh tokens by SHA-256 hash + token family ID.
 * Enables:
 *  - Server-side revocation on logout
 *  - Strict Refresh Token Rotation
 *  - Replay-attack detection (reusing a rotated token revokes the whole family!)
 */
const RefreshSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  familyId: {
    type: String,
    required: true
  },
  jti: {
    type: String,
    required: true,
    unique: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  userAgent: {
    type: String,
    default: ''
  },
  ipAddress: {
    type: String,
    default: ''
  },
  revokedAt: {
    type: Date,
    default: null
  },
  replacedByJti: {
    type: String,
    default: null
  },
  expiresAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
RefreshSessionSchema.index({ user: 1, familyId: 1 });

module.exports = mongoose.model('RefreshSession', RefreshSessionSchema);
