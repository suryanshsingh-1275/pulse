# PULSE — Developer Observability Platform

PULSE is a developer-first, self-hosted observability platform (Datadog / Grafana style) designed as a modular monolith. It enables developers to monitor application performance, track error groups and regressions, inspect application logs, evaluate alerting rules, and observe live traffic in real-time.

```
       +-------------------------------------------------------+
       |               User Node.js Application                |
       |  Express App + "pulse-monitor" SDK (hrtime & batching)|
       +---------------------------+---------------------------+
                                   |
                   POST /api/v1/ingest (x-pulse-key)
                                   v
+---------------------------------------------------------------------+
|                         PULSE BACKEND API                           |
|                                                                     |
|  1. Ingest Auth: Hash key with SHA-256, verify app enabled          |
|  2. Rate Limiting: 600 req/min per key via Redis sliding window     |
|  3. Backpressure Guard: Check queue depth (< 10,000)                |
|  4. Idempotent Enqueue: BullMQ queue.add (jobId = appId + batchId)  |
|  5. HTTP 202 Accepted                                               |
+----------------------------------+----------------------------------+
                                   |
                                   v
+---------------------------------------------------------------------+
|                      BULLMQ TELEMETRY WORKER                        |
|                                                                     |
|  - Batch insertMany: RequestMetric, AppLog, ErrorEvent              |
|  - Error Grouping: Fingerprint hash, upsert group, reopen regression |
|  - Redis Counters: Per-minute live counters (requests, 5xx, latency)|
|  - Realtime Broadcast: Socket.IO emit to room `app:<id>`            |
+------------------+-------------------------------+------------------+
                   |                               |
                   v                               v
+------------------------------------+   +----------------------------+
|            MONGODB 7               |   |          REDIS 7           |
|                                    |   |                            |
| - $percentile (P50, P95, P99)      |   | - Distributed Alert Lock   |
| - $dateTrunc (15m, 1h, 6h, 24h, 7d)|   | - Sliding Rate Limits      |
| - TTL Indexes (30-day auto-purge)  |   | - 60s Live Metric Counters |
+------------------------------------+   +----------------------------+
                   ^                               ^
                   |                               |
+------------------+-------------------------------+------------------+
|                   REACT + VITE + TAILWIND DASHBOARD                 |
|                                                                     |
| - TanStack Query cached views (Overview, API, Errors, Logs, Alerts) |
| - Throttled live invalidation on Socket.IO "telemetry" & "alert"    |
+---------------------------------------------------------------------+
```

---

## Architecture Flow

```mermaid
sequenceDiagram
    autonumber
    participant App as Host App (SDK)
    participant API as Ingest Route
    participant Redis as Redis 7
    participant Queue as BullMQ Worker
    participant Mongo as MongoDB 7
    participant Sockets as Socket.IO
    participant UI as React Dashboard

    App->>API: POST /api/v1/ingest (x-pulse-key, batchId, events)
    API->>Mongo: Find app by SHA-256 key hash
    API->>Redis: INCR sliding window rate limit (600/min)
    API->>Queue: Add job (idempotent jobId = appId-batchId)
    API-->>App: 202 Accepted

    Queue->>Mongo: Batch insertMany (RequestMetric, ErrorEvent, AppLog)
    Queue->>Mongo: Upsert ErrorGroup & Reopen resolved regressions
    Queue->>Redis: Increment per-minute live bucket
    Queue->>Sockets: Emit "telemetry" to room app:appId
    Sockets-->>UI: Realtime push -> Invalidate TanStack query cache
```

---

## Monorepo Layout

```
pulse/
├── backend/          # Express 4 + TypeScript modular monolith
│   ├── src/
│   │   ├── config/   # Zod-validated env, Mongo, Redis
│   │   ├── modules/  # auth, apps, telemetry, metrics, errors, logs, alerts, audit
│   │   ├── middleware/ # JWT auth, tenant isolation (loadOwnedApp), rate limiting
│   │   ├── queues/   # BullMQ ingestion queue and background worker
│   │   ├── sockets/  # Socket.IO server with JWT room authorization
│   │   ├── app.ts    # Express application setup
│   │   └── server.ts # HTTP listener, DB init, alert scheduler
│   └── tests/        # Vitest & Supertest unit + integration suites
├── frontend/         # React 19 + Vite + Tailwind CSS v4 dashboard
│   ├── src/
│   │   ├── components/ # Reusable UI components & Recharts visualizations
│   │   ├── lib/      # API client, AuthContext, AppContext, Socket.IO live updates
│   │   └── pages/    # Overview, Applications, API Monitoring, Errors, Logs, Alerts
├── sdk/              # "pulse-monitor" npm package (TypeScript CommonJS + ESM declarations)
│   └── src/index.ts  # Middleware, timing via hrtime, redaction, batching, flush hooks
├── demo-app/         # Express app + traffic generator exercising the SDK
│   └── src/
│       ├── server.ts # Endpoints simulating fast, slow, 404, 500, and DB queries
│       └── traffic.ts # Weighted concurrent load generator
├── docker-compose.yml # MongoDB 7 and Redis 7 (capped at 512MB and 128MB RAM)
└── README.md
```

---

## Quick Start

### 1. Start Infrastructure
Run MongoDB 7 and Redis 7 using Docker Compose (configured with memory caps for 8 GB RAM machines):
```bash
docker compose up -d
```

