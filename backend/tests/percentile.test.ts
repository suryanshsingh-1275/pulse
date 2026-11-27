import { describe, expect, it } from "vitest";
import { RANGES, type RangeKey } from "../src/modules/metrics/metrics.service";

/**
 * Reference nearest-rank percentile helper for testing and verification
 */
export function calculatePercentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(p * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
}

/**
 * Status health classification rule:
 * < 1% error rate: healthy
 * 1% - 5% error rate: degraded
 * >= 5% error rate: critical
 */
export function classifyHealth(totalRequests: number, failedRequests: number): "healthy" | "degraded" | "critical" | "no-data" {
  if (totalRequests === 0) return "no-data";
  const rate = (failedRequests / totalRequests) * 100;
  if (rate < 1) return "healthy";
  if (rate < 5) return "degraded";
  return "critical";
}

describe("Percentile calculations", () => {
  it("calculates P50, P95, and P99 on a 100-sample distribution", () => {
    // 100 samples from 1ms to 100ms
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);

    const p50 = calculatePercentile(samples, 0.5);
    const p95 = calculatePercentile(samples, 0.95);
    const p99 = calculatePercentile(samples, 0.99);

    expect(p50).toBe(50);
    expect(p95).toBe(95);
    expect(p99).toBe(99);
  });

  it("handles long-tail latency spikes accurately", () => {
    // 90 requests at 20ms, 10 requests at 2000ms
    const samples = [...Array(90).fill(20), ...Array(10).fill(2000)];

    const p50 = calculatePercentile(samples, 0.5);
    const p95 = calculatePercentile(samples, 0.95);
    const p99 = calculatePercentile(samples, 0.99);

    expect(p50).toBe(20);
    expect(p95).toBe(2000);
    expect(p99).toBe(2000);
  });

  it("handles edge cases: single value and empty array", () => {
    expect(calculatePercentile([], 0.95)).toBe(0);
    expect(calculatePercentile([42], 0.5)).toBe(42);
    expect(calculatePercentile([42], 0.99)).toBe(42);
  });
});

describe("Range time-window definitions", () => {
  it("has valid ms, unit, and bin settings for all standard ranges", () => {
    const keys: RangeKey[] = ["15m", "1h", "6h", "24h", "7d"];
    for (const key of keys) {
      const config = RANGES[key];
      expect(config.ms).toBeGreaterThan(0);
      expect(["minute", "hour"]).toContain(config.unit);
      expect(config.bin).toBeGreaterThan(0);
    }

    expect(RANGES["15m"].ms).toBe(15 * 60 * 1000);
    expect(RANGES["1h"].ms).toBe(60 * 60 * 1000);
    expect(RANGES["6h"].ms).toBe(6 * 3600 * 1000);
    expect(RANGES["24h"].ms).toBe(24 * 3600 * 1000);
    expect(RANGES["7d"].ms).toBe(7 * 24 * 3600 * 1000);
  });
});

describe("Health status classification", () => {
  it("classifies no-data when total is 0", () => {
    expect(classifyHealth(0, 0)).toBe("no-data");
  });

  it("classifies healthy when error rate is < 1%", () => {
    expect(classifyHealth(1000, 5)).toBe("healthy"); // 0.5%
    expect(classifyHealth(200, 1)).toBe("healthy"); // 0.5%
  });

  it("classifies degraded when error rate is between 1% and 5%", () => {
    expect(classifyHealth(100, 2)).toBe("degraded"); // 2%
    expect(classifyHealth(100, 4)).toBe("degraded"); // 4%
  });

  it("classifies critical when error rate is >= 5%", () => {
    expect(classifyHealth(100, 5)).toBe("critical"); // 5%
    expect(classifyHealth(100, 50)).toBe("critical"); // 50%
  });
});
