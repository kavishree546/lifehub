# LifeHub AI — Complete Feature-by-Feature Code & Core CS Study Guide

> **Purpose:** Use this guide to study every single feature in LifeHub AI before your interview.
> Each section covers: **(1) Where the code lives**, **(2) Core CS concept & WHY it exists**, **(3) Line-by-line code explanation**, and **(4) What the interviewer will ask**.

---

## Architecture Overview (System Design)

```text
React 18 (Vite) ──► Express API (Helmet, CORS Allowlist, Sliding-Window Rate Limiter, X-Request-Id)
                         │
                         ├──► Auth & Refresh Sessions (SHA-256 Token Rotation + Replay Detection)
                         ├──► Encrypted File Streaming (AES-256-GCM Envelope + HMAC Signed URLs + ETag)
                         ├──► OS JobQueue (Bounded Concurrency, Backoff Retries, Dead-Letter Queue)
                         │         └──► DocumentPipeline (Chain of Responsibility)
                         │                   └──► Load → OCR → PII Redact → Classify → Extract → Summarize → Sync Reminder
                         ├──► DomainEventBus (Observer) ──► LRU Cache Invalidation + SSE Live Stream
                         ├──► Hybrid RAG (BM25 + TF-IDF Cosine + RRF) ──► PiiFirewall ──► Gemini Circuit Breaker
                         ├──► Identity Graph (Levenshtein + Union-Find) + Interval Sweep-Line Analyzer
                         ├──► Reminder State Machine + Min-Heap Priority Queue + Mongo Distributed Lease Lock
                         ├──► Tamper-Evident Audit Log (SHA-256 Hash Chain)
                         └──► Dead-Man's Switch (Emergency Family Access Protocol)
```

---

## Feature 1: Hardened Auth, Refresh Token Rotation & Replay Detection
- **Files:** `backend/models/RefreshSession.js`, `backend/models/User.js`, `backend/routes/auth.js`, `frontend/src/context/AuthContext.jsx`
- **Core CS Concepts:** **CN / Security** (Auth, Token Families, Replay Attack Prevention, Timing/Enumeration Safety), **DBMS** (TTL index, SHA-256 hashed tokens), **OS/Concurrency** (Single-flight Promise Mutex on Frontend).

### How `routes/auth.js` works line by line
1. **`hashToken(raw)`**: Uses `crypto.createHash('sha256')` so **raw refresh/reset/verification tokens are NEVER stored in MongoDB**. Even if a database backup leaks, attackers cannot hijack active sessions.
2. **`issueRefreshSession(user, req, familyId)`**:
   - Generates a unique `jti` (JWT ID) and assigns a shared `familyId` for the login session.
   - Signs the JWT refresh token containing `{ id, jti, fam }`.
   - Saves `{ user, familyId, jti, tokenHash, expiresAt }` into `RefreshSession`. MongoDB's **TTL index** (`{ expiresAt: 1 }, { expireAfterSeconds: 0 }`) automatically deletes expired sessions.
3. **`POST /api/auth/refresh` (Rotation + Replay Detection)**:
   - Reads `req.cookies.refreshToken` (HttpOnly cookie, invisible to JS/XSS).
   - Looks up `RefreshSession.findOne({ tokenHash })`.
   - **Key Security Line (`if (stored.revokedAt)`):** If an attacker steals an *old* refresh token and tries to use it after the real user already rotated it, we detect replay, immediately revoke **ALL** sessions sharing `familyId`, log `REFRESH_REPLAY_DETECTED`, clear the cookie, and return `401`.
   - Otherwise, issues a new token in the same `familyId`, sets `stored.revokedAt = new Date()` and `stored.replacedByJti = newJti`.
4. **`POST /api/auth/logout`**: Revokes the entire `familyId` server-side in MongoDB instead of only clearing the browser cookie (fixes the old stateless logout bug).
5. **`POST /api/auth/forgot-password`**: Always returns `200` with the same generic message regardless of whether the email exists — prevents **user enumeration**.
6. **`User.methods.toSafeJSON()`**: Explicitly whitelists safe fields so `PUT /api/auth/me` never leaks `verificationToken`, `resetPasswordToken`, or `password`.

### How `frontend/src/context/AuthContext.jsx` works line by line
1. **`refreshPromiseRef = useRef(null)`**: Implements a **single-flight mutex**.
2. **`performSingleRefresh()`**: If 3 API calls hit `401` simultaneously (e.g., Dashboard + Vault + Reminders), only the **first** call sends `POST /api/auth/refresh`. The other 2 `await` the exact same promise. Without this, parallel refresh calls would collide on rotation and trigger replay revocation (random logouts!).

