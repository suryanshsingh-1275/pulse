import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { redis } from "../src/config/redis";
import { AppLog } from "../src/modules/telemetry/appLog.model";
import { ErrorEvent } from "../src/modules/telemetry/errorEvent.model";
import { ErrorGroup } from "../src/modules/telemetry/errorGroup.model";
import { RequestMetric } from "../src/modules/telemetry/requestMetric.model";
import { processTelemetry } from "../src/modules/telemetry/telemetry.service";
import * as sockets from "../src/sockets";

describe("Telemetry Worker Batch Processing & Regression Reopening", () => {
  it("processes requests, logs, error events and reopens resolved error regressions", async () => {
    const appId = new Types.ObjectId().toString();
    const stack = "Error: database connection timeout\n    at query (/app/db.js:42:10)";

    // Spies on Mongoose models
    const insertRequestsSpy = vi.spyOn(RequestMetric, "insertMany").mockResolvedValue([] as any);
    const insertLogsSpy = vi.spyOn(AppLog, "insertMany").mockResolvedValue([] as any);
    const insertErrorsSpy = vi.spyOn(ErrorEvent, "insertMany").mockResolvedValue([] as any);
    const bulkWriteSpy = vi.spyOn(ErrorGroup, "bulkWrite").mockResolvedValue({} as any);
    const updateManySpy = vi.spyOn(ErrorGroup, "updateMany").mockResolvedValue({} as any);

    // Mock Redis multi chain
    const mockMulti = {
      hincrby: vi.fn().mockReturnThis(),
      expire: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([[null, 1], [null, 0], [null, 50], [null, 1]]),
    };
    vi.spyOn(redis, "multi").mockReturnValue(mockMulti as any);

    // Mock Socket.IO emission
    const mockEmit = vi.fn();
    const mockTo = vi.fn().mockReturnValue({ emit: mockEmit });
    vi.spyOn(sockets, "getIO").mockReturnValue({ to: mockTo } as any);

    const job = {
      appId,
      environment: "production",
      requests: [
        { method: "GET", path: "/api/users", statusCode: 200, durationMs: 45 },
        { method: "POST", path: "/api/checkout", statusCode: 500, durationMs: 120 },
      ],
      errors: [
        { type: "DbError", message: "database connection timeout", stack, path: "/api/checkout", method: "POST" }
      ],
      logs: [
        { level: "info" as const, message: "Order initiated" }
      ],
    };

    await processTelemetry(job);

    // 1. Verify batch inserts
    expect(insertRequestsSpy).toHaveBeenCalledTimes(1);
    expect(insertLogsSpy).toHaveBeenCalledTimes(1);
    expect(insertErrorsSpy).toHaveBeenCalledTimes(1);

    // 2. Verify error grouping bulk write
    expect(bulkWriteSpy).toHaveBeenCalledTimes(1);

    // 3. Verify regression reopening: any resolved error group with this fingerprint is set back to open
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: expect.any(Types.ObjectId),
        status: "resolved",
      }),
      { $set: { status: "open" } }
    );

    // 4. Verify Redis per-minute counters
    expect(mockMulti.hincrby).toHaveBeenCalledWith(expect.any(String), "requests", 2);
    expect(mockMulti.hincrby).toHaveBeenCalledWith(expect.any(String), "errors", 1); // 1 500 error
    expect(mockMulti.hincrby).toHaveBeenCalledWith(expect.any(String), "latencySum", 165);
    expect(mockMulti.expire).toHaveBeenCalledWith(expect.any(String), 3600);

    // 5. Verify Socket.IO emission to app room
    expect(mockTo).toHaveBeenCalledWith(`app:${appId}`);
    expect(mockEmit).toHaveBeenCalledWith(
      "telemetry",
      expect.objectContaining({
        requests: 2,
        failed: 1,
        errorEvents: 1,
        avgLatency: 82.5,
      })
    );
  });
});
