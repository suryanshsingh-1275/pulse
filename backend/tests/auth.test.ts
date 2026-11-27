import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { requireAuth } from "../src/middleware/auth";
import { User } from "../src/modules/users/user.model";

describe("Health Route", () => {
  it("returns 200 ok on /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("JWT Authentication Middleware", () => {
  it("rejects requests missing the Authorization header", async () => {
    const res = await request(app).get("/api/v1/apps");
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Missing token");
  });

  it("rejects requests with malformed or invalid JWT tokens", async () => {
    const res = await request(app)
      .get("/api/v1/apps")
      .set("Authorization", "Bearer invalid-token-string");
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid or expired token");
  });

  it("accepts valid JWT token and populates userId on the request", () => {
    const testUserId = "507f1f77bcf86cd799439011";
    const token = jwt.sign({ sub: testUserId }, env.JWT_SECRET, { expiresIn: "1h" });

    const req: any = { headers: { authorization: `Bearer ${token}` } };
    const res: any = {};
    let nextCalled = false;

    requireAuth(req, res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(true);
    expect(req.userId).toBe(testUserId);
  });
});

describe("User Model Security", () => {
  it("strips passwordHash and __v from JSON serialization", () => {
    const user = new User({
      name: "Test User",
      email: "test@example.com",
      passwordHash: "$2a$12$e80yq9D36K8uXv2...",
    });

    const json = user.toJSON();
    expect(json.name).toBe("Test User");
    expect(json.email).toBe("test@example.com");
    expect((json as any).passwordHash).toBeUndefined();
    expect((json as any).__v).toBeUndefined();
  });
});
