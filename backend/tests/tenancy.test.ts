import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { loadOwnedApp } from "../src/middleware/ownedApp";
import { Application } from "../src/modules/applications/application.model";
import { ApiError } from "../src/utils/ApiError";

describe("Tenant Isolation Middleware (loadOwnedApp)", () => {
  it("returns 404 for malformed/invalid ObjectId format", async () => {
    const req: any = { params: { appId: "not-an-objectid" }, userId: "507f1f77bcf86cd799439011" };
    const res: any = { locals: {} };

    const capturedError: any = await new Promise((resolve) => {
      loadOwnedApp(req, res, (err: any) => resolve(err));
    });

    expect(capturedError).toBeInstanceOf(ApiError);
    expect(capturedError.status).toBe(404);
    expect(capturedError.message).toBe("Application not found");
  });

  it("returns 404 (NOT 403) when user B attempts to access user A's application", async () => {
    const userBId = new Types.ObjectId().toString();
    const appOfUserA = new Types.ObjectId().toString();

    // Mock Application.findOne returning null because userId doesn't match
    const findOneSpy = vi.spyOn(Application, "findOne").mockResolvedValueOnce(null as any);

    const req: any = { params: { appId: appOfUserA }, userId: userBId };
    const res: any = { locals: {} };

    const capturedError: any = await new Promise((resolve) => {
      loadOwnedApp(req, res, (err: any) => resolve(err));
    });

    expect(findOneSpy).toHaveBeenCalledWith({ _id: appOfUserA, userId: userBId });
    expect(capturedError).toBeInstanceOf(ApiError);
    // Security check: Must return 404 not 403 to prevent app existence enumeration
    expect(capturedError.status).toBe(404);
    expect(capturedError.message).toBe("Application not found");
  });

  it("attaches application to res.locals when userId matches owner", async () => {
    const ownerId = new Types.ObjectId().toString();
    const appId = new Types.ObjectId().toString();
    const mockApp = { _id: appId, name: "owner-app", userId: ownerId };

    vi.spyOn(Application, "findOne").mockResolvedValueOnce(mockApp as any);

    const req: any = { params: { appId }, userId: ownerId };
    const res: any = { locals: {} };

    await new Promise<void>((resolve) => {
      loadOwnedApp(req, res, () => resolve());
    });

    expect(res.locals.application).toEqual(mockApp);
  });
});

describe("Multi-tenancy Endpoint Integration", () => {
  it("returns 404 on /api/v1/apps/:appId when app does not belong to caller", async () => {
    const token = jwt.sign({ sub: new Types.ObjectId().toString() }, env.JWT_SECRET, { expiresIn: "1h" });
    const foreignAppId = new Types.ObjectId().toString();

    // Mock Application.findOne to return null (not found for this caller)
    vi.spyOn(Application, "findOne").mockResolvedValueOnce(null as any);

    const res = await request(app)
      .get(`/api/v1/apps/${foreignAppId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Application not found");
  });
});
