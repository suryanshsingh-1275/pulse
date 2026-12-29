import { describe, expect, it } from "vitest";
import { formatTraceparent, getTraceContext, newSpanId, newTraceId, parseTraceparent, runWithTraceContext } from "../../sdk/src/index";

describe("SDK trace context propagation", () => {
  it("parses valid W3C traceparent and rejects invalid/zero ones", () => {
    const traceId = newTraceId();
    const spanId = newSpanId();
    const header = formatTraceparent(traceId, spanId, true);
    const parsed = parseTraceparent(header);
    expect(parsed).toEqual({ traceId, parentSpanId: spanId, sampled: true });

    expect(parseTraceparent("00-00000000000000000000000000000000-1111111111111111-01")).toBeNull();
    expect(parseTraceparent("invalid-header")).toBeNull();
  });

  it("propagates trace context across async/await and timers", async () => {
    const traceId = newTraceId();
    const spanId = newSpanId();

    const observed = await runWithTraceContext({ traceId, spanId }, async () => {
      await new Promise((r) => setTimeout(r, 10));
      return getTraceContext();
    });

    expect(observed).toEqual({ traceId, spanId });
    expect(getTraceContext()).toBeUndefined();
  });
});
