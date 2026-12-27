const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const ShareLinkSchema = new mongoose.Schema({
  // Primary document (for single-doc share links)
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    required: true
  },
  // Optional multi-document bundle support (e.g., "Passport Renewal Pack")
  documents: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document'
  }],
  bundleTitle: {
    type: String,
    default: null
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  token: {
    type: String,
    required: true,
    unique: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  password: {
    type: String,
    default: null
  },
  maxDownloads: {
    type: Number,
    default: null
  },
  downloadCount: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

// Automatic MongoDB TTL cleanup after expiry
ShareLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
ShareLinkSchema.index({ user: 1, document: 1, createdAt: -1 });

ShareLinkSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

ShareLinkSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return true;
  return bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('ShareLink', ShareLinkSchema);
