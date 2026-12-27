/**
 * Resilient Outbound HTTP Wrapper with:
 *  - Timeout (AbortController)
 *  - Exponential Backoff Retry with Jitter
 *  - Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN)
 *
 * Prevents hanging external calls (Gemini, Twilio, SMTP) from cascading
 * into Node.js connection exhaustion.
 */
class CircuitBreaker {
  constructor({ name = 'external', failureThreshold = 3, resetTimeoutMs = 30 * 1000 } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.state = 'CLOSED';
    this.failures = 0;
    this.openedAt = 0;
    this.totalCalls = 0;
    this.totalFailures = 0;
  }

  canExecute() {
    if (this.state === 'CLOSED') return true;
    if (this.state === 'OPEN') {
      if (Date.now() - this.openedAt >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }
    return true; // HALF_OPEN allows a single probe
  }

  recordSuccess() {
    this.failures = 0;
    this.state = 'CLOSED';
  }

  recordFailure() {
    this.failures += 1;
    this.totalFailures += 1;
    if (this.failures >= this.failureThreshold || this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }

  async execute(fn, { retries = 2, baseDelayMs = 250, timeoutMs = 8000 } = {}) {
    this.totalCalls += 1;
    if (!this.canExecute()) {
      throw new Error(`CircuitBreaker [${this.name}] is OPEN. Failing fast.`);
    }

    let lastError;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const result = await withTimeout(fn, timeoutMs);
        this.recordSuccess();
        return result;
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          const jitter = Math.floor(Math.random() * 100);
          const delay = baseDelayMs * (2 ** attempt) + jitter;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    this.recordFailure();
    throw lastError;
  }

  getStatus() {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      totalCalls: this.totalCalls,
      totalFailures: this.totalFailures
    };
  }
}

const withTimeout = (fn, timeoutMs) =>
  new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Operation timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    Promise.resolve()
      .then(() => fn(controller.signal))
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });

const geminiBreaker = new CircuitBreaker({ name: 'gemini-ai', failureThreshold: 3, resetTimeoutMs: 45 * 1000 });
const smsBreaker = new CircuitBreaker({ name: 'twilio-sms', failureThreshold: 3, resetTimeoutMs: 60 * 1000 });

module.exports = { CircuitBreaker, withTimeout, geminiBreaker, smsBreaker };
