# LifeHub AI — Personal Identity, Compliance & Emergency Continuity OS

Hardened MERN-stack personal document vault showcasing practical **DBMS, OS, Computer Networks, System Design, OOP, and DSA** engineering.

> **Interview Study Guide:** See [docs/STUDY_GUIDE.md](./docs/STUDY_GUIDE.md) for a feature-by-feature, line-by-line code walkthrough mapped to Core CS concepts.

## Key Capabilities & Core CS Map

| Subject | Implemented In Project |
| :--- | :--- |
| **DBMS** | Compound & TTL indexes (`Document`, `Reminder`, `ShareLink`, `RefreshSession`), normalized `ChatThread`/`ChatMessage` (cursor pagination), atomic `ShareLink` `findOneAndUpdate` (no TOCTOU race), optional ACID multi-doc delete transaction, `GET /api/system/explain-demo` |
| **OS & Concurrency** | Bounded-concurrency `JobQueue` with exponential backoff + Dead-Letter Queue, streaming AES-256-GCM encryption (`StreamCrypto`), Mongo-backed distributed lease lock for multi-instance cron scheduler, single-flight refresh mutex in `AuthContext.jsx` |
| **Computer Networks** | Refresh token rotation with token-family replay detection, HMAC-SHA256 expiring signed download URLs (`timingSafeEqual`), `ETag`/`304 Not Modified`, SSE real-time pipeline updates (`/api/system/events/stream`), sliding-window rate limiter, Circuit Breaker + timeouts |
| **System Design** | AES-256-GCM Envelope Encryption (DEK/KEK), SHA-256 hash-chained tamper-evident `AuditLog` (`/api/auth/audit-logs/verify`), `X-Request-Id` tracing, `/health/live`, `/health/ready`, `/metrics`, Dead-Man's Switch Emergency Family Access |
| **OOP & Patterns** | `ReminderStateMachine` (State), `DocumentPipeline` (Chain of Responsibility), `DomainEventBus` (Observer), `GeminiClientFactory` & `NotificationChannelFactory` (Factory/Strategy) |
| **DSA** | `MinHeap` urgency queue, O(1) `LRUCache`, Prefix `Trie` autocomplete, `IdentityGraph` (Levenshtein + Union-Find), `IntervalAnalyzer` (sweep-line coverage gaps & cashflow collisions), `HybridRetriever` (BM25 + TF-IDF Cosine + RRF), SHA-256 dedupe hashing |

## Setup

1. Backend:
   ```bash
   cd backend
   npm install
   cp .env.example .env   # fill MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET (optional: GEMINI_API_KEY, ENCRYPTION_KEY, CLOUDINARY_URL, SMTP, Twilio)
   npm run dev
   ```
2. Frontend:
   ```bash
   cd ../frontend
   npm install
   npm run dev
   ```
3. Run Tests & Build:
   ```bash
   cd backend && npm test
   cd ../frontend && npm run build
   ```

## Security Notes
- Public `/uploads` static serving has been **removed**. Files are encrypted with AES-256-GCM at rest and streamed strictly through authenticated or HMAC-signed `/api/documents/:id/file` endpoints.
- Without `GEMINI_API_KEY`, fallback extraction returns `null` + `needs_review` status for human verification (**never fabricates fake personal data**).
- Before any document context is sent to Gemini, `PiiFirewall` locally masks Aadhaar, PAN, Passport, DL, Phone, Email, and Account numbers.
