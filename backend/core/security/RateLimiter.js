/**
 * Sliding-Window Log Rate Limiter (CN / Traffic Shaping).
 *
 * Unlike fixed-window counters (which allow 2x bursts at window boundaries),
 * a sliding window tracks exact request timestamps per client key so traffic
 * limits are strictly enforced over any rolling interval.
 */
class SlidingWindowRateLimiter {
  constructor({ windowMs = 15 * 60 * 1000, max = 100, name = 'api' } = {}) {
    this.windowMs = windowMs;
    this.max = max;
    this.name = name;
    this.hits = new Map();
    this.blockedCount = 0;
  }

  consume(key) {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const timestamps = (this.hits.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.max) {
      this.hits.set(key, timestamps);
      this.blockedCount += 1;
      const oldest = timestamps[0];
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000))
      };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, this.max - timestamps.length),
      retryAfterSec: 0
    };
  }

  middleware(keyFn = (req) => `${this.name}:${req.user?._id || req.ip}`) {
    return (req, res, next) => {
      const key = keyFn(req);
      const verdict = this.consume(key);

      res.setHeader('X-RateLimit-Limit', String(this.max));
      res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
      res.setHeader('X-RateLimit-Policy', `sliding-window;w=${Math.round(this.windowMs / 1000)}`);

      if (!verdict.allowed) {
        res.setHeader('Retry-After', String(verdict.retryAfterSec));
        return res.status(429).json({
          success: false,
          message: `Too many requests (${this.name}). Retry after ${verdict.retryAfterSec}s.`
        });
      }
      return next();
    };
  }

  cleanup() {
    const cutoff = Date.now() - this.windowMs;
    for (const [key, list] of this.hits.entries()) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) this.hits.delete(key);
      else this.hits.set(key, active);
    }
  }
}

module.exports = { SlidingWindowRateLimiter };
