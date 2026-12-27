const mongoose = require('mongoose');

const ReminderSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document',
    default: null
  },
  type: {
    type: String,
    required: true,
    enum: [
      'Passport Expiry',
      'Driving Licence Renewal',
      'Insurance Renewal',
      'EMI Due Date',
      'Loan Maturity',
      'Credit Card Due Date',
      'Subscription Renewal',
      'Document Expiry'
    ]
  },
  title: {
    type: String,
    required: true
  },
  dueDate: {
    type: Date,
    required: true
  },
  // Canonical uppercase enum enforced via ReminderStateMachine
  // (Legacy values kept only for smooth read compatibility with old DB rows)
  status: {
    type: String,
    enum: ['PENDING', 'SNOOZED', 'COMPLETED', 'EXPIRED', 'DISMISSED', 'Pending', 'Sent', 'Dismissed'],
    default: 'PENDING'
  },
  isRecurring: {
    type: Boolean,
    default: false
  },
  amount: {
    type: Number,
    default: 0
  },
  priority: {
    type: String,
    enum: ['Low', 'Medium', 'High'],
    default: 'Medium'
  },
  lastSentAt: {
    type: Date,
    default: null
  },
  nextReminderAt: {
    type: Date,
    default: null
  },
  snoozeUntil: {
    type: Date,
    default: null
  },
  notificationCount: {
    type: Number,
    default: 0
  },
  // Idempotency guard so retries/restarts never double-notify the same window
  lastIdempotencyKey: {
    type: String,
    default: null
  },
  completedAt: {
    type: Date,
    default: null
  }
}, {
  timestamps: true
});

// Compound indexes for dashboard and scheduler scans
ReminderSchema.index({ user: 1, status: 1, dueDate: 1 });
ReminderSchema.index({ status: 1, nextReminderAt: 1, notificationCount: 1 });
ReminderSchema.index({ user: 1, document: 1, type: 1 });

module.exports = mongoose.model('Reminder', ReminderSchema);
