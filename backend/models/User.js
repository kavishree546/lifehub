const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  phone: {
    type: String,
    trim: true,
    default: ''
  },
  reminderSettings: {
    firstNotificationDays: {
      type: Number,
      default: 3,
      min: 0,
      max: 30
    },
    ignoredReminderHours: {
      type: Number,
      default: 5,
      min: 1,
      max: 168
    },
    channels: {
      sms: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      dashboard: { type: Boolean, default: true }
    }
  },
  // Dead-Man's Switch / Emergency Family Access settings
  emergencySettings: {
    enabled: { type: Boolean, default: false },
    nomineeName: { type: String, trim: true, default: '' },
    nomineeEmail: { type: String, trim: true, lowercase: true, default: '' },
    cooldownHours: { type: Number, default: 72, min: 1, max: 720 },
    allowedCategories: {
      type: [String],
      default: ['Insurance Policy', 'Loan Documents', 'Medical Records', 'Property Documents']
    }
  },
  password: {
    type: String,
    required: true
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user'
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  // Stored as SHA-256 hashes (never plaintext!)
  verificationToken: {
    type: String,
    select: false
  },
  resetPasswordToken: {
    type: String,
    select: false
  },
  resetPasswordExpires: {
    type: Date,
    select: false
  }
}, {
  timestamps: true
});

UserSchema.methods.matchPassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

// Always return a safe projection that never leaks password or reset/verify tokens
UserSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    email: this.email,
    role: this.role,
    isVerified: this.isVerified,
    phone: this.phone,
    reminderSettings: this.reminderSettings,
    emergencySettings: this.emergencySettings
  };
};

module.exports = mongoose.model('User', UserSchema);
