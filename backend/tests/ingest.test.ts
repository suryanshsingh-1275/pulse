import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { redis } from "../src/config/redis";
import { ingestAuth } from "../src/middleware/ingestAuth";
import { Application } from "../src/modules/applications/application.model";
import { telemetrySchema } from "../src/modules/telemetry/telemetry.schema";
import { ApiError } from "../src/utils/ApiError";
import { generateApiKey } from "../src/utils/apiKey";

describe("Telemetry Ingestion Zod Schema Validation", () => {
  it("validates valid telemetry payload with requests, errors, and logs", () => {
    const valid = {
      batchId: "batch-12345",
      requests: [
        { method: "GET", path: "/api/users/:id", statusCode: 200, durationMs: 45.2, timestamp: Date.now() },
        { method: "POST", path: "/api/login", statusCode: 401, durationMs: 120.0 },
      ],
      errors: [
        { type: "TypeError", message: "Cannot read properties of undefined", path: "/api/boom", method: "GET" }
      ],
      logs: [
        { level: "info", message: "Server initialized", meta: { env: "prod" } },
        { level: "warn", message: "Slow db query", meta: { took: 450 } }
      ]
    };

    const parsed = telemetrySchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid status codes (< 100 or > 599)", () => {
    const invalid = {
      requests: [{ method: "GET", path: "/test", statusCode: 600, durationMs: 10 }]
    };
    const parsed = telemetrySchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });

  it("rejects negative durationMs", () => {
    const invalid = {
      requests: [{ method: "GET", path: "/test", statusCode: 200, durationMs: -5 }]
    };
    const parsed = telemetrySchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });

  it("rejects invalid log level", () => {
    const invalid = {
      logs: [{ level: "fatal", message: "something happened" }]
    };
    const parsed = telemetrySchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});

describe("Ingest Authentication Middleware (ingestAuth)", () => {
  it("rejects request missing x-pulse-key header with 401", async () => {
    const req: any = { header: () => undefined };
    const res: any = { locals: {} };

    const err: any = await new Promise((resolve) => {
      ingestAuth(req, res, (e) => resolve(e));
    });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.message).toBe("Missing x-pulse-key header");
  });

  it("rejects request with invalid/unrecognized API key with 401", async () => {
    vi.spyOn(Application, "findOne").mockResolvedValueOnce(null as any);

    const req: any = { header: (h: string) => (h === "x-pulse-key" ? "pk_live_unknownkey123" : undefined) };
    const res: any = { locals: {} };

    const err: any = await new Promise((resolve) => {
      ingestAuth(req, res, (e) => resolve(e));
    });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.message).toBe("Invalid API key");
  });

  it("rejects request if monitoring is disabled for the application with 403", async () => {
    const mockApp = { id: new Types.ObjectId().toString(), enabled: false };
    vi.spyOn(Application, "findOne").mockResolvedValueOnce(mockApp as any);

    const req: any = { header: (h: string) => (h === "x-pulse-key" ? "pk_test_disabled" : undefined) };
    const res: any = { locals: {} };

    const err: any = await new Promise((resolve) => {
      ingestAuth(req, res, (e) => resolve(e));
    });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(err.message).toBe("Monitoring is disabled for this application");
  });

  it("enforces rate limit of 600 requests per minute with 429", async () => {
    const mockApp = { id: new Types.ObjectId().toString(), enabled: true };
    vi.spyOn(Application, "findOne").mockResolvedValueOnce(mockApp as any);
    // Mock redis.incr to return 601 (over limit)
    vi.spyOn(redis, "incr").mockResolvedValueOnce(601 as any);

    const headersSet: Record<string, string> = {};
    const req: any = { header: (h: string) => (h === "x-pulse-key" ? "pk_test_ratelimit" : undefined) };
    const res: any = {
      locals: {},
      setHeader: (k: string, v: string) => { headersSet[k] = v; },
    };

    const err: any = await new Promise((resolve) => {
      ingestAuth(req, res, (e) => resolve(e));
    });

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    expect(err.message).toBe("Rate limit exceeded");
    expect(headersSet["Retry-After"]).toBe("30");
  });
});

describe("Ingest Route Supertest Integration", () => {
  it("returns 401 when POST /api/v1/ingest is called without x-pulse-key", async () => {
    const res = await request(app)
      .post("/api/v1/ingest")
      .send({ requests: [] });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Missing x-pulse-key header");
  });
});
