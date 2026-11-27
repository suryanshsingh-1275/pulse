import { describe, expect, it } from "vitest";
import { z } from "zod";

const querySchema = z.object({
  level: z.enum(["debug", "info", "warn", "error"]).optional(),
  q: z.string().max(100).optional(),
  before: z.string().datetime().optional(), // cursor pagination
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

describe("Log Query Validation & Cursor Pagination", () => {
  it("parses valid log query parameters with default limit", () => {
    const q = querySchema.parse({ level: "error" });
    expect(q.level).toBe("error");
    expect(q.limit).toBe(100);
    expect(q.before).toBeUndefined();
  });

  it("parses valid ISO datetime cursor pagination", () => {
    const isoString = new Date().toISOString();
    const q = querySchema.parse({ before: isoString, limit: "50" });
    expect(q.before).toBe(isoString);
    expect(q.limit).toBe(50);
  });

  it("clamps and rejects invalid limit or level", () => {
    expect(() => querySchema.parse({ limit: 0 })).toThrow();
    expect(() => querySchema.parse({ limit: 500 })).toThrow();
    expect(() => querySchema.parse({ level: "trace" })).toThrow();
  });
});