> **Interview Q:** *Why store refresh tokens hashed in DB when JWT is supposed to be stateless?*
> **A:** Purely stateless refresh tokens cannot be revoked on logout or stolen-token detection. Combining short-lived stateless access JWTs (15m) with hashed stateful refresh sessions (7d) gives fast API auth **plus** immediate revocation and replay detection.

---

## Feature 2: Encrypted Vault Upload, Signed URLs & Streaming Downloads
- **Files:** `backend/core/os/StreamCrypto.js`, `backend/core/security/SignedUrl.js`, `backend/routes/documents.js`
- **Core CS Concepts:** **System Design / Security** (Envelope Encryption AES-256-GCM, HMAC-SHA256 Signed URLs), **OS** (Node Streams, constant memory I/O), **CN** (`ETag` / `304 Not Modified`, `Content-Disposition`), **DSA** (SHA-256 Content-Addressable Hashing for O(1) duplicate detection).

### Line-by-line: `backend/core/os/StreamCrypto.js`
1. **`wrapDek(dekBuffer)` / `unwrapDek(wrappedDek)`**:
   - **Envelope Encryption:** Every file gets its own random 256-bit Data Encryption Key (`dek = crypto.randomBytes(32)`).
   - That DEK is encrypted ("wrapped") using the master Key Encryption Key (`kek` from `ENCRYPTION_KEY` env var).
   - Why? If you ever rotate the master KEK, you only re-wrap tiny DEKs in MongoDB instead of re-encrypting gigabytes of files!
2. **`hashFileStream(filePath)`**: Pipes file chunks through SHA-256 without loading the whole file into RAM. Used in `routes/documents.js` to check `Document.findOne({ user, contentHash })` in O(1) via index to warn about duplicate uploads.
3. **`encryptFileStream(sourcePath, destPath)`**: Uses `stream/promises` `pipeline(readStream, cipher, writeStream)` to encrypt file bytes on disk to `.enc` and stores `{ isEncrypted, algorithm, wrappedDek, iv, authTag }`. (Note: GCM `authTag` also guarantees tamper detection — changing 1 byte on disk fails decryption!)
4. **`createDecryptReadStream(encryptedPath, meta)`**: Unwraps DEK, creates `decipher`, sets `authTag`, and pipes decrypted chunks directly into the HTTP response `res`.

### Line-by-line: `backend/core/security/SignedUrl.js`
1. **`signDownloadPayload(docId, scope, expiresAtMs)`**: Computes `HMAC-SHA256(fileUrlSecret, "${docId}:${scope}:${expiresAtMs}")`.
2. **`createSignedFileUrl(docId, { scope, ttlSeconds })`**: Returns `/api/documents/:id/file?expires=...&scope=...&sig=...`. Replaces the old vulnerable `app.use('/uploads', express.static(...))`.
3. **`verifySignedFileQuery(docId, query)`**:
   - Rejects expired URLs immediately (`Date.now() > expiresAtMs`).
   - Recomputes the HMAC and compares using **`crypto.timingSafeEqual()`** (prevents timing side-channel attacks where attackers guess signatures byte by byte).

### In `GET /api/documents/:id/file` (`routes/documents.js`)
- Checks signature **AND** checks live DB revocation if `scope` starts with `share:` (so revoking a share link **immediately** blocks already-issued URLs!) or `emergency:`.
- Sets `ETag: "<contentHash>"` and returns `304 Not Modified` if `If-None-Match` matches (saves bandwidth).
- Pipes `createDecryptReadStream(...)` directly to `res`.

---

## Feature 3: Bounded-Concurrency OS Job Queue & Document Pipeline
- **Files:** `backend/core/os/JobQueue.js`, `backend/core/patterns/DocumentPipeline.js`, `backend/services/documentWorker.js`, `backend/core/security/SSEHub.js`
- **Core CS Concepts:** **OS** (Producer-Consumer Queue, Concurrency Limit, Backoff + Dead-Letter Queue), **OOP** (Chain of Responsibility, Observer/Pub-Sub), **CN** (Server-Sent Events `text/event-stream`).

