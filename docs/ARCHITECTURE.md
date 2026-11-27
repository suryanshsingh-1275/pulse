# PULSE System Architecture & Design Decisions

This document details the architectural decisions, data models, concurrency mechanisms, and security boundaries implemented in PULSE.

---

## 1. Architectural Philosophy: The Modular Monolith

PULSE is architected as a **Modular Monolith** rather than distributed microservices:

```
src/
├── config/             # Shared runtime configuration & connections
├── middleware/         # Security, tenancy, validation, and error boundaries
├── modules/            # Feature modules (Domain-driven boundaries)
│   ├── auth/           # User lifecycle, authentication, JWT tokens
│   ├── applications/   # App registry, API key provisioning, cascade deletion
│   ├── telemetry/      # Ingest models (RequestMetric, ErrorEvent, AppLog, ErrorGroup)
│   ├── metrics/        # APM percentiles, timeseries aggregation, endpoint stats
│   ├── errors/         # Error group tracking, regression reopening, stack traces
│   ├── logs/           # Application log querying with cursor pagination
│   ├── alerts/         # Alert rules, Redis-locked evaluation, event history
│   └── audit/          # Security event auditing
├── queues/             # BullMQ asynchronous ingestion workers
└── sockets/            # Socket.IO room subscriptions & real-time events
```

### Advantages
- **Single Process Deployment**: Runs efficiently within a 512MB-1GB RAM container footprint, satisfying low-resource constraints.
- **Strict Boundary Encapsulation**: Controllers coordinate HTTP requests, services execute business logic, models define schemas, and routes handle path dispatching.
- **Zero Internal Network Overhead**: Inter-module communication executes via in-process TypeScript function calls rather than RPC or HTTP.

---

## 2. Storage & Concurrency Architecture

### MongoDB 7 (Telemetry Store)
- **Memory Optimization**: Configured with `--wiredTigerCacheSizeGB 0.5` inside Docker to run cleanly on machines with 8 GB of RAM.
- **Native Percentile Engine**: Uses MongoDB 7's `$percentile` aggregation accumulator with `approximate` t-digest method to calculate P50, P95, and P99 latency percentiles over arbitrary time windows in a single database pass:
  ```json
  { "$percentile": { "input": "$durationMs", "p": [0.5, 0.95, 0.99], "method": "approximate" } }
  ```
- **Time-Bucketed Aggregation**: Leverages `$dateTrunc` to partition timeseries data dynamically:
  - `15m` -> 1-minute bins
  - `1h` -> 5-minute bins
  - `6h` -> 30-minute bins
  - `24h` -> 1-hour bins
  - `7d` -> 6-hour bins
- **Automatic Data Lifecycle (TTL)**: Configurable via `TELEMETRY_TTL_DAYS` (default 30 days). MongoDB automatically deletes expired documents without requiring manual cron purge jobs:
  ```ts
  schema.index({ timestamp: 1 }, { expireAfterSeconds: env.TELEMETRY_TTL_DAYS * 86400 });
  ```

### Redis 7 (Speed, Counters & Distributed Locks)
- **Memory Footprint**: Configured with `--maxmemory 128mb --maxmemory-policy allkeys-lru`.
- **Atomic Sliding Rate Limiting**: Uses per-minute epoch keys (`rl:ingest:<appId>:<epochMinute>`) with `INCR` and `EXPIRE 90`, capping ingestion at 600 calls/minute per key.
- **Distributed Evaluation Lock**: The alert evaluator executes every 30 seconds across processes. Concurrency conflicts are prevented via an atomic Redis lock:
  ```ts
  await redis.set("lock:alerts", "1", "EX", 25, "NX")
  ```
- **Realtime Live Counters**: Maintains sub-second latency counts per minute (`live:<appId>:<epochMinute>`) holding total requests, 5xx failures, and latency sum.

---

## 3. High-Throughput Ingestion Pipeline

```mermaid
flowchart LR
    A[Host App SDK] -->|POST /ingest| B(Ingest API Route)
    B -->|Check rate limit| C{Redis Limit}
    C -->|Exceeded| D[429 Rate Limit]
    C -->|Pass| E[BullMQ Queue]
    B -.->|202 Accepted| A
    E --> F[Telemetry Worker]
    F -->|batch insertMany| G[(MongoDB)]
    F -->|hincrby counters| H[(Redis)]
    F -->|emit event| I[Socket.IO Room]
```

1. **SDK Buffer & Batching**: The SDK accumulates request metrics, errors, and logs in memory up to `maxBatchSize` (100) or `flushIntervalMs` (5000ms).
2. **Buffer Guard**: A bounded buffer (`maxBufferSize: 5000`) prevents memory leaks in host applications by dropping oldest records first if network outages occur.
3. **Idempotency**: Every SDK batch contains a UUID `batchId`. The backend uses `${appId}-${batchId}` as the BullMQ `jobId`. Duplicate HTTP submissions during network retries are automatically de-duplicated by BullMQ.
4. **Queue Backpressure**: Ingest monitors BullMQ queue depth. If pending jobs exceed 10,000, the server rejects requests with HTTP 503 and a `Retry-After: 30` header.

---

## 4. Error Grouping & Regression Detection

### Fingerprint Generation
Error events are grouped using a deterministic SHA-256 fingerprint:
```ts
fingerprint = sha256(errorType + ":" + normalizedTopStackFrame)
```
- Line numbers and column numbers (`:123:45`) are stripped from stack frames via regex so code shifts do not fragment error groups.

### Regression Lifecycle
```mermaid
stateDiagram-v2
    [*] --> open: Error occurs
    open --> resolved: Developer marks resolved
    open --> ignored: Developer marks ignored
    resolved --> open: Same fingerprint occurs again (Regression)
    ignored --> ignored: Same fingerprint ignored
```
When an error with a previously `resolved` fingerprint occurs, the telemetry worker automatically reopens the group (`updateMany({ status: "resolved" }, { $set: { status: "open" } })`), alerting developers to regressions.

---

## 5. Security & Isolation Model

| Threat | Mitigation | Implementation |
| :--- | :--- | :--- |
| **Credential Theft** | Bcrypt (12 rounds) & SHA-256 API Key Hashing | Raw API key is shown once; database stores only SHA-256 hash and 8-char prefix. |
| **Tenant Leakage** | `loadOwnedApp` Middleware Enforcement | Queries filter by `{ _id: appId, userId: req.userId }`. Returns **404** (not 403) for foreign apps. |
| **PII / Secret Leakage** | Recursive SDK Redaction | Case-insensitive regex scans keys matching passwords, tokens, API keys, cards, CVVs, cookies before network egress. |
| **ReDoS Injection** | Regex Escaping | User search input is escaped before compiling into MongoDB search queries. |
| **Denial of Service** | Redis Rate Limiting & Helmet | 600 req/min limit per API key; standard security headers via `helmet()`. |

---

## 6. Realtime React Dashboard Architecture

1. **TanStack Query State**: Client screens fetch data through query hooks (`queryKey: ["app", appId, "metrics", range]`).
2. **Socket.IO Room Subscriptions**: On application select, client emits `subscribe(appId)`. The server verifies ownership and joins the socket to room `app:<appId>`.
3. **Throttled Query Invalidation**: Telemetry and alert events invalidate the current application's TanStack Query caches with a 1500ms debounce, ensuring instant UI responsiveness without request storms.
