# @suryansh27/pulse-monitor Changelog

## 1.1.0
- **Distributed Tracing**: W3C `traceparent` parsing/injection, `AsyncLocalStorage` context propagation, server/client/db/queue spans, `instrumentFetch()`, and `traceQueueJob()`.
- **Database Monitoring**: Opt-in `instrumentMongoose(mongoose)` and `recordDbEvent()`, plus `normalizeQueryShape()` to strip literal values before egress.
- **Infrastructure Telemetry**: Automatic sampling of RSS, heap, CPU %, event-loop lag percentiles (P50/P95/P99), and active handles.
- **Sampling & Buffer Safety**: Configurable `traceSampleRate` (0..1) and `getDroppedCounts()` for bounded buffers.
