/**
 * Domain Event Bus (OOP Observer / Pub-Sub Pattern).
 *
 * Decouples core routes from side effects like:
 *  - Dashboard LRU cache invalidation
 *  - Live SSE push notifications to connected browsers
 *  - Structured tamper-evident audit logging
 */
const EventEmitter = require('events');

const EVENTS = Object.freeze({
  DOCUMENT_UPLOADED: 'document.uploaded',
  DOCUMENT_STAGE: 'document.stage',
  DOCUMENT_PROCESSED: 'document.processed',
  DOCUMENT_UPDATED: 'document.updated',
  DOCUMENT_DELETED: 'document.deleted',
  REMINDER_UPDATED: 'reminder.updated',
  SHARE_REVOKED: 'share.revoked',
  EMERGENCY_REQUESTED: 'emergency.requested'
});

class DomainEventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(30);
    this.emittedCount = 0;
  }

  publish(eventName, payload = {}) {
    this.emittedCount += 1;
    this.emit(eventName, { ...payload, emittedAt: new Date().toISOString() });
  }
}

const eventBus = new DomainEventBus();

module.exports = { DomainEventBus, eventBus, EVENTS };