### Line-by-line: `backend/core/os/JobQueue.js`
1. **`this.concurrency`**: Caps how many heavy OCR/AI jobs run simultaneously (e.g., `2`). Prevents 20 simultaneous uploads from thrashing CPU/RAM and crashing the server.
2. **`enqueue(payload)`**: Creates a job (`status: 'queued'`), pushes to `this.pending`, returns immediately, and calls `setImmediate(() => this._drain())` so the HTTP upload responds `201 Created` instantly.
3. **`_drain()`**: While `activeCount < concurrency && pending.length > 0`, shifts the next job and invokes `_execute(job)`.
4. **`_execute(job)`**:
   - Runs the registered handler (`attempts += 1`, `status = 'processing'`).
   - On failure: retries with **exponential backoff + random jitter** (`baseRetryMs * 2^(attempts-1) + jitter`) so failing dependencies aren't hammered simultaneously.
   - After `maxRetries` failures: pushes the job to **`deadLetterQueue`** (DLQ) for inspection instead of silently losing work.

### Line-by-line: `backend/core/patterns/DocumentPipeline.js` & `services/documentWorker.js`
- **Chain of Responsibility:** Breaks OCR/AI processing into cohesive `PipelineStep` classes:
  1. `LoadFileBufferStep` — decrypts `.enc` stream or reads temp file / Cloudinary URL. *(Fixes the old bug where Cloudinary deleted `tempFilePath` before OCR ran!)*
  2. `ExtractTextStep` — runs `pdf-parse` or `tesseract.js` on the buffer, then sets `ctx.fileBuffer = null` to free memory for GC.
  3. `PiiRedactionStep` — runs `PiiFirewall` locally before external LLM calls.
  4. `ClassifyStep` — classifies category (Gemini or rule-based).
  5. `ExtractFieldsStep` — **NEVER fabricates fake PII**; missing fields become `null` with `status: 'needs_review'` for Human-in-the-Loop verification.
  6. `SummarizeStep` — honest summary strictly from extracted fields.
  7. `SyncReminderStep` — creates reminder using shared `getReminderTypeForCategory()` (fixes duplicate Loan reminder bug).
- Between every step, `onStage()` publishes `EVENTS.DOCUMENT_STAGE` on `DomainEventBus` → `SSEHub.emit()` pushes live status to `Vault.jsx` over **`EventSource` (`text/event-stream`)** instead of 5-second HTTP polling!

---

