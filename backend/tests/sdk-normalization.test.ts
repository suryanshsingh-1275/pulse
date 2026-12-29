import { describe, expect, it } from "vitest";
import { normalizeQueryShape } from "../../sdk/src/index";
import { redactSecrets } from "../src/modules/ai/ai.tools";

describe("SDK query normalization & redaction", () => {
  it("strips primitive values from MongoDB filters while preserving operators", () => {
    const shape = normalizeQueryShape({
      email: "alice@example.com",
      age: { $gte: 21, $lt: 65 },
      roles: ["admin", "editor"],
    });
    expect(shape).toBe('{"age":{"$gte":"?","$lt":"?"},"email":"?","roles":["?"]}');
    expect(shape).not.toContain("alice@example.com");
    expect(shape).not.toContain("21");
    expect(shape).not.toContain("admin");
  });

  it("normalizes aggregation pipelines", () => {
    const shape = normalizeQueryShape([
      { $match: { status: "paid", total: { $gt: 100 } } },
      { $group: { _id: "$customerId", sum: { $sum: "$total" } } },
    ]);
    expect(shape).toBe('[{"$match":{"status":"?","total":{"$gt":"?"}}}]');
    expect(shape).not.toContain("paid");
    expect(shape).not.toContain("100");
  });

  it("redacts secrets from untrusted log/error strings", () => {
    const raw = "Auth failed for Bearer eyJhbGciOiJIUzI1NiJ9.abc.def with apiKey=pk_live_1234567890";
    const clean = redactSecrets(raw);
    expect(clean).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(clean).not.toContain("pk_live_1234567890");
    expect(clean).toContain("[REDACTED]");
  });
});
