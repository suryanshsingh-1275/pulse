import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";
import { AlertEvent, AlertRule } from "../src/modules/alerts/alert.model";
import { Application } from "../src/modules/applications/application.model";
import * as appService from "../src/modules/applications/application.service";
import * as auditModule from "../src/modules/audit/auditLog.model";
import { AppLog } from "../src/modules/telemetry/appLog.model";
import { ErrorEvent } from "../src/modules/telemetry/errorEvent.model";
import { ErrorGroup } from "../src/modules/telemetry/errorGroup.model";
import { RequestMetric } from "../src/modules/telemetry/requestMetric.model";

describe("Application Service & Key Lifecycle", () => {
  it("creates application, stores hash+prefix, returns plaintext key once, and audits action", async () => {
    const userId = new Types.ObjectId().toString();
    const mockApp = {
      id: new Types.ObjectId().toString(),
      name: "checkout-service",
      environment: "production",
      apiKeyPrefix: "pk_live_",
      apiKeyHash: "hash123",
    };

    const createSpy = vi.spyOn(Application, "create").mockResolvedValueOnce(mockApp as any);
    const auditSpy = vi.spyOn(auditModule, "audit");

    const result = await appService.create(userId, { name: "checkout-service", environment: "production" });

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        name: "checkout-service",
        environment: "production",
        apiKeyHash: expect.any(String),
        apiKeyPrefix: expect.stringMatching(/^pk_/),
      })
    );
    expect(result.apiKey).toMatch(/^pk_/);
    expect(auditSpy).toHaveBeenCalledWith(userId, "application.create", { appId: mockApp.id });
  });

  it("rotates API key, updates hash+prefix on model, returns new key, and audits rotation", async () => {
    const userId = new Types.ObjectId().toString();
    const mockApp: any = {
      id: new Types.ObjectId().toString(),
      apiKeyHash: "oldHash",
      apiKeyPrefix: "pk_old",
      save: vi.fn().mockResolvedValue(true),
    };

    const auditSpy = vi.spyOn(auditModule, "audit");

    const result = await appService.rotateKey(mockApp, userId);

    expect(mockApp.apiKeyHash).not.toBe("oldHash");
    expect(mockApp.apiKeyPrefix).toMatch(/^pk_/);
    expect(mockApp.save).toHaveBeenCalled();
    expect(result.apiKey).toMatch(/^pk_/);
    expect(auditSpy).toHaveBeenCalledWith(userId, "application.rotate_key", { appId: mockApp.id });
  });

  it("cascades deletion across all telemetry and alert collections and audits deletion", async () => {
    const userId = new Types.ObjectId().toString();
    const appId = new Types.ObjectId().toString();
    const mockApp: any = {
      id: appId,
      name: "to-delete",
      deleteOne: vi.fn().mockResolvedValue(true),
    };

    const delRequests = vi.spyOn(RequestMetric, "deleteMany").mockResolvedValue({} as any);
    const delErrors = vi.spyOn(ErrorEvent, "deleteMany").mockResolvedValue({} as any);
    const delGroups = vi.spyOn(ErrorGroup, "deleteMany").mockResolvedValue({} as any);
    const delLogs = vi.spyOn(AppLog, "deleteMany").mockResolvedValue({} as any);
    const delRules = vi.spyOn(AlertRule, "deleteMany").mockResolvedValue({} as any);
    const delEvents = vi.spyOn(AlertEvent, "deleteMany").mockResolvedValue({} as any);
    const auditSpy = vi.spyOn(auditModule, "audit");

    await appService.remove(mockApp, userId);

    expect(delRequests).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(delErrors).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(delGroups).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(delLogs).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(delRules).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(delEvents).toHaveBeenCalledWith({ appId: expect.any(Types.ObjectId) });
    expect(mockApp.deleteOne).toHaveBeenCalled();
    expect(auditSpy).toHaveBeenCalledWith(userId, "application.delete", { appId, name: "to-delete" });
  });
});
