import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import * as tracesService from "../src/modules/traces/traces.service";
import { ApiError } from "../src/utils/ApiError";

vi.mock("../src/middleware/auth", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.userId = "507f1f77bcf86cd799439011";
    next();
  },
}));

vi.mock("../src/middleware/ownedApp", () => ({
  loadOwnedApp: (req: any, res: any, next: any) => {
    if (req.params.appId === "foreign-app") {
      return res.status(404).json({ error: { message: "Application not found" } });
    }
    next();
  },
}));

describe("Trace APIs, orphan spans and tenancy", () => {
  it("returns 404 for foreign appId", async () => {
    const res = await request(app).get("/api/v1/apps/foreign-app/traces");
    expect(res.status).toBe(404);
  });

  it("returns 404 when traceId is not found", async () => {
    const spy = vi.spyOn(tracesService, "getTraceDetail").mockRejectedValue(new ApiError(404, "Trace not found"));
    const res = await request(app).get("/api/v1/apps/507f1f77bcf86cd799439012/traces/missing-trace");
    expect(res.status).toBe(404);
    spy.mockRestore();
  });

  it("handles orphan spans (missing parentSpanId) in trace detail", async () => {
    const spy = vi.spyOn(tracesService, "getTraceDetail").mockResolvedValue({
      traceId: "trace-1",
      spans: [{ spanId: "s1", parentSpanId: "nonexistent", name: "GET /x", kind: "server", status: "ok", durationMs: 12 }] as any,
      errors: [],
      logs: [],
    });
    const res = await request(app).get("/api/v1/apps/507f1f77bcf86cd799439012/traces/trace-1");
    expect(res.status).toBe(200);
    expect(res.body.data.spans).toHaveLength(1);
    spy.mockRestore();
  });
});
