import { randomUUID } from "crypto";
import os from "os";
import { monitorEventLoopDelay } from "perf_hooks";
import {
  formatTraceparent,
  getTraceContext,
  newSpanId,
  newTraceId,
  parseTraceparent,
  runWithTraceContext,
  type TraceContext,
} from "./trace.js";
export {
  formatTraceparent,
  getTraceContext,
  newSpanId,
  newTraceId,
  parseTraceparent,
  runWithTraceContext,
  type TraceContext,
};

export interface PulseConfig {
  apiKey: string;
  endpoint?: string;
  enabled?: boolean;
  flushIntervalMs?: number;
  maxBatchSize?: number;
  maxBufferSize?: number;
  maxRetries?: number;
  captureUncaught?: boolean;
  redactKeys?: string[];
  ignorePaths?: (string | RegExp)[];
  sampleRuntime?: boolean;
  runtimeIntervalMs?: number;
  traceSampleRate?: number;
  debug?: boolean;
}

type Level = "debug" | "info" | "warn" | "error";
interface ReqEvent { method: string; path: string; statusCode: number; durationMs: number; requestId?: string; traceId?: string; spanId?: string; timestamp: number }
interface ErrEvent { type: string; message: string; stack?: string; path?: string; method?: string; requestId?: string; traceId?: string; spanId?: string; timestamp: number }
interface LogEvent { level: Level; message: string; meta?: Record<string, unknown>; traceId?: string; spanId?: string; timestamp: number }
export interface SpanEvent {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: "server" | "client" | "db" | "queue" | "internal";
  status: "ok" | "error";
  durationMs: number;
  startTime: number;
  attributes?: Record<string, unknown>;
  timestamp: number;
}
export interface RuntimeMetric {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
  externalBytes?: number;
  cpuLoad1m?: number;
  cpuPercent?: number;
  eventLoopLagP50Ms?: number;
  eventLoopLagP95Ms?: number;
  eventLoopLagP99Ms?: number;
  activeHandles?: number;
  timestamp: number;
}
export interface DbEvent {
  collection: string;
  operation: string;
  queryShape: string;
  durationMs: number;
  error?: string;
  traceId?: string;
  spanId?: string;
  poolActive?: number;
  poolAvailable?: number;
  poolWaiting?: number;
  timestamp: number;
}

const DEFAULT_REDACT = /pass(word)?|secret|token|authorization|api[-_]?key|card|cvv|ssn|cookie|credential/i;

export class PulseClient {
  private cfg: Required<Omit<PulseConfig, "redactKeys" | "ignorePaths">> & Pick<PulseConfig, "redactKeys" | "ignorePaths">;
  private requests: ReqEvent[] = [];
  private errors: ErrEvent[] = [];
  private logs: LogEvent[] = [];
  private dbEvents: DbEvent[] = [];
  private runtimeMetrics: RuntimeMetric[] = [];
  private spans: SpanEvent[] = [];
  private dropped = { requests: 0, errors: 0, logs: 0, dbEvents: 0, runtimeMetrics: 0, spans: 0 };
  private timer?: NodeJS.Timeout;
  private runtimeTimer?: NodeJS.Timeout;
  private elMonitor?: ReturnType<typeof monitorEventLoopDelay>;
  private lastCpuUsage?: NodeJS.CpuUsage;
  private lastCpuTime?: bigint;
  private flushing = false;
  private redactRx: RegExp;

  constructor(config: PulseConfig) {
    if (!config.apiKey) throw new Error("[pulse] apiKey is required");
    this.cfg = {
      endpoint: "http://localhost:4000",
      enabled: true,
      flushIntervalMs: 5000,
      maxBatchSize: 100,
      maxBufferSize: 5000,
      maxRetries: 3,
      captureUncaught: false,
      sampleRuntime: true,
      runtimeIntervalMs: 10000,
      traceSampleRate: 1,
      debug: false,
      ...config,
    };
    this.redactRx = this.cfg.redactKeys?.length
      ? new RegExp(`${DEFAULT_REDACT.source}|${this.cfg.redactKeys.map(escapeRx).join("|")}`, "i")
      : DEFAULT_REDACT;

    if (!this.cfg.enabled) return;

    this.timer = setInterval(() => void this.flush(), this.cfg.flushIntervalMs);
    this.timer.unref(); // never keep the host process alive

    if (this.cfg.sampleRuntime) {
      try {
        this.elMonitor = monitorEventLoopDelay({ resolution: 20 });
        this.elMonitor.enable();
      } catch {
        // ignore if unsupported
      }
      this.lastCpuUsage = process.cpuUsage();
      this.lastCpuTime = process.hrtime.bigint();
      this.runtimeTimer = setInterval(() => this.sampleRuntimeNow(), this.cfg.runtimeIntervalMs);
      this.runtimeTimer.unref();
    }

    if (this.cfg.captureUncaught) {
      process.on("uncaughtException", (err) => {
        this.captureException(err);
        void this.shutdown().finally(() => process.exit(1));
      });
      process.on("unhandledRejection", (reason) => {
        this.captureException(reason instanceof Error ? reason : new Error(String(reason)));
      });
    }
    process.once("beforeExit", () => void this.shutdown());
    for (const sig of ["SIGTERM", "SIGINT"] as const) {
      process.once(sig, () => void this.shutdown().finally(() => process.kill(process.pid, sig)));
    }
  }