### 2. Configure Environment
Copy `.env.example` in `backend/`:
```bash
cp backend/.env.example backend/.env
```

### 3. Install & Start Backend
```bash
cd backend
npm install
npm run dev
# Backend starts on http://localhost:4000
```

### 4. Install & Start Frontend
```bash
cd frontend
npm install
npm run dev
# Dashboard opens on http://localhost:5173
```

### 5. Build SDK & Run Demo App
```bash
cd sdk
npm install
npm run build

cd ../demo-app
npm install
# In demo-app/.env set PULSE_API_KEY from your dashboard application
npm run dev
# Start sending simulated traffic:
npm run traffic
```

---

## Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `4000` | Backend API port |
| `NODE_ENV` | `development` | Environment mode (`development`, `staging`, `production`, `test`) |
| `MONGO_URI` | `mongodb://localhost:27017/pulse` | MongoDB connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection URL |
| `JWT_SECRET` | *(required, min 32 chars)* | Secret used for signing user JWT session tokens |
| `JWT_EXPIRES_IN` | `7d` | Token expiration duration |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS origin for frontend client |
| `TELEMETRY_TTL_DAYS` | `30` | MongoDB TTL index retention for metrics, logs, and events |

---

## API Reference

### Authentication
- `POST /api/v1/auth/register` — Register a new account (`name`, `email`, `password`)
- `POST /api/v1/auth/login` — Sign in and receive JWT token
- `GET /api/v1/auth/me` — Retrieve current authenticated user profile

### Applications (Tenant-Isolated)
- `GET /api/v1/apps` — List all applications owned by user
- `POST /api/v1/apps` — Create application, returns one-time plaintext API key
- `GET /api/v1/apps/:appId` — Fetch application details (returns 404 for foreign apps)
- `PATCH /api/v1/apps/:appId` — Update application settings or pause monitoring
- `DELETE /api/v1/apps/:appId` — Delete application and cascade delete all telemetry
- `POST /api/v1/apps/:appId/rotate-key` — Rotate API key, invalidate previous key

### Ingestion (API-Key Authenticated)
- `POST /api/v1/ingest` — SDK telemetry ingest (headers: `x-pulse-key`). Returns HTTP 202

### Metrics & Analytics
- `GET /api/v1/apps/:appId/metrics/overview?range=1h` — P50, P95, P99, RPM, error rate, health status
- `GET /api/v1/apps/:appId/metrics/timeseries?range=1h` — Binned time-series metrics via `$dateTrunc`
- `GET /api/v1/apps/:appId/metrics/endpoints?range=1h` — Per-endpoint metrics table with status distributions
- `GET /api/v1/apps/:appId/metrics/live` — Redis per-minute live counter stream

### Error Tracking
- `GET /api/v1/apps/:appId/errors` — List grouped errors with search and status filtering
- `GET /api/v1/apps/:appId/errors/:fingerprint` — Error group details, stack trace, and 24h frequency
- `PATCH /api/v1/apps/:appId/errors/:fingerprint` — Update status (`open`, `resolved`, `ignored`)

### Log Explorer
- `GET /api/v1/apps/:appId/logs?level=error&limit=100` — Filtered log search with cursor pagination

### Alerts
- `GET /api/v1/apps/:appId/alerts/rules` — List configured alert rules
- `POST /api/v1/apps/:appId/alerts/rules` — Create alert rule (`errorRate`, `avgLatency`, `p95Latency`)
- `PATCH /api/v1/apps/:appId/alerts/rules/:ruleId` — Update rule threshold or toggle enable
- `DELETE /api/v1/apps/:appId/alerts/rules/:ruleId` — Delete alert rule
- `GET /api/v1/apps/:appId/alerts/history` — Alert transition event history (`firing`, `resolved`)

---

## Security Model

1. **Password Hashing**: Stored using bcrypt with 12 salt rounds. Passwords and password hashes are never returned by JSON serialization (`toJSON` transform).
2. **API Key Storage**: Only a SHA-256 hash and a 10-character prefix (e.g. `pk_live_ab12...`) are stored in the database. The plaintext key is returned exactly once at creation or rotation.
3. **Multi-Tenancy Isolation**: Every route under `/apps/:appId` validates ownership using `loadOwnedApp`. Foreign applications return **404 Not Found**, never 403, preventing resource existence enumeration.
4. **SDK Data Redaction**: The SDK recursively redacts sensitive object keys matching `/pass(word)?|secret|token|authorization|api[-_]?key|card|cvv|ssn|cookie|credential/i` prior to network egress.
5. **Query Sanitization**: Regex search queries are escaped (`replace(/[.*+?^${}()|[\]\\]/g, "\\$&")`) preventing ReDoS attacks.
6. **Rate Limiting & Backpressure**: Sliding window per-key rate limits in Redis return HTTP 429 with `Retry-After: 30`. BullMQ queue depth monitoring rejects requests with HTTP 503 when the worker queue exceeds 10,000 jobs.

---

## Verification & Testing

Run all unit and integration test suites:
```bash
cd backend
npm run test
```

Typecheck monorepo components:
```bash
npm --prefix backend run typecheck
npm --prefix frontend run typecheck
npm --prefix sdk run build
npm --prefix demo-app run build
```
