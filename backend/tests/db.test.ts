import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import * as dbService from "../src/modules/db/db.service";

vi.mock("../src/middleware/auth", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.userId = "507f1f77bcf86cd799439011";
    next();
  },
}));

vi.mock("../src/middleware/ownedApp", () => ({
  loadOwnedApp: (req: any, res: any, next: any) => {
    if (req.params.appId === "foreign-app") {
      return res.status(404).json({ error: { message: "Application not found" } });
    }
    next();
  },
}));

describe("Database API tenancy and pagination", () => {
  it("returns 404 for foreign appId", async () => {
    const res = await request(app).get("/api/v1/apps/foreign-app/db/slow");
    expect(res.status).toBe(404);
  });

  it("validates pagination and forwards page/limit to service", async () => {
    const spy = vi.spyOn(dbService, "slowQueries").mockResolvedValue({
      items: [],
      total: 0,
      page: 2,
      limit: 10,
    });
    const res = await request(app).get("/api/v1/apps/507f1f77bcf86cd799439012/db/slow?page=2&limit=10&minMs=100");
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith("507f1f77bcf86cd799439012", "1h", 100, 2, 10);
    spy.mockRestore();
  });
});