  // ---------- public API ----------

  /** Express/Connect compatible request monitoring middleware. */
  middleware() {
    return (req: any, res: any, next: (e?: unknown) => void) => {
      if (!this.cfg.enabled || this.ignored(req.path ?? req.url)) return next();
      const start = process.hrtime.bigint();
      const startTime = Date.now();
      const incoming = parseTraceparent(req.headers?.["traceparent"]);
      const traceId = incoming?.traceId ?? newTraceId();
      const spanId = newSpanId();
      const parentSpanId = incoming?.parentSpanId;

      req.pulseRequestId = req.headers?.["x-request-id"] ?? randomUUID();
      req.pulseTraceId = traceId;
      req.pulseSpanId = spanId;
      res.setHeader?.("traceparent", formatTraceparent(traceId, spanId));

      res.on("finish", () => {
        const durationMs = Math.round((Number(process.hrtime.bigint() - start) / 1e6) * 100) / 100;
        // use the route pattern (/users/:id) to avoid high-cardinality paths
        const path = req.route?.path
          ? `${req.baseUrl ?? ""}${req.route.path}`
          : res.statusCode === 404
            ? "(unmatched)"
            : req.path;
        this.push(this.requests, {
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs,
          requestId: req.pulseRequestId,
          traceId,
          spanId,
          timestamp: startTime,
        });
        this.recordSpan({
          traceId,
          spanId,
          parentSpanId,
          name: `${req.method} ${path}`,
          kind: "server",
          status: res.statusCode >= 500 ? "error" : "ok",
          durationMs,
          startTime,
          attributes: { method: req.method, path, statusCode: res.statusCode },
        });
      });
      runWithTraceContext({ traceId, spanId, parentSpanId }, () => next());
    };
  }

  /** Register AFTER your routes, BEFORE your own error handler. */
  errorHandler() {
    return (err: any, req: any, _res: any, next: (e?: unknown) => void) => {
      this.captureException(err, { path: req.route?.path ? `${req.baseUrl ?? ""}${req.route.path}` : req.path, method: req.method, requestId: req.pulseRequestId });
      next(err);
    };
  }

  captureException(err: unknown, ctx: { path?: string; method?: string; requestId?: string } = {}) {
    if (!this.cfg.enabled) return;
    const e = err instanceof Error ? err : new Error(String(err));
    const tc = getTraceContext();
    this.push(this.errors, {
      type: e.name || "Error",
      message: e.message,
      stack: e.stack,
      ...ctx,
      traceId: tc?.traceId,
      spanId: tc?.spanId,
      timestamp: Date.now(),
    });
  }

  log(level: Level, message: string, meta?: Record<string, unknown>) {
    if (!this.cfg.enabled) return;
    const tc = getTraceContext();
    this.push(this.logs, {
      level,
      message,
      meta: meta ? (this.redact(meta) as Record<string, unknown>) : undefined,
      traceId: tc?.traceId,
      spanId: tc?.spanId,
      timestamp: Date.now(),
    });
  }

  recordSpan(span: Omit<SpanEvent, "timestamp"> & { timestamp?: number }) {
    if (!this.cfg.enabled) return;
    if (this.cfg.traceSampleRate < 1 && Math.random() >= this.cfg.traceSampleRate) return;
    this.push(this.spans, {
      ...span,
      durationMs: Math.round(span.durationMs * 100) / 100,
      timestamp: span.timestamp ?? span.startTime,
    });
  }

  getDroppedCounts() {
    return { ...this.dropped };
  }