## Feature 4: Privacy-First Hybrid RAG (`BM25` + `TF-IDF Cosine` + `RRF` + `PiiFirewall`)
- **Files:** `backend/core/dsa/HybridRetriever.js`, `backend/core/security/PiiFirewall.js`, `backend/services/chat.js`, `backend/models/ChatThread.js`, `backend/models/ChatMessage.js`
- **Core CS Concepts:** **DSA** (Information Retrieval: BM25, Cosine Similarity, Reciprocal Rank Fusion), **Security** (Local PII Redaction Firewall), **DBMS** (Normalized `ChatThread` + `ChatMessage` collections fixing MongoDB's 16MB document limit + cursor pagination).

### Line-by-line: `backend/core/dsa/HybridRetriever.js`
1. **`tokenize(text)`**: Lowercases, removes punctuation, splits tokens, drops stopwords.
2. **`scoreBM25(queryTokens, docsTokens)`**: Okapi BM25 formula penalizes overly long documents (`b = 0.75`) and saturates repeated term frequency (`k1 = 1.5`), weighting rare terms higher via IDF.
3. **`scoreCosineTfIdf(queryTokens, docsTokens)`**: Builds sparse TF-IDF vectors and computes `dot(q, d) / (||q|| * ||d||)` to capture relative term importance regardless of document length.
4. **`hybridRetrieve()` — Reciprocal Rank Fusion (RRF)**:
   - Ranks documents by BM25 and separately by Cosine similarity.
   - Merges both rankings using: `RRF(d) = 1/(60 + rank_bm25) + 1/(60 + rank_cosine)`.
   - Returns top-K relevant docs (replacing the old dead `retrieveRelevantDocuments()` function that dumped the entire vault into Gemini!).

### Line-by-line: `backend/core/security/PiiFirewall.js`
1. **`PII_RULES`**: Regex detectors for `AADHAAR`, `PAN`, `PASSPORT`, `DL`, `EMAIL`, `PHONE`, `ACCOUNT`.
2. **`_mintToken(type, rawValue)`**: Maps every unique sensitive value consistently to `<PAN_1>`, `<AADHAAR_1>`, etc. inside a per-request `Map`.
3. **`redactObject(obj)`**: Deep-scans extracted JSON keys; any key matching sensitive patterns (`pan`, `aadhaar`, `policy number`, `loan number`, etc.) is masked **even if OCR formatting varied**.
4. **`rehydrate(reply)`**: Only AFTER Gemini returns its markdown answer, the server swaps `<PAN_1>` back to the real value for the authenticated owner. The UI (`Chat.jsx`) displays `"Privacy Firewall: X sensitive identifier(s) masked before AI"`.

### Normalized Chat Persistence (`routes/chat.js`)
- Splits the old unbounded `ChatSession.messages[]` into `ChatThread` (1 per user) + `ChatMessage` (1 doc per message) with index `{ thread: 1, createdAt: -1 }`.
- Uses **cursor pagination** (`?before=<ISO timestamp>&limit=30`) — O(log n) index seek instead of slow `skip()`!

---

## Feature 5: Identity Graph (`Levenshtein` + `Union-Find`) & Interval Sweep-Line
- **Files:** `backend/core/dsa/IdentityGraph.js`, `backend/core/dsa/IntervalAnalyzer.js`, `frontend/src/pages/IdentityGraph.jsx`
- **Core CS Concepts:** **DSA** (Dynamic Programming Edit Distance, Disjoint Set Union with Path Compression & Union by Rank, Interval Merge & Sliding-Window Sweep Line).

### Line-by-line: `backend/core/dsa/IdentityGraph.js`
1. **`levenshteinDistance(a, b)`**: Computes minimum insertions/deletions/substitutions using **O(min(m, n)) rolling-row DP**. Handles OCR typos like `"HANISHKA"` vs `"HANlSHKA"` (distance 1).
2. **`nameSimilarity(a, b)`**: Normalizes to `0..1` (`1 - dist / maxLen`) and recognizes initialed names (`"H. Sharma"` vs `"Hanishka Sharma"` → `0.9`).
3. **`DisjointSet` (Union-Find)**:
   - `find(x)` uses **path compression** (`this.parent[x] = this.find(this.parent[x])`).
   - `union(a, b)` uses **union by rank** so trees stay flat — amortized **O(α(n))** per operation!
4. **`analyzeIdentityGraph(documents)`**:
   - Unions documents whose name similarity ≥ 0.78 (or exact matching DOB).
   - Flags `NAME_MISMATCH` and `DOB_MISMATCH` conflicts (with Indian `DD/MM/YYYY` date normalization!).
   - Builds **KYC Readiness Checklists** (*Passport Renewal*, *Home Loan Pack*, *Family Emergency Kit*) with one-click **Share Bundle** export.

### Line-by-line: `backend/core/dsa/IntervalAnalyzer.js`
1. **`findCoverageGaps(intervals)`**: Sorts policy intervals by start date (`O(n log n)`). Merges overlapping intervals; if `curr.startMs > last.endMs + 1 day`, emits an exact uncovered **gap** in days!
2. **`findCashflowCollisions(reminders, 7, 2)`**: Two-pointer **sliding window** over sorted payable reminders to detect when 2+ EMIs/payments cluster within a 7-day window and sums their peak cash requirement.

---

## Feature 6: Reminder State Machine, Min-Heap Scheduler & Distributed Lock
- **Files:** `backend/core/patterns/ReminderStateMachine.js`, `backend/core/dsa/MinHeap.js`, `backend/core/os/DistributedLock.js`, `backend/services/scheduler.js`, `backend/routes/reminders.js`
- **Core CS Concepts:** **OOP** (State Pattern, Factory Pattern), **DSA** (Binary Min-Heap Priority Queue), **OS / Distributed Systems** (Mutual Exclusion Lease Lock, Idempotency Keys).

1. **`ReminderStateMachine`**: Enforces one canonical uppercase enum (`PENDING`, `SNOOZED`, `COMPLETED`, `EXPIRED`, `DISMISSED`) and validates allowed transitions. Normalizes legacy `'Pending'/'Sent'` rows so `AlertsService` never misses alerts!
2. **`MinHeap`**: `push`/`pop` in O(log n). `computeReminderUrgencyScore()` ranks reminders by `(daysRemaining + priorityBonus + amountBonus)` so the scheduler and `GET /api/reminders` process the most urgent high-value deadlines first.
3. **`withDistributedLock(lockName, ttlMs, fn)`**: Atomic MongoDB `findOneAndUpdate` lease (`_id`, `ownerId`, `leaseUntil`). If you run 2 backend replicas, only **1** wins the lock — the other skips the cycle cleanly (prevents duplicate SMS/emails!).
4. **`idempotencyKey`**: `${reminderId}:${dueDate}:${attemptNo}` prevents double-sending on restart.
5. **Bug Fixed:** `advanceRecurringOverdueReminders()` **only** advances reminders where `isRecurring === true`. Overdue non-recurring bills/passports stay visibly overdue/expired instead of silently shifting forward!

---

## Feature 7: Atomic Share Links & Multi-Document Bundles
- **Files:** `backend/models/ShareLink.js`, `backend/routes/shares.js`, `frontend/src/pages/SharePortal.jsx`
- **Core CS Concepts:** **DBMS** (Atomic conditional updates preventing TOCTOU race conditions, TTL index auto-cleanup), **Security** (HMAC signed URLs bound to share token scope).

### The Key Race-Condition Fix in `routes/shares.js`
```js
const updated = await ShareLink.findOneAndUpdate(
  {
    _id: share._id,
    isActive: true,
    expiresAt: { $gt: new Date() },
    $or: [
      { maxDownloads: null },
      { $expr: { $lt: ['$downloadCount', '$maxDownloads'] } }
    ]
  },
  { $inc: { downloadCount: 1 } },
  { new: true }
);
```
Because MongoDB executes the filter check AND `$inc` as a **single atomic document operation**, 10 concurrent requests hitting a `maxDownloads: 1` link result in **exact 1 success and 9 HTTP `410` rejections** (no TOCTOU race!).

---

## Feature 8: Tamper-Evident SHA-256 Hash-Chained Audit Logs
- **Files:** `backend/core/security/HashChain.js`, `backend/services/audit.js`, `backend/models/AuditLog.js`, `frontend/src/pages/AuditLogs.jsx`
- **Core CS Concepts:** **System Design / Cryptography** (Blockchain-style Hash Chain, Append-Only Integrity Verification), **Concurrency** (Promise serialization chain).

1. Each audit entry computes: `entryHash = SHA256(prevHash | sequence | timestamp | user | action | outcome | resourceType | resourceId)`.
2. `services/audit.js` serializes writes using an in-process promise queue (`appendChain = appendChain.then(task, task)`) so concurrent requests never fork the `prevHash` pointer.
3. **`GET /api/auth/audit-logs/verify`** recomputes every hash from genesis (`'0'.repeat(64)`) to head. Editing **one character** of any historical row breaks the chain and pinpoints the exact `brokenAtSequence`.

---

## Feature 9: Dead-Man's Switch (Emergency Family Access Protocol)
- **Files:** `backend/models/EmergencyAccessRequest.js`, `backend/routes/emergency.js`, `backend/services/scheduler.js`, `frontend/src/pages/EmergencyAccess.jsx`
- **Core CS Concepts:** **System Design** (Time-delayed state machine workflow, Least-Privilege RBAC by category), **Security** (Hashed one-time unlock tokens, generic non-enumerating request response, full audit trail).

- Flow: Owner enables switch + sets nominee email + cooldown (e.g., 72h) + allowed categories (`Insurance Policy`, `Medical Records`, etc.).
- Nominee initiates request → `PENDING_COOLDOWN` → Owner gets urgent email → Owner can **Cancel ("I'm Safe")** OR **Approve Now** → If cooldown expires with no response, scheduler flips status to `UNLOCKED` and issues a hashed 7-day read-only unlock token scoped strictly to `allowedCategories`.

---

## Feature 10: Additional Core CS Components You Should Know
- **LRU Cache (`backend/core/dsa/LRUCache.js`)**: O(1) dashboard aggregation caching using JS `Map` insertion order; automatically invalidated by `DomainEventBus` when documents or reminders change.
- **Prefix Trie (`backend/core/dsa/Trie.js`)**: Powers `GET /api/documents/autocomplete?q=` in O(L + K) time without running unescaped regex queries against MongoDB.
- **Sliding-Window Rate Limiter (`backend/core/security/RateLimiter.js`)**: Prevents 2× boundary bursts of fixed-window limiters; stricter per-route limits (`auth`: 40/15m, `share`: 30/15m, `chat`: 20/1m).
- **Circuit Breaker (`backend/core/security/ResilientHttp.js`)**: `CLOSED → OPEN → HALF_OPEN` with `AbortController` timeouts + jittered retries for Gemini & Twilio SMS.
- **DBMS Compound Indexes & `explain()` (`backend/models/*.js`, `GET /api/system/explain-demo`)**: Run `GET /api/system/explain-demo` as admin to show real `IXSCAN` winning plan, `totalKeysExamined`, and `executionTimeMillis`.
- **Transactional Cascade Delete (`backend/config/db.js`, `DELETE /api/documents/:id`)**: Automatically uses MongoDB multi-document ACID transactions on a replica set, gracefully falling back on standalone local `mongod`.
- **Observability (`GET /api/system/health/live`, `/ready`, `/metrics`)**: Live queue depth, LRU cache hit rate, SSE connections, circuit breaker states, and heap usage.

---

## Quick Verification Commands
```bash
# Run all 19 unit tests (DSA, Security/Crypto, Patterns, Alerts)
cd backend && npm test

# Build frontend production bundle
cd frontend && npm run build
```
