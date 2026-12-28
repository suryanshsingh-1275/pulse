import { z } from "zod";

const ts = z.union([z.number(), z.string()]).optional();

export const telemetrySchema = z.object({
  batchId: z.string().max(100).optional(),
  requests: z
    .array(
      z.object({
        method: z.string().max(10),
        path: z.string().max(500),
        statusCode: z.number().int().min(100).max(599),
        durationMs: z.number().min(0),
        requestId: z.string().max(100).optional(),
        traceId: z.string().max(64).optional(),
        spanId: z.string().max(32).optional(),
        timestamp: ts,
      })
    )
    .max(500)
    .default([]),
  errors: z
    .array(
      z.object({
        type: z.string().max(200),
        message: z.string().max(2000),
        stack: z.string().max(10_000).optional(),
        path: z.string().max(500).optional(),
        method: z.string().max(10).optional(),
        requestId: z.string().max(100).optional(),
        traceId: z.string().max(64).optional(),
        spanId: z.string().max(32).optional(),
        timestamp: ts,
      })
    )
    .max(100)
    .default([]),
  logs: z
    .array(
      z.object({
        level: z.enum(["debug", "info", "warn", "error"]),
        message: z.string().max(2000),
        meta: z.record(z.string(), z.unknown()).optional(),
        traceId: z.string().max(64).optional(),
        spanId: z.string().max(32).optional(),
        timestamp: ts,
      })
    )
    .max(500)
    .default([]),
  dbEvents: z
    .array(
      z.object({
        collection: z.string().max(200),
        operation: z.string().max(50),
        queryShape: z.string().max(1000),
        durationMs: z.number().min(0),
        error: z.string().max(500).optional(),
        traceId: z.string().max(64).optional(),
        spanId: z.string().max(32).optional(),
        poolActive: z.number().int().min(0).optional(),
        poolAvailable: z.number().int().min(0).optional(),
        poolWaiting: z.number().int().min(0).optional(),
        timestamp: ts,
      })
    )
    .max(500)
    .default([]),
  runtimeMetrics: z
    .array(
      z.object({
        rssBytes: z.number().min(0),
        heapUsedBytes: z.number().min(0),
        heapTotalBytes: z.number().min(0),
        externalBytes: z.number().min(0).optional(),
        cpuLoad1m: z.number().min(0).optional(),
        cpuPercent: z.number().min(0).max(100).optional(),
        eventLoopLagP50Ms: z.number().min(0).optional(),
        eventLoopLagP95Ms: z.number().min(0).optional(),
        eventLoopLagP99Ms: z.number().min(0).optional(),
        activeHandles: z.number().int().min(0).optional(),
        timestamp: ts,
      })
    )
    .max(100)
    .default([]),
  spans: z
    .array(
      z.object({
        traceId: z.string().min(1).max(64),
        spanId: z.string().min(1).max(32),
        parentSpanId: z.string().max(32).optional(),
        name: z.string().min(1).max(300),
        kind: z.enum(["server", "client", "db", "queue", "internal"]).default("internal"),
        status: z.enum(["ok", "error"]).default("ok"),
        durationMs: z.number().min(0),
        startTime: ts,
        attributes: z.record(z.string(), z.unknown()).optional(),
        timestamp: ts,
      })
    )
    .max(500)
    .default([]),
});

export type TelemetryPayload = z.infer<typeof telemetrySchema>;
export type TelemetryJob = TelemetryPayload & { appId: string; environment: string };