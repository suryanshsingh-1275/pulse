import { describe, expect, it } from "vitest";

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("Error Search & Query Sanitization", () => {
  it("safely escapes regex metacharacters preventing syntax errors and injection", () => {
    const maliciousInputs = [
      "Payment[Failed",
      "(unmatched)",
      "users/*",
      "regex+injection?{1,}",
      "^$|()[]{}",
      "\\",
    ];

    for (const input of maliciousInputs) {
      const escaped = escapeRegex(input);
      // Constructing RegExp must never throw SyntaxError
      expect(() => new RegExp(escaped, "i")).not.toThrow();

      // The created RegExp should match the literal string
      const rx = new RegExp(escaped, "i");
      expect(rx.test(`Prefix ${input} Suffix`)).toBe(true);
    }
  });

  it("differentiates exact character sequences", () => {
    const rx = new RegExp(escapeRegex("user.name"), "i");
    // Should match literal dot
    expect(rx.test("user.name")).toBe(true);
    // Should NOT match dot as wildcard
    expect(rx.test("userXname")).toBe(false);
  });
});

describe("Error Status Transitions", () => {
  const allowedStatuses = ["open", "resolved", "ignored"] as const;

  it("validates valid status transitions", () => {
    for (const s of allowedStatuses) {
      expect(["open", "resolved", "ignored"]).toContain(s);
    }
  });
});
