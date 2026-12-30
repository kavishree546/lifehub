require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const config = require('./config/env');
const connectDB = require('./config/db');
const { initScheduler } = require('./services/scheduler');
const { SlidingWindowRateLimiter } = require('./core/security/RateLimiter');
const { eventBus, EVENTS } = require('./core/patterns/DomainEventBus');
const { dashboardCache } = require('./core/dsa/LRUCache');
const { sseHub } = require('./core/security/SSEHub');

// Initialize database
connectDB();

// Wire Observer / Domain Events -> LRU Cache invalidation + SSE push notifications
const invalidateUserCache = ({ userId }) => {
  if (userId) dashboardCache.deleteByPrefix(`dashboard:${userId}`);
};

eventBus.on(EVENTS.DOCUMENT_UPLOADED, (payload) => {
  invalidateUserCache(payload);
  sseHub.emit(payload.userId, 'document:uploaded', payload);
});
eventBus.on(EVENTS.DOCUMENT_STAGE, (payload) => {
  sseHub.emit(payload.userId, 'document:stage', payload);
});
eventBus.on(EVENTS.DOCUMENT_PROCESSED, (payload) => {
  invalidateUserCache(payload);
  sseHub.emit(payload.userId, 'document:processed', payload);
});
eventBus.on(EVENTS.DOCUMENT_UPDATED, invalidateUserCache);
eventBus.on(EVENTS.DOCUMENT_DELETED, (payload) => {
  invalidateUserCache(payload);
  sseHub.emit(payload.userId, 'document:deleted', payload);
});
eventBus.on(EVENTS.REMINDER_UPDATED, invalidateUserCache);
eventBus.on(EVENTS.EMERGENCY_REQUESTED, (payload) => {
  sseHub.emit(payload.userId, 'emergency:requested', payload);
});

const app = express();

// Required behind Render/Railway reverse proxies for secure cookies & client IP
app.set('trust proxy', 1);

// Request correlation ID for observability across API -> Queue -> Logs
app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

// Security headers
app.use(helmet({ crossOriginResourcePolicy: false }));

// Strict CORS allowlist driven by environment variable (supports exact URLs or https://*.domain wildcards)
const isOriginAllowed = (origin) => {
  if (!origin) return true;
  return config.corsOrigins.some((pattern) => {
    const clean = pattern.replace(/\/+$/, '');
    if (clean === origin) return true;
    if (clean.includes('*')) {
      const escaped = clean.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${escaped}$`).test(origin);
    }
    return false;
  });
};

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    const err = new Error(`Origin ${origin} not allowed by CORS`);
    err.status = 403;
    return callback(err);
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Sliding-Window Rate Limiters (CN / Traffic Shaping)
const apiLimiter = new SlidingWindowRateLimiter({ name: 'api', windowMs: 15 * 60 * 1000, max: 300 });
const authLimiter = new SlidingWindowRateLimiter({ name: 'auth', windowMs: 15 * 60 * 1000, max: 40 });
const shareLimiter = new SlidingWindowRateLimiter({ name: 'share', windowMs: 15 * 60 * 1000, max: 30 });
const chatLimiter = new SlidingWindowRateLimiter({ name: 'chat', windowMs: 60 * 1000, max: 20 });

// Periodically prune expired sliding-window timestamps
setInterval(() => {
  apiLimiter.cleanup();
  authLimiter.cleanup();
  shareLimiter.cleanup();
  chatLimiter.cleanup();
}, 5 * 60 * 1000).unref();

app.use('/api/', apiLimiter.middleware());

// NOTE: Public static `/uploads` route REMOVED!
// All documents are AES-256-GCM encrypted at rest and streamed ONLY via
// authenticated or HMAC-signed `/api/documents/:id/file` requests.

// Routes
app.use('/api/auth', authLimiter.middleware(), require('./routes/auth'));
app.use('/api/documents', require('./routes/documents'));
app.use('/api/reminders', require('./routes/reminders'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/chat', chatLimiter.middleware(), require('./routes/chat'));
app.use('/api/shares/verify', shareLimiter.middleware());
app.use('/api/shares', require('./routes/shares'));
app.use('/api/emergency', require('./routes/emergency'));
app.use('/api/system', require('./routes/system'));

app.get('/', (req, res) => {
  res.send('LifeHub AI Backend API Running (Hardened Core CS Edition)...');
});

// Central Error Handler (never leaks internal stack/details in production)
app.use((err, req, res, next) => {
  console.error(`[Error reqId=${req.requestId}]`, err.stack);
  res.status(err.status || 500).json({
    success: false,
    requestId: req.requestId,
    message: config.isProd ? 'Internal Server Error' : (err.message || 'Internal Server Error')
  });
});

// Start distributed-lock-protected scheduler
initScheduler();

app.listen(config.port, () => {
  console.log(`Server listening on port ${config.port}`);
});
