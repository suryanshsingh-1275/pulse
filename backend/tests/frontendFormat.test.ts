import { afterEach, describe, expect, it, vi } from "vitest";
import { ago, ms, num } from "../../frontend/src/lib/format";

describe("Frontend formatting helpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats sub-second and multi-second latencies", () => {
    expect(ms(0)).toBe("0ms");
    expect(ms(42.4)).toBe("42ms");
    expect(ms(999.6)).toBe("1000ms");
    expect(ms(1000)).toBe("1.00s");
    expect(ms(2456)).toBe("2.46s");
  });

  it("formats numbers using locale grouping", () => {
    expect(num(0)).toBe("0");
    expect(num(12345)).toBe((12345).toLocaleString());
  });

  it("formats relative timestamps and clamps slight clock skew", () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-08T12:00:00.000Z");
    vi.setSystemTime(now);

    expect(ago(new Date(now.getTime() + 5000).toISOString())).toBe("just now");
    expect(ago(new Date(now.getTime() - 2000).toISOString())).toBe("just now");
    expect(ago(new Date(now.getTime() - 30_000).toISOString())).toBe("30s ago");
    expect(ago(new Date(now.getTime() - 5 * 60_000).toISOString())).toBe("5m ago");
    expect(ago(new Date(now.getTime() - 3 * 3_600_000).toISOString())).toBe("3h ago");
    expect(ago(new Date(now.getTime() - 2 * 86_400_000).toISOString())).toBe("2d ago");
  });
});
