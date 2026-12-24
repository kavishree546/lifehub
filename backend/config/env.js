const crypto = require('crypto');

const isProd = process.env.NODE_ENV === 'production';

// Generate deterministic-per-process fallback secrets ONLY in non-production
// so local dev never crashes while production strictly fails closed.
const devFallback = (label, existing) => {
  if (existing && String(existing).trim()) return String(existing).trim();
  if (isProd) {
    throw new Error(`Missing required production environment variable: ${label}`);
  }
  console.warn(`[Config] ${label} not set. Using ephemeral dev fallback (set it in backend/.env).`);
  return crypto.createHash('sha256').update(`lifehub-dev:${label}`).digest('hex');
};

const getEncryptionKeyBuffer = () => {
  const raw = process.env.ENCRYPTION_KEY;
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw.trim())) {
    return Buffer.from(raw.trim(), 'hex');
  }
  if (raw && raw.trim().length > 0) {
    return crypto.createHash('sha256').update(raw.trim()).digest();
  }
  if (isProd) {
    throw new Error('Missing ENCRYPTION_KEY in production (64 hex chars required for AES-256-GCM).');
  }
  // Dev fallback derived from JWT_SECRET so uploaded encrypted files remain readable across dev restarts.
  const base = process.env.JWT_SECRET || 'lifehub-local-dev-kek';
  return crypto.createHash('sha256').update(`kek:${base}`).digest();
};

const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  port: parseInt(process.env.PORT || '5000', 10),
  mongoUri: process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lifehub-ai',
  jwtSecret: devFallback('JWT_SECRET', process.env.JWT_SECRET),
  jwtRefreshSecret: devFallback('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET),
  accessTokenExpiry: process.env.ACCESS_TOKEN_EXPIRY || '15m',
  refreshTokenExpiryDays: parseInt(process.env.REFRESH_TOKEN_EXPIRY_DAYS || '7', 10),
  fileUrlSecret: devFallback('FILE_URL_SECRET', process.env.FILE_URL_SECRET || process.env.JWT_SECRET),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  ocrWorkerConcurrency: Math.max(1, parseInt(process.env.OCR_WORKER_CONCURRENCY || '2', 10)),
  schedulerCron: process.env.SCHEDULER_CRON || '*/15 * * * *',
  getEncryptionKeyBuffer
};

module.exports = config;
