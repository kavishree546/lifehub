/**
 * Reminder State Machine (OOP State Pattern).
 *
 * Permanently eliminates the status enum drift bug (`PENDING` vs `Pending` vs `Sent`)
 * by defining one canonical set of states and strictly validated transitions.
 */

const REMINDER_STATES = Object.freeze({
  PENDING: 'PENDING',
  SNOOZED: 'SNOOZED',
  COMPLETED: 'COMPLETED',
  EXPIRED: 'EXPIRED',
  DISMISSED: 'DISMISSED'
});

const ACTIVE_STATES = Object.freeze([
  REMINDER_STATES.PENDING,
  REMINDER_STATES.SNOOZED
]);

// Map legacy DB records gracefully during normalization
const LEGACY_MAP = {
  Pending: REMINDER_STATES.PENDING,
  Sent: REMINDER_STATES.PENDING,
  Dismissed: REMINDER_STATES.DISMISSED,
  PENDING: REMINDER_STATES.PENDING,
  SNOOZED: REMINDER_STATES.SNOOZED,
  COMPLETED: REMINDER_STATES.COMPLETED,
  EXPIRED: REMINDER_STATES.EXPIRED,
  DISMISSED: REMINDER_STATES.DISMISSED
};

const ALLOWED_TRANSITIONS = Object.freeze({
  PENDING: ['SNOOZED', 'COMPLETED', 'EXPIRED', 'DISMISSED', 'PENDING'],
  SNOOZED: ['PENDING', 'COMPLETED', 'EXPIRED', 'DISMISSED', 'SNOOZED'],
  EXPIRED: ['PENDING', 'COMPLETED', 'DISMISSED', 'SNOOZED'],
  COMPLETED: ['PENDING'], // Allowed only when a recurring reminder loops
  DISMISSED: []
});

class ReminderStateMachine {
  static normalize(rawStatus) {
    return LEGACY_MAP[rawStatus] || REMINDER_STATES.PENDING;
  }

  static isActive(rawStatus) {
    return ACTIVE_STATES.includes(this.normalize(rawStatus));
  }

  static canTransition(currentStatus, targetStatus) {
    const from = this.normalize(currentStatus);
    const to = this.normalize(targetStatus);
    const allowed = ALLOWED_TRANSITIONS[from] || [];
    return allowed.includes(to);
  }

  static transition(reminder, targetStatus, options = {}) {
    const from = this.normalize(reminder.status);
    const to = this.normalize(targetStatus);

    if (!this.canTransition(from, to)) {
      throw new Error(`Invalid reminder transition: ${from} -> ${to}`);
    }

    reminder.status = to;

    if (to === REMINDER_STATES.SNOOZED && options.snoozeUntil) {
      reminder.snoozeUntil = options.snoozeUntil;
      reminder.nextReminderAt = options.snoozeUntil;
    } else if (to === REMINDER_STATES.COMPLETED) {
      if (reminder.isRecurring) {
        const nextMonth = new Date(reminder.dueDate);
        nextMonth.setMonth(nextMonth.getMonth() + 1);
        reminder.dueDate = nextMonth;
        reminder.status = REMINDER_STATES.PENDING;
        reminder.lastSentAt = null;
        reminder.nextReminderAt = null;
        reminder.snoozeUntil = null;
        reminder.notificationCount = 0;
        return { looped: true, status: reminder.status };
      }
      reminder.completedAt = new Date();
      reminder.nextReminderAt = null;
      reminder.snoozeUntil = null;
    } else if (to === REMINDER_STATES.DISMISSED) {
      reminder.nextReminderAt = null;
      reminder.snoozeUntil = null;
    }

    return { looped: false, status: reminder.status };
  }
}

/**
 * Single source of truth mapping document category -> reminder type
 * (fixes the duplicate mismatch between routes/documents.js and services/scheduler.js!).
 */
const getReminderTypeForCategory = (category) => {
  switch (category) {
    case 'Passport':
      return 'Passport Expiry';
    case 'Driving Licence':
      return 'Driving Licence Renewal';
    case 'Insurance Policy':
      return 'Insurance Renewal';
    case 'Loan Documents':
      return 'EMI Due Date';
    default:
      return 'Document Expiry';
  }
};

module.exports = {
  REMINDER_STATES,
  ACTIVE_STATES,
  ReminderStateMachine,
  getReminderTypeForCategory
};
