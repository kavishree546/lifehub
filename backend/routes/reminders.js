const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Reminder = require('../models/Reminder');
const { protect } = require('../middleware/auth');
const { sendSms } = require('../services/sms');
const { sendEmail } = require('../services/email');
const {
  REMINDER_STATES,
  ACTIVE_STATES,
  ReminderStateMachine
} = require('../core/patterns/ReminderStateMachine');
const { eventBus, EVENTS } = require('../core/patterns/DomainEventBus');
const { MinHeap, computeReminderUrgencyScore } = require('../core/dsa/MinHeap');
const { findCashflowCollisions } = require('../core/dsa/IntervalAnalyzer');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const completeReminderHandler = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid reminder ID' });
    }
    const reminder = await Reminder.findOne({ _id: req.params.id, user: req.user._id });
    if (!reminder) {
      return res.status(404).json({ success: false, message: 'Reminder not found' });
    }

    const { looped } = ReminderStateMachine.transition(reminder, REMINDER_STATES.COMPLETED);
    await reminder.save();

    eventBus.publish(EVENTS.REMINDER_UPDATED, { userId: String(req.user._id), reminderId: String(reminder._id) });

    return res.json({
      success: true,
      message: looped ? 'Recurring reminder advanced to next month' : 'Reminder completed successfully',
      reminder,
      looped
    });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Server error completing reminder' });
  }
};

router.post('/test-email', protect, async (req, res) => {
  try {
    if (!req.user.email) {
      return res.status(400).json({ success: false, message: 'No registered email found for this account' });
    }
    const result = await sendEmail({
      to: req.user.email,
      subject: '[LifeHub AI] Test Reminder Email',
      text: `Hello! This confirms reminder emails are configured for your registered address (${req.user.email}).`,
      html: `<p>Hello! This confirms reminder emails are configured for your registered address (<strong>${req.user.email}</strong>).</p>`
    });
    return res.json({
      success: result.success,
      mocked: Boolean(result.mocked),
      verified: Boolean(req.user.isVerified),
      message: result.mocked
        ? `Test email logged to backend/sent_emails.log (add SMTP_HOST/SMTP_USER/SMTP_PASS for real inbox delivery to ${req.user.email}).`
        : `Test email sent to ${req.user.email}!`
    });
  } catch (error) {
    console.error('Test Email Error:', error.message);
    return res.status(502).json({ success: false, message: 'Email provider could not deliver the test message' });
  }
});

router.post('/test-sms', protect, async (req, res) => {
  try {
    if (!req.user.phone) {
      return res.status(400).json({ success: false, message: 'Save a phone number before sending a test SMS' });
    }
    const result = await sendSms({
      to: req.user.phone,
      body: 'LifeHub AI test SMS. Your reminder notifications are configured.'
    });
    return res.json({
      success: result.success,
      mocked: result.mocked || false,
      message: result.success ? 'Test SMS sent' : result.reason
    });
  } catch (error) {
    console.error('Test SMS Error:', error.message);
    return res.status(502).json({ success: false, message: 'SMS provider could not deliver the test message' });
  }
});

// GET /api/reminders — Also returns Min-Heap urgency rank & cashflow collision windows
router.get('/', protect, async (req, res) => {
  try {
    const reminders = await Reminder.find({ user: req.user._id })
      .populate('document', 'name category')
      .sort({ dueDate: 1 })
      .lean();

    const normalized = reminders.map((r) => ({
      ...r,
      status: ReminderStateMachine.normalize(r.status)
    }));

    const active = normalized.filter((r) => ReminderStateMachine.isActive(r.status));
    const prioritized = MinHeap.topK(
      active.map((r) => ({ ...r, urgencyScore: Number(computeReminderUrgencyScore(r).toFixed(2)) })),
      active.length,
      (a, b) => a.urgencyScore - b.urgencyScore
    );
    const cashflowCollisions = findCashflowCollisions(active, 7, 2);

    return res.json({
      success: true,
      reminders: normalized,
      prioritized,
      cashflowCollisions
    });
  } catch (error) {
    console.error('Fetch Reminders Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error fetching reminders' });
  }
});

// Shared handler (removes the old awkward 307 redirect!)
router.put('/:id/complete', protect, completeReminderHandler);
router.put('/:id/dismiss', protect, completeReminderHandler);

router.put('/:id/tomorrow', protect, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid reminder ID' });
    }
    const reminder = await Reminder.findOne({ _id: req.params.id, user: req.user._id });
    if (!reminder) {
      return res.status(404).json({ success: false, message: 'Reminder not found' });
    }
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    ReminderStateMachine.transition(reminder, REMINDER_STATES.SNOOZED, { snoozeUntil: tomorrow });
    await reminder.save();
    eventBus.publish(EVENTS.REMINDER_UPDATED, { userId: String(req.user._id), reminderId: String(reminder._id) });
    return res.json({ success: true, reminder });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error snoozing reminder' });
  }
});

router.put('/:id/snooze', protect, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid reminder ID' });
    }
    const reminder = await Reminder.findOne({ _id: req.params.id, user: req.user._id });
    if (!reminder) {
      return res.status(404).json({ success: false, message: 'Reminder not found' });
    }
    const snoozeUntil = new Date(req.body.snoozeUntil);
    if (Number.isNaN(snoozeUntil.getTime()) || snoozeUntil <= new Date()) {
      return res.status(400).json({ success: false, message: 'Choose a future snooze time' });
    }
    ReminderStateMachine.transition(reminder, REMINDER_STATES.SNOOZED, { snoozeUntil });
    await reminder.save();
    eventBus.publish(EVENTS.REMINDER_UPDATED, { userId: String(req.user._id), reminderId: String(reminder._id) });
    return res.json({ success: true, reminder });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error snoozing reminder' });
  }
});

router.post('/', protect, async (req, res) => {
  const { title, type, dueDate, isRecurring, amount, priority } = req.body;
  try {
    if (!title || !type || !dueDate) {
      return res.status(400).json({ success: false, message: 'Please provide title, type, and due date' });
    }

    const reminder = await Reminder.create({
      user: req.user._id,
      title,
      type,
      dueDate: new Date(dueDate),
      isRecurring: Boolean(isRecurring),
      amount: Number(amount) || 0,
      priority: priority || 'Medium',
      status: REMINDER_STATES.PENDING
    });

    eventBus.publish(EVENTS.REMINDER_UPDATED, { userId: String(req.user._id), reminderId: String(reminder._id) });
    return res.status(201).json({ success: true, message: 'Custom reminder created', reminder });
  } catch (error) {
    console.error('Create Reminder Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error creating reminder' });
  }
});

module.exports = router;
