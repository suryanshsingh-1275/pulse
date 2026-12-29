import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { telemetrySchema } from "../src/modules/telemetry/telemetry.schema";

vi.mock("../src/middleware/auth", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.userId = "507f1f77bcf86cd799439011";
    next();
  },
}));

vi.mock("../src/middleware/ownedApp", () => ({
  loadOwnedApp: (_req: any, _res: any, next: any) => next(),
}));

describe("Infra runtime ingest and alert rules", () => {
  it("accepts runtimeMetrics in telemetry ingest schema", () => {
    const parsed = telemetrySchema.safeParse({
      runtimeMetrics: [
        {
          rssBytes: 104857600,
          heapUsedBytes: 52428800,
          heapTotalBytes: 67108864,
          cpuPercent: 12.5,
          eventLoopLagP95Ms: 4.2,
          activeHandles: 8,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid alert rule metric names", async () => {
    const res = await request(app)
      .post("/api/v1/apps/507f1f77bcf86cd799439012/alerts/rules")
      .send({ name: "Bad", metric: "nonExistent", threshold: 10 });
    expect(res.status).toBe(400);
  });
});
