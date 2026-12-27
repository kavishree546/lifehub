/**
 * Server-Sent Events (SSE) Real-Time Push Hub.
 *
 * Replaces 5-second HTTP polling in Vault.jsx with persistent unidirectional
 * HTTP/1.1 streaming (text/event-stream) scoped strictly per authenticated userId.
 */
class SSEHub {
  constructor() {
    this.clients = new Map(); // userId -> Set<res>
  }

  subscribe(userId, res) {
    const key = String(userId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    if (!this.clients.has(key)) {
      this.clients.set(key, new Set());
    }
    this.clients.get(key).add(res);

    // Send initial connection heartbeat event
    this._writeEvent(res, 'connected', { ok: true, ts: Date.now() });

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    return () => {
      clearInterval(keepAlive);
      const set = this.clients.get(key);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.clients.delete(key);
      }
    };
  }

  emit(userId, eventName, payload) {
    const key = String(userId);
    const set = this.clients.get(key);
    if (!set || set.size === 0) return;

    for (const res of set) {
      this._writeEvent(res, eventName, payload);
    }
  }

  _writeEvent(res, eventName, payload) {
    try {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // Ignore closed stream errors; cleanup handler removes stale sockets.
    }
  }

  getConnectionCount() {
    let total = 0;
    for (const set of this.clients.values()) total += set.size;
    return total;
  }
}

const sseHub = new SSEHub();

module.exports = { SSEHub, sseHub };