  async startSpan<T>(
    name: string,
    kind: SpanEvent["kind"],
    fn: () => Promise<T> | T,
    attributes?: Record<string, unknown>
  ): Promise<T> {
    if (!this.cfg.enabled) return fn();
    const parent = getTraceContext();
    const traceId = parent?.traceId ?? newTraceId();
    const spanId = newSpanId();
    const parentSpanId = parent?.spanId;
    const start = process.hrtime.bigint();
    const startTime = Date.now();
    let status: "ok" | "error" = "ok";
    try {
      return await runWithTraceContext({ traceId, spanId, parentSpanId }, () => fn());
    } catch (err) {
      status = "error";
      throw err;
    } finally {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      this.recordSpan({
        traceId,
        spanId,
        parentSpanId,
        name,
        kind,
        status,
        durationMs,
        startTime,
        attributes,
      });
    }
  }

  /** Wrap globalThis.fetch to propagate traceparent and record outgoing HTTP client spans. */
  instrumentFetch() {
    if (!this.cfg.enabled || typeof globalThis.fetch !== "function") return;
    const origFetch = globalThis.fetch.bind(globalThis);
    const self = this;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith(self.cfg.endpoint)) {
        return origFetch(input, init);
      }
      const method = (init?.method ?? "GET").toUpperCase();
      let pathname = urlStr;
      try {
        pathname = new URL(urlStr).pathname;
      } catch {
        // keep raw if relative
      }
      return self.startSpan(
        `HTTP ${method} ${pathname}`,
        "client",
        async () => {
          const tc = getTraceContext();
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          if (tc && !headers.has("traceparent")) {
            headers.set("traceparent", formatTraceparent(tc.traceId, tc.spanId));
          }
          return origFetch(input, { ...init, headers });
        },
        { method, url: urlStr }
      );
    };
  }

  /** Record a database command/query timing event. */
  recordDbEvent(event: Omit<DbEvent, "timestamp"> & { timestamp?: number; traceId?: string; spanId?: string }) {
    if (!this.cfg.enabled) return;
    const tc = getTraceContext();
    const durationMs = Math.round(event.durationMs * 100) / 100;
    const ts = event.timestamp ?? Date.now();
    const traceId = event.traceId ?? tc?.traceId;
    const spanId = event.spanId ?? (traceId ? newSpanId() : undefined);

    this.push(this.dbEvents, {
      ...event,
      durationMs,
      traceId,
      spanId,
      timestamp: ts,
    });

    if (traceId && spanId) {
      this.recordSpan({
        traceId,
        spanId,
        parentSpanId: tc?.spanId,
        name: `${event.collection}.${event.operation}`,
        kind: "db",
        status: event.error ? "error" : "ok",
        durationMs,
        startTime: Math.max(0, ts - durationMs),
        attributes: { collection: event.collection, operation: event.operation, queryShape: event.queryShape },
      });
    }
  }

  /** Wrap a queue job execution in a "queue" span. */
  async traceQueueJob<T>(
    queueName: string,
    jobName: string,
    fn: () => Promise<T> | T,
    attributes?: Record<string, unknown>
  ): Promise<T> {
    return this.startSpan(`queue:${queueName}:${jobName}`, "queue", fn, {
      queue: queueName,
      job: jobName,
      ...attributes,
    });
  }

  /** Opt-in Mongoose / MongoDB driver command timing instrumentation. */
  instrumentMongoose(mongooseInstance: any) {
    if (!this.cfg.enabled || !mongooseInstance || typeof mongooseInstance.plugin !== "function") return;
    const self = this;
    const ops = [
      "find",
      "findOne",
      "findOneAndUpdate",
      "findOneAndDelete",
      "updateOne",
      "updateMany",
      "deleteOne",
      "deleteMany",
      "countDocuments",
    ];

    try {
      mongooseInstance.plugin(function pulseMongoosePlugin(schema: any) {
        for (const op of ops) {
          schema.pre(op, function (this: any) {
            this._pulseStart = process.hrtime.bigint();
          });
          schema.post(op, function (this: any) {
            if (!this._pulseStart) return;
            const durationMs = Number(process.hrtime.bigint() - this._pulseStart) / 1e6;
            const collection = this.mongooseCollection?.name ?? this.model?.collection?.name ?? "unknown";
            const filter = typeof this.getFilter === "function" ? this.getFilter() : undefined;
            const shape = filter ? normalizeQueryShape(filter) : "";
            self.recordDbEvent({
              collection,
              operation: op,
              queryShape: shape ? `${collection}.${op}(${shape})` : `${collection}.${op}`,
              durationMs,
              ...self.readPoolStats(mongooseInstance),
            });
          });
        }

        schema.pre("aggregate", function (this: any) {
          this._pulseStart = process.hrtime.bigint();
        });
        schema.post("aggregate", function (this: any) {
          if (!this._pulseStart) return;
          const durationMs = Number(process.hrtime.bigint() - this._pulseStart) / 1e6;
          const collection = this._model?.collection?.name ?? "unknown";
          const pipeline = typeof this.pipeline === "function" ? this.pipeline() : undefined;
          const shape = pipeline ? normalizeQueryShape(pipeline) : "";
          self.recordDbEvent({
            collection,
            operation: "aggregate",
            queryShape: shape ? `${collection}.aggregate(${shape})` : `${collection}.aggregate`,
            durationMs,
            ...self.readPoolStats(mongooseInstance),
          });
        });
      });
    } catch (e) {
      this.debug(`instrumentMongoose failed: ${(e as Error).message}`);
    }
  }

  private readPoolStats(mongooseInstance: any): { poolActive?: number; poolAvailable?: number; poolWaiting?: number } {
    try {
      const client = mongooseInstance?.connection?.getClient?.();
      const servers = client?.topology?.s?.servers;
      if (!servers) return {};
      let poolActive = 0;
      let poolAvailable = 0;
      let poolWaiting = 0;
      for (const server of servers.values()) {
        const pool = server?.s?.pool;
        if (!pool) continue;
        poolActive += Number(pool.totalConnectionCount ?? 0) - Number(pool.availableConnectionCount ?? 0);
        poolAvailable += Number(pool.availableConnectionCount ?? 0);
        poolWaiting += Number(pool.waitQueueSize ?? 0);
      }
      return { poolActive, poolAvailable, poolWaiting };
    } catch {
      return {};
    }
  }

  /** Sample Node.js runtime metrics (RSS, heap, CPU, event-loop lag, active handles). */
  sampleRuntimeNow() {
    if (!this.cfg.enabled) return;
    try {
      const mem = process.memoryUsage();
      const nowHr = process.hrtime.bigint();
      let cpuPercent: number | undefined;
      if (this.lastCpuUsage && this.lastCpuTime) {
        const diffUsage = process.cpuUsage(this.lastCpuUsage);
        const elapsedUs = Number(nowHr - this.lastCpuTime) / 1000;
        if (elapsedUs > 0) {
          cpuPercent = Math.min(100, Math.round((((diffUsage.user + diffUsage.system) / elapsedUs) * 100) * 100) / 100);
        }
      }
      this.lastCpuUsage = process.cpuUsage();
      this.lastCpuTime = nowHr;

      let eventLoopLagP50Ms: number | undefined;
      let eventLoopLagP95Ms: number | undefined;
      let eventLoopLagP99Ms: number | undefined;
      if (this.elMonitor) {
        eventLoopLagP50Ms = Math.round((this.elMonitor.percentile(50) / 1e6) * 100) / 100;
        eventLoopLagP95Ms = Math.round((this.elMonitor.percentile(95) / 1e6) * 100) / 100;
        eventLoopLagP99Ms = Math.round((this.elMonitor.percentile(99) / 1e6) * 100) / 100;
        this.elMonitor.reset();
      }

      const activeHandles = typeof (process as any)._getActiveHandles === "function"
        ? (process as any)._getActiveHandles().length
        : undefined;

      this.push(this.runtimeMetrics, {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        externalBytes: mem.external,
        cpuLoad1m: Math.round((os.loadavg()[0] ?? 0) * 100) / 100,
        cpuPercent,
        eventLoopLagP50Ms,
        eventLoopLagP95Ms,
        eventLoopLagP99Ms,
        activeHandles,
        timestamp: Date.now(),
      });
    } catch (e) {
      this.debug(`sampleRuntimeNow failed: ${(e as Error).message}`);
    }
  }

  async flush(): Promise<void> {
    if (this.flushing || !this.cfg.enabled) return;
    if (!this.requests.length && !this.errors.length && !this.logs.length && !this.dbEvents.length && !this.runtimeMetrics.length && !this.spans.length) return;
    this.flushing = true;
    try {
      const n = this.cfg.maxBatchSize;
      const batch = {
        batchId: randomUUID(), // lets the server drop duplicates on retry
        requests: this.requests.splice(0, n),
        errors: this.errors.splice(0, n),
        logs: this.logs.splice(0, n),
        dbEvents: this.dbEvents.splice(0, n),
        runtimeMetrics: this.runtimeMetrics.splice(0, n),
        spans: this.spans.splice(0, n),
      };
      const ok = await this.send(batch);
      if (!ok) {
        // put back at the front; buffer cap in push() trims the oldest if we grow too large
        this.requests.unshift(...batch.requests);
        this.errors.unshift(...batch.errors);
        this.logs.unshift(...batch.logs);
        this.dbEvents.unshift(...batch.dbEvents);
        this.runtimeMetrics.unshift(...batch.runtimeMetrics);
        this.spans.unshift(...batch.spans);
        this.trim();
      }
    } finally {
      this.flushing = false;
    }
  }

  async shutdown(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.runtimeTimer) clearInterval(this.runtimeTimer);
    if (this.elMonitor) this.elMonitor.disable();
    for (let i = 0; i < 20 && (this.requests.length || this.errors.length || this.logs.length || this.dbEvents.length || this.runtimeMetrics.length || this.spans.length); i++) {
      const before = this.requests.length + this.errors.length + this.logs.length + this.dbEvents.length + this.runtimeMetrics.length + this.spans.length;
      await this.flush();
      if (this.requests.length + this.errors.length + this.logs.length + this.dbEvents.length + this.runtimeMetrics.length + this.spans.length >= before) break; // not progressing
    }
  }

  // ---------- internals ----------

  private ignored(path: string) {
    return !!this.cfg.ignorePaths?.some((p) => (typeof p === "string" ? path === p : p.test(path)));
  }

  private push<T>(buf: T[], item: T) {
    buf.push(item);
    this.trim();
    if (buf.length >= this.cfg.maxBatchSize) void this.flush();
  }

  private trim() {
    const pairs: [keyof typeof this.dropped, unknown[]][] = [
      ["requests", this.requests],
      ["errors", this.errors],
      ["logs", this.logs],
      ["dbEvents", this.dbEvents],
      ["runtimeMetrics", this.runtimeMetrics],
      ["spans", this.spans],
    ];
    for (const [key, buf] of pairs) {
      if (buf.length > this.cfg.maxBufferSize) {
        const overflow = buf.length - this.cfg.maxBufferSize;
        buf.splice(0, overflow);
        this.dropped[key] += overflow;
      }
    }
  }

  private async send(batch: object): Promise<boolean> {
    for (let attempt = 0; attempt <= this.cfg.maxRetries; attempt++) {
      try {
        const res = await fetch(`${this.cfg.endpoint}/api/v1/ingest`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-pulse-key": this.cfg.apiKey },
          body: JSON.stringify(batch),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) return true;
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          this.debug(`dropped batch, server said ${res.status}`);
          return true; // permanent failure, retrying won't help
        }
        this.debug(`ingest ${res.status}, retrying`);
      } catch (e) {
        this.debug(`ingest failed: ${(e as Error).message}`);
      }
      await new Promise((r) => setTimeout(r, 2 ** attempt * 500 + Math.random() * 200));
    }
    return false;
  }

  private redact(value: unknown, depth = 0): unknown {
    if (depth > 5 || value == null) return value;
    if (Array.isArray(value)) return value.map((v) => this.redact(v, depth + 1));
    if (typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as object)) {
        out[k] = this.redactRx.test(k) ? "[REDACTED]" : this.redact(v, depth + 1);
      }
      return out;
    }
    return value;
  }

  private debug(msg: string) {
    if (this.cfg.debug) console.warn(`[pulse] ${msg}`);
  }
}

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function stripValues(val: unknown, depth = 0): unknown {
  if (depth > 4 || val == null) return "?";
  if (val instanceof Date || val instanceof RegExp) return "?";
  if (Array.isArray(val)) {
    if (val.length === 0) return [];
    return typeof val[0] === "object" && val[0] !== null ? [stripValues(val[0], depth + 1)] : ["?"];
  }
  if (typeof val === "object") {
    // Mongoose ObjectId or BSON-like objects
    if ("_bsontype" in val || typeof (val as { toHexString?: unknown }).toHexString === "function") return "?";
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(val as object).sort()) {
      out[key] = stripValues((val as Record<string, unknown>)[key], depth + 1);
    }
    return out;
  }
  return "?";
}

/** Normalize a MongoDB filter or aggregation pipeline into a value-free query shape. */
export function normalizeQueryShape(input: unknown): string {
  try {
    const normalized = JSON.stringify(stripValues(input));
    return normalized.length > 500 ? `${normalized.slice(0, 497)}...` : normalized;
  } catch {
    return "{}";
  }
}

export function initPulse(config: PulseConfig) {
  return new PulseClient(config);
}

export type MonitorConfig = PulseConfig;
export { PulseClient as Monitor };