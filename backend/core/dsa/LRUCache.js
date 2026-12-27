/**
 * O(1) LRU (Least Recently Used) Cache with optional per-entry TTL.
 *
 * Uses a HashMap + Doubly Linked List (via JS Map insertion order):
 *  - get():    O(1)
 *  - set():    O(1)
 *  - delete(): O(1)
 *
 * Used to cache expensive dashboard aggregations (Identity Graph, Health Score,
 * Interval Coverage Analysis). Automatically invalidated via DomainEventBus
 * whenever a user uploads, updates, or deletes a document or reminder.
 */
class LRUCache {
  constructor(maxSize = 100, defaultTtlMs = 60 * 1000) {
    this.maxSize = maxSize;
    this.defaultTtlMs = defaultTtlMs;
    this.store = new Map();
    this.stats = { hits: 0, misses: 0, evictions: 0, invalidations: 0 };
  }

  get(key) {
    if (!this.store.has(key)) {
      this.stats.misses += 1;
      return undefined;
    }

    const entry = this.store.get(key);
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.stats.misses += 1;
      return undefined;
    }

    // Move key to the most-recently-used end
    this.store.delete(key);
    this.store.set(key, entry);
    this.stats.hits += 1;
    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      // Evict the least-recently-used key (first key in insertion order)
      const oldestKey = this.store.keys().next().value;
      this.store.delete(oldestKey);
      this.stats.evictions += 1;
    }

    this.store.set(key, {
      value,
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0
    });
  }

  delete(key) {
    if (this.store.delete(key)) {
      this.stats.invalidations += 1;
    }
  }

  deleteByPrefix(prefix) {
    for (const key of Array.from(this.store.keys())) {
      if (String(key).startsWith(prefix)) {
        this.store.delete(key);
        this.stats.invalidations += 1;
      }
    }
  }

  clear() {
    this.store.clear();
  }

  getStats() {
    const total = this.stats.hits + this.stats.misses;
    return {
      ...this.stats,
      size: this.store.size,
      maxSize: this.maxSize,
      hitRate: total === 0 ? 0 : Number(((this.stats.hits / total) * 100).toFixed(1))
    };
  }
}

// Shared cache instance for dashboard aggregations
const dashboardCache = new LRUCache(200, 60 * 1000);

module.exports = { LRUCache, dashboardCache };
