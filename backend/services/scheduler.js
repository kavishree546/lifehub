const cron = require('node-cron');
const crypto = require('crypto');
const Document = require('../models/Document');
const Reminder = require('../models/Reminder');
const EmergencyAccessRequest = require('../models/EmergencyAccessRequest');
const { sendEmail } = require('./email');
const { sendSms } = require('./sms');
const { recordAudit } = require('./audit');
const { withDistributedLock } = require('../core/os/DistributedLock');
const {
  REMINDER_STATES,
  ACTIVE_STATES,
  ReminderStateMachine,
  getReminderTypeForCategory
} = require('../core/patterns/ReminderStateMachine');
const { NotificationChannelFactory } = require('../core/patterns/ProviderStrategies');
const { MinHeap, computeReminderUrgencyScore } = require('../core/dsa/MinHeap');
const config = require('../config/env');

const emailChannel = NotificationChannelFactory.create('email', { sendEmail });
const smsChannel = NotificationChannelFactory.create('sms', { sendSms });

/**
 * Audit document expiry dates & keep statuses/reminders in sync using a
 * single canonical category->type mapper (`getReminderTypeForCategory`).
 */
const auditDocuments = async () => {
  console.log('[Scheduler] Running document expiry audit...');
  const documents = await Document.find({ expiryDate: { $ne: null } });
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  for (const doc of documents) {
    const newStatus = doc.expiryDate < now
      ? 'Expired'
      : doc.expiryDate <= thirtyDaysFromNow
        ? 'Expiring'
        : 'Active';

    if (doc.status !== newStatus) {
      doc.status = newStatus;
      await doc.save();
    }

    if (newStatus === 'Expired' || newStatus === 'Expiring') {
      const reminderType = getReminderTypeForCategory(doc.category);
      const existing = await Reminder.findOne({
        user: doc.user,
        document: doc._id,
        type: reminderType
      });

      if (!existing) {
        await Reminder.create({
          user: doc.user,
          document: doc._id,
          type: reminderType,
          title: newStatus === 'Expired'
            ? `${doc.category} (${doc.name}) has expired!`
            : `${doc.category} (${doc.name}) expires soon on ${doc.expiryDate.toISOString().split('T')[0]}`,
          dueDate: doc.expiryDate,
          status: REMINDER_STATES.PENDING,
          nextReminderAt: doc.expiryDate
        });
      }
    }
  }
};

/**
 * Prioritizes reminders using a Binary Min-Heap and sends notifications with:
 *  - Idempotency keys (prevents duplicate alerts for the same attempt window)
 *  - Canonical ReminderStateMachine (never hides non-recurring overdue items!)
 */
const auditReminders = async () => {
  console.log('[Scheduler] Running Min-Heap reminder notification audit...');
  const reminders = await Reminder.find({
    status: { $in: [...ACTIVE_STATES, 'Pending', 'Sent'] }
  }).populate('user');

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Rank candidates by urgency in a Min-Heap Priority Queue
  const heap = new MinHeap((a, b) => a.urgency - b.urgency);
  for (const reminder of reminders) {
    heap.push({ reminder, urgency: computeReminderUrgencyScore(reminder, now) });
  }

  let notificationsSent = 0;

  while (!heap.isEmpty()) {
    const { reminder } = heap.pop();
    if (!reminder.user || !reminder.user.email) continue;

    // Normalize legacy status strings if present
    reminder.status = ReminderStateMachine.normalize(reminder.status);

    const dueDate = new Date(reminder.dueDate);
    const targetDate = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
    const diffDays = Math.ceil((targetDate - today) / (1000 * 60 * 60 * 24));

    const settings = reminder.user.reminderSettings || {};
    const firstDays = Number.isInteger(settings.firstNotificationDays) ? settings.firstNotificationDays : 3;
    const retryHours = Number.isInteger(settings.ignoredReminderHours) ? settings.ignoredReminderHours : 5;
    const withinLeadWindow = diffDays <= firstDays;
    const dueForRetry = reminder.nextReminderAt && new Date(reminder.nextReminderAt) <= now;

    if ((!withinLeadWindow && !dueForRetry) || reminder.notificationCount >= 3) continue;

    // Idempotency key: reminderId + dueDate + attempt number
    const idempotencyKey = `${reminder._id}:${targetDate.toISOString().split('T')[0]}:${reminder.notificationCount + 1}`;
    if (reminder.lastIdempotencyKey === idempotencyKey) continue;

    const formattedDate = dueDate.toISOString().split('T')[0];
    const message = diffDays < 0
      ? `LifeHub OVERDUE alert: ${reminder.title}${reminder.amount ? ` of ₹${reminder.amount.toLocaleString()}` : ''} was due on ${formattedDate}.`
      : `LifeHub reminder: ${reminder.title}${reminder.amount ? ` of ₹${reminder.amount.toLocaleString()}` : ''} is due on ${formattedDate} (${diffDays} days remaining).`;

    const channels = settings.channels || {};
    if (channels.sms !== false && reminder.user.phone) {
      await smsChannel.send({ to: reminder.user.phone, body: message }).catch((err) => {
        console.error('[Scheduler] SMS error:', err.message);
      });
    }
    if (channels.email !== false && reminder.user.email) {
      if (!reminder.user.isVerified) {
        console.log(`[Scheduler] Skipping reminder email for unverified address: ${reminder.user.email}`);
      } else {
        await emailChannel.send({
          to: reminder.user.email,
          subject: `[LifeHub AI] ${reminder.title}`,
          text: `${message}\n\nOpen LifeHub AI to complete or snooze this reminder.`,
          html: `<p>${message}</p><p>Open LifeHub AI to complete or snooze this reminder.</p>`
        }).catch((err) => {
          console.error('[Scheduler] Email error:', err.message);
        });
      }
    }

    reminder.lastSentAt = now;
    reminder.notificationCount += 1;
    reminder.lastIdempotencyKey = idempotencyKey;
    reminder.snoozeUntil = null;
    reminder.nextReminderAt = reminder.notificationCount < 3
      ? new Date(now.getTime() + retryHours * 60 * 60 * 1000)
      : null;

    // Non-recurring reminders strictly in the past transition to EXPIRED (never silently pushed forward!)
    if (!reminder.isRecurring && diffDays < 0 && reminder.notificationCount >= 3) {
      ReminderStateMachine.transition(reminder, REMINDER_STATES.EXPIRED);
    }

    await reminder.save();
    await recordAudit({
      user: reminder.user._id,
      action: 'REMINDER_SENT',
      outcome: 'SUCCESS',
      resourceType: 'REMINDER',
      resourceId: String(reminder._id),
      metadata: { attempt: reminder.notificationCount, idempotencyKey },
      ipAddress: 'scheduler',
      userAgent: 'LifeHub scheduler'
    });
    notificationsSent += 1;
  }

  console.log(`[Scheduler] Sent ${notificationsSent} prioritized notifications.`);
};

