/**
 * Bounded-Concurrency Producer-Consumer Job Queue (OS / Scheduling).
 *
 * Features:
 *  - Limits simultaneous heavy OCR/AI tasks (`concurrency`) to prevent RAM/CPU thrashing.
 *  - Tracks full job lifecycle: queued -> processing -> completed | failed | dead_letter.
 *  - Automatic retries with exponential backoff + jitter.
 *  - Dead-Letter Queue (DLQ) for permanently failed jobs so operators can inspect them.
 */
const { v4: uuidv4 } = require('uuid');

class JobQueue {
  constructor({ name = 'ocr-pipeline', concurrency = 2, maxRetries = 2, baseRetryMs = 500 } = {}) {
    this.name = name;
    this.concurrency = concurrency;
    this.maxRetries = maxRetries;
    this.baseRetryMs = baseRetryMs;

    this.pending = [];
    this.activeCount = 0;
    this.jobs = new Map(); // jobId -> metadata
    this.deadLetterQueue = [];
    this.handler = null;
    this.metrics = { enqueued: 0, completed: 0, retried: 0, deadLettered: 0, totalDurationMs: 0 };
  }

  registerProcessor(handlerFn) {
    this.handler = handlerFn;
  }

  enqueue(payload, options = {}) {
    const job = {
      id: options.id || uuidv4(),
      payload,
      attempts: 0,
      maxRetries: options.maxRetries ?? this.maxRetries,
      status: 'queued',
      enqueuedAt: Date.now(),
      startedAt: null,
      finishedAt: null,
      lastError: null
    };

    this.jobs.set(job.id, job);
    this.pending.push(job);
    this.metrics.enqueued += 1;

    // Schedule next dispatch asynchronously without blocking the HTTP request tick
    setImmediate(() => this._drain());
    return job;
  }

  _drain() {
    if (!this.handler) return;

    while (this.activeCount < this.concurrency && this.pending.length > 0) {
      const job = this.pending.shift();
      this.activeCount += 1;
      this._execute(job);
    }
  }

  async _execute(job) {
    job.attempts += 1;
    job.status = 'processing';
    job.startedAt = Date.now();

    try {
      await this.handler(job.payload, job);
      job.status = 'completed';
      job.finishedAt = Date.now();
      this.metrics.completed += 1;
      this.metrics.totalDurationMs += job.finishedAt - job.startedAt;
    } catch (err) {
      job.lastError = err.message;

      if (job.attempts <= job.maxRetries) {
        this.metrics.retried += 1;
        job.status = 'queued';
        const jitter = Math.floor(Math.random() * 150);
        const delayMs = this.baseRetryMs * (2 ** (job.attempts - 1)) + jitter;
        setTimeout(() => {
          this.pending.push(job);
          this._drain();
        }, delayMs);
      } else {
        job.status = 'dead_letter';
        job.finishedAt = Date.now();
        this.metrics.deadLettered += 1;
        this.deadLetterQueue.push({
          id: job.id,
          payload: job.payload,
          attempts: job.attempts,
          error: job.lastError,
          failedAt: new Date().toISOString()
        });
        if (this.deadLetterQueue.length > 50) this.deadLetterQueue.shift();
      }
    } finally {
      this.activeCount -= 1;
      // Keep job history bounded
      if (this.jobs.size > 200) {
        const oldestKey = this.jobs.keys().next().value;
        this.jobs.delete(oldestKey);
      }
      this._drain();
    }
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  getStats() {
    const avgMs = this.metrics.completed > 0
      ? Math.round(this.metrics.totalDurationMs / this.metrics.completed)
      : 0;
    return {
      name: this.name,
      concurrency: this.concurrency,
      activeCount: this.activeCount,
      queuedCount: this.pending.length,
      deadLetterCount: this.deadLetterQueue.length,
      avgDurationMs: avgMs,
      ...this.metrics
    };
  }
}

module.exports = { JobQueue };
