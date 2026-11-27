import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { redis } from "../src/config/redis";
import { AlertEvent, AlertRule } from "../src/modules/alerts/alert.model";
import { evaluateAlerts } from "../src/modules/alerts/alert.service";
import * as metricsService from "../src/modules/metrics/metrics.service";
import * as sockets from "../src/sockets";

describe("Alert Evaluator Logic", () => {
  it("skips evaluation if Redis lock cannot be acquired", async () => {
    // Lock failed (another instance holds it)
    vi.spyOn(redis, "set").mockResolvedValueOnce(null as any);
    const findSpy = vi.spyOn(AlertRule, "find");

    await evaluateAlerts();

    expect(findSpy).not.toHaveBeenCalled();
  });

  it("does not fire alert if sample size is below MIN_SAMPLES (5)", async () => {
    vi.spyOn(redis, "set").mockResolvedValueOnce("OK" as any);
    const appId = new Types.ObjectId();
    const mockRule = {
      _id: new Types.ObjectId(),
      appId,
      name: "High error rate",
      metric: "errorRate",
      threshold: 5,
      windowMinutes: 5,
      severity: "critical",
      state: "ok",
      save: vi.fn(),
    };
    vi.spyOn(AlertRule, "find").mockResolvedValueOnce([mockRule] as any);

    // Only 4 samples (under MIN_SAMPLES)
    vi.spyOn(metricsService, "windowStats").mockResolvedValueOnce({
      total: 4,
      errorRate: 50,
      avg: 100,
      p95: 200,
    });

    const createEventSpy = vi.spyOn(AlertEvent, "create");

    await evaluateAlerts();

    expect(mockRule.save).not.toHaveBeenCalled();
    expect(createEventSpy).not.toHaveBeenCalled();
  });

  it("transitions state from ok -> firing and emits Socket.IO event when threshold is breached", async () => {
    vi.spyOn(redis, "set").mockResolvedValueOnce("OK" as any);
    const appId = new Types.ObjectId();
    const mockRule = {
      _id: new Types.ObjectId(),
      appId,
      name: "High latency",
      metric: "p95Latency",
      threshold: 500,
      windowMinutes: 5,
      severity: "warning",
      state: "ok",
      save: vi.fn().mockResolvedValue(true),
    };
    vi.spyOn(AlertRule, "find").mockResolvedValueOnce([mockRule] as any);

    // 20 samples, p95 is 750ms (> 500ms threshold)
    vi.spyOn(metricsService, "windowStats").mockResolvedValueOnce({
      total: 20,
      errorRate: 0,
      avg: 300,
      p95: 750,
    });

    const mockEvent = { _id: new Types.ObjectId(), ruleName: mockRule.name, state: "firing" };
    vi.spyOn(AlertEvent, "create").mockResolvedValueOnce(mockEvent as any);

    const mockEmit = vi.fn();
    const mockTo = vi.fn().mockReturnValue({ emit: mockEmit });
    vi.spyOn(sockets, "getIO").mockReturnValue({ to: mockTo } as any);

    await evaluateAlerts();

    expect(mockRule.state).toBe("firing");
    expect(mockRule.save).toHaveBeenCalled();
    expect(mockTo).toHaveBeenCalledWith(`app:${appId}`);
    expect(mockEmit).toHaveBeenCalledWith("alert", mockEvent);
  });

  it("transitions state from firing -> resolved when metric recovers below threshold", async () => {
    vi.spyOn(redis, "set").mockResolvedValueOnce("OK" as any);
    const appId = new Types.ObjectId();
    const mockRule = {
      _id: new Types.ObjectId(),
      appId,
      name: "High error rate",
      metric: "errorRate",
      threshold: 5,
      windowMinutes: 5,
      severity: "critical",
      state: "firing", // currently firing
      save: vi.fn().mockResolvedValue(true),
    };
    vi.spyOn(AlertRule, "find").mockResolvedValueOnce([mockRule] as any);

    // 50 samples, error rate dropped to 1% (below 5% threshold)
    vi.spyOn(metricsService, "windowStats").mockResolvedValueOnce({
      total: 50,
      errorRate: 1.0,
      avg: 50,
      p95: 80,
    });

    const mockEvent = { _id: new Types.ObjectId(), ruleName: mockRule.name, state: "resolved" };
    vi.spyOn(AlertEvent, "create").mockResolvedValueOnce(mockEvent as any);

    const mockEmit = vi.fn();
    const mockTo = vi.fn().mockReturnValue({ emit: mockEmit });
    vi.spyOn(sockets, "getIO").mockReturnValue({ to: mockTo } as any);

    await evaluateAlerts();

    expect(mockRule.state).toBe("ok");
    expect(mockRule.save).toHaveBeenCalled();
    expect(mockEmit).toHaveBeenCalledWith("alert", mockEvent);
  });
});