/**
 * Only advances explicitly RECURRING past-due reminders (fixes the old bug
 * that hid overdue non-recurring bills and expired passports!).
 */
const advanceRecurringOverdueReminders = async () => {
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const recurring = await Reminder.find({
    isRecurring: true,
    status: { $in: [...ACTIVE_STATES, 'Pending', 'Sent'] }
  });

  for (const reminder of recurring) {
    const due = new Date(reminder.dueDate);
    const dueMidnight = new Date(due.getFullYear(), due.getMonth(), due.getDate());
    if (dueMidnight < todayMidnight) {
      const nextMonth = new Date(due);
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      reminder.dueDate = nextMonth;
      reminder.status = REMINDER_STATES.PENDING;
      reminder.lastSentAt = null;
      reminder.nextReminderAt = null;
      reminder.notificationCount = 0;
      reminder.lastIdempotencyKey = null;
      await reminder.save();
    }
  }
};

/**
 * Processes Dead-Man's Switch emergency requests whose cooldown elapsed
 * without owner cancellation.
 */
const processEmergencyCooldowns = async () => {
  const now = new Date();
  const ready = await EmergencyAccessRequest.find({
    status: 'PENDING_COOLDOWN',
    unlockAt: { $lte: now }
  }).populate('owner');

  for (const reqDoc of ready) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    reqDoc.accessTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    reqDoc.accessExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    reqDoc.status = 'UNLOCKED';
    reqDoc.resolvedAt = now;
    await reqDoc.save();

    await sendEmail({
      to: reqDoc.nomineeEmail,
      subject: '[LifeHub AI] Emergency Access Unlocked',
      text: `Your emergency access request has unlocked after the cooldown period.\n\nUse this read-only token at /emergency?unlock=${rawToken}\nExpires: ${reqDoc.accessExpiresAt.toISOString()}`,
      html: `<p>Your emergency access request has unlocked after the cooldown period.</p><p><strong>Token:</strong> <code>${rawToken}</code></p><p>Open <code>/emergency</code> in LifeHub AI to view permitted categories.</p>`
    }).catch(() => {});

    await recordAudit({
      user: reqDoc.owner?._id || null,
      action: 'EMERGENCY_ACCESS_UNLOCKED',
      outcome: 'WARNING',
      resourceType: 'EMERGENCY',
      resourceId: String(reqDoc._id),
      metadata: { nomineeEmail: reqDoc.nomineeEmail },
      ipAddress: 'scheduler',
      userAgent: 'LifeHub Dead-Man Switch'
    });
  }
};

const runLockedAuditCycle = async () => {
  // Mutual exclusion: only 1 backend instance runs this cycle at a time
  return withDistributedLock('lifehub:scheduler:main', 5 * 60 * 1000, async () => {
    await advanceRecurringOverdueReminders();
    await auditDocuments();
    await auditReminders();
    await processEmergencyCooldowns();
  });
};

const initScheduler = () => {
  cron.schedule(config.schedulerCron, async () => {
    try {
      const outcome = await runLockedAuditCycle();
      if (!outcome.acquired) {
        console.log('[Scheduler] Cycle skipped (lock held by another replica).');
      }
    } catch (err) {
      console.error('[Scheduler] Cycle error:', err.message);
    }
  });

  console.log(`[Scheduler] Initialized (${config.schedulerCron}) with Mongo distributed lease lock.`);

  // Run initial startup audit asynchronously
  setImmediate(() => {
    runLockedAuditCycle().catch((err) => console.error('[Scheduler] Startup audit error:', err.message));
  });
};

module.exports = {
  initScheduler,
  runLockedAuditCycle,
  auditDocuments,
  auditReminders,
  advanceRecurringOverdueReminders,
  processEmergencyCooldowns
};
