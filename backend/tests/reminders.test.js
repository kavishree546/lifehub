const test = require('node:test');
const assert = require('node:assert/strict');
const { REMINDER_STATES, ReminderStateMachine, getReminderTypeForCategory } = require('../core/patterns/ReminderStateMachine');
const { DomainEventBus, EVENTS } = require('../core/patterns/DomainEventBus');
const { runRuleBasedExtraction } = require('../services/extraction');

test('ReminderStateMachine normalizes legacy statuses and handles recurring loops', () => {
  assert.equal(ReminderStateMachine.normalize('Pending'), REMINDER_STATES.PENDING);
  assert.equal(ReminderStateMachine.normalize('Sent'), REMINDER_STATES.PENDING);
  assert.equal(ReminderStateMachine.isActive('Pending'), true);
  assert.equal(ReminderStateMachine.isActive('PENDING'), true);
  assert.equal(ReminderStateMachine.isActive('COMPLETED'), false);

  const recurring = {
    status: 'PENDING',
    isRecurring: true,
    dueDate: new Date('2026-08-15'),
    notificationCount: 2
  };
  const out = ReminderStateMachine.transition(recurring, REMINDER_STATES.COMPLETED);
  assert.equal(out.looped, true);
  assert.equal(recurring.status, 'PENDING');
  assert.equal(recurring.dueDate.getMonth(), 8); // September
  assert.equal(recurring.notificationCount, 0);
});

test('getReminderTypeForCategory returns consistent mapping across upload & scheduler', () => {
  assert.equal(getReminderTypeForCategory('Loan Documents'), 'EMI Due Date');
  assert.equal(getReminderTypeForCategory('Passport'), 'Passport Expiry');
});

test('DomainEventBus notifies subscribers on publish', () => {
  const bus = new DomainEventBus();
  let received = null;
  bus.on(EVENTS.DOCUMENT_PROCESSED, (p) => { received = p; });
  bus.publish(EVENTS.DOCUMENT_PROCESSED, { docId: 'd42' });
  assert.equal(received.docId, 'd42');
  assert.equal(bus.emittedCount, 1);
});

test('Rule-based extraction NEVER fabricates fake PII when text is missing', () => {
  const { extractedData, fieldMeta } = runRuleBasedExtraction('Blank scanned page', 'PAN');
  assert.equal(extractedData['PAN Number'], null);
  assert.equal(extractedData['Name'], null);
  assert.equal(fieldMeta['PAN Number'].status, 'needs_review');
});
