import { describe, expect, it, vi } from "vitest";
import { initPulse, PulseClient } from "../../sdk/src/index";

describe("SDK: Redaction", () => {
  it("redacts sensitive fields in log metadata", () => {
    const pulse = initPulse({ apiKey: "pk_test_123", enabled: false });
    // Use reflection to test internal redact method
    const redact = (pulse as any).redact.bind(pulse);

    const input = {
      user: "alice",
      password: "supersecretpassword",
      token: "jwt.token.here",
      apiKey: "pk_live_xyz",
      card: "4111111111111111",
      cvv: "123",
      ssn: "000-00-0000",
      cookie: "session=abc",
      nested: {
        authorization: "Bearer secret",
        safe: "public-info",
      },
      list: [
        { secret: "hidden", note: "visible" }
      ],
    };

    const redacted = redact(input);

    expect(redacted.user).toBe("alice");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.token).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(redacted.card).toBe("[REDACTED]");
    expect(redacted.cvv).toBe("[REDACTED]");
    expect(redacted.ssn).toBe("[REDACTED]");
    expect(redacted.cookie).toBe("[REDACTED]");
    expect(redacted.nested.authorization).toBe("[REDACTED]");
    expect(redacted.nested.safe).toBe("public-info");
    expect(redacted.list[0].secret).toBe("[REDACTED]");
    expect(redacted.list[0].note).toBe("visible");
  });

  it("redacts custom user-supplied keys", () => {
    const pulse = initPulse({
      apiKey: "pk_test_123",
      enabled: false,
      redactKeys: ["accountNumber", "pin"],
    });
    const redact = (pulse as any).redact.bind(pulse);

    const input = {
      accountNumber: "987654321",
      pin: "4321",
      name: "Bob",
    };

    const redacted = redact(input);
    expect(redacted.accountNumber).toBe("[REDACTED]");
    expect(redacted.pin).toBe("[REDACTED]");
    expect(redacted.name).toBe("Bob");
  });
});

describe("SDK: Batching & Buffer Management", () => {
  it("enforces maxBatchSize when slicing batches", async () => {
    const pulse = new PulseClient({
      apiKey: "pk_test_123",
      enabled: true,
      maxBatchSize: 2,
      flushIntervalMs: 60000,
    });

    // Mock send method
    let sentBatch: any = null;
    (pulse as any).send = vi.fn().mockImplementation(async (batch: any) => {
      sentBatch = batch;
      return true;
    });

    // Add 5 logs
    for (let i = 1; i <= 5; i++) {
      pulse.log("info", `message ${i}`);
    }

    await pulse.flush();

    expect(sentBatch).not.toBeNull();
    expect(sentBatch.batchId).toBeDefined();
    // Batch should only contain maxBatchSize items
    expect(sentBatch.logs.length).toBe(2);
    expect(sentBatch.logs[0].message).toBe("message 1");
    expect(sentBatch.logs[1].message).toBe("message 2");

    // Remaining items are still in buffer
    expect((pulse as any).logs.length).toBe(3);

    await pulse.shutdown();
  });

  it("enforces maxBufferSize by dropping oldest items", () => {
    const pulse = new PulseClient({
      apiKey: "pk_test_123",
      enabled: true,
      maxBatchSize: 100,
      maxBufferSize: 3,
      flushIntervalMs: 60000,
    });

    // Push 5 errors
    for (let i = 1; i <= 5; i++) {
      pulse.captureException(new Error(`error ${i}`));
    }

    const errors = (pulse as any).errors;
    expect(errors.length).toBe(3);
    // The oldest errors (1 and 2) should have been trimmed
    expect(errors[0].message).toBe("error 3");
    expect(errors[1].message).toBe("error 4");
    expect(errors[2].message).toBe("error 5");
  });
});

describe("SDK: Middleware route tracking", () => {
  it("correctly tracks matched route and (unmatched) for 404", () => {
    const pulse = initPulse({ apiKey: "pk_test_123", enabled: true });
    const mw = pulse.middleware();

    // Test matched route
    const req1: any = { method: "GET", url: "/api/users/42", path: "/api/users/42", route: { path: "/api/users/:id" } };
    const listeners1: Record<string, () => void> = {};
    const res1: any = {
      statusCode: 200,
      on: (ev: string, fn: () => void) => { listeners1[ev] = fn; },
    };
    mw(req1, res1, () => {});
    listeners1["finish"]();

    const requests = (pulse as any).requests;
    expect(requests.length).toBe(1);
    expect(requests[0].path).toBe("/api/users/:id");
    expect(requests[0].statusCode).toBe(200);

    // Test 404 unmatched route
    const req2: any = { method: "GET", url: "/nonexistent", path: "/nonexistent" };
    const listeners2: Record<string, () => void> = {};
    const res2: any = {
      statusCode: 404,
      on: (ev: string, fn: () => void) => { listeners2[ev] = fn; },
    };
    mw(req2, res2, () => {});
    listeners2["finish"]();

    expect(requests.length).toBe(2);
    expect(requests[1].path).toBe("(unmatched)");
    expect(requests[1].statusCode).toBe(404);
  });

  it("skips paths in ignorePaths", () => {
    const pulse = initPulse({
      apiKey: "pk_test_123",
      enabled: true,
      ignorePaths: ["/health", /^\/metrics/],
    });
    const mw = pulse.middleware();

    let nextCalled = false;
    const req: any = { method: "GET", url: "/health", path: "/health" };
    const res: any = { on: vi.fn() };
    mw(req, res, () => { nextCalled = true; });

    expect(nextCalled).toBe(true);
    expect(res.on).not.toHaveBeenCalled();
    expect((pulse as any).requests.length).toBe(0);
  });
});
