import { Types } from "mongoose";
import * as dbService from "../db/db.service";
import * as infraService from "../infra/infra.service";
import * as metricsService from "../metrics/metrics.service";
import type { RangeKey } from "../metrics/metrics.service";
import { AppLog } from "../telemetry/appLog.model";
import { ErrorGroup } from "../telemetry/errorGroup.model";
import * as tracesService from "../traces/traces.service";

const SECRET_RX =
  /(bearer\s+[a-z0-9._-]+|pk_live_[a-z0-9]+|sk-[a-z0-9_-]+|(?:password|secret|token|api[-_]?key|authorization)\s*[:=]\s*[^\s,;]+)/gi;

export function redactSecrets(input: string): string {
  return input.replace(SECRET_RX, "[REDACTED]");
}

const capText = (s: unknown, max = 300): string => {
  const str = typeof s === "string" ? s : JSON.stringify(s ?? "");
  const clean = redactSecrets(str);
  return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
};

export function createAiTools(appId: string) {
  const appObjectId = new Types.ObjectId(appId);

  return {
    async getMetricsOverview(range: RangeKey = "1h") {
      return metricsService.overview(appId, range);
    },

    async getErrorGroups(status: "open" | "resolved" | "ignored" = "open", limit = 10) {
      const capped = Math.min(20, Math.max(1, limit));
      const rows = await ErrorGroup.find({ appId: appObjectId, status })
        .sort({ lastSeen: -1 })
        .limit(capped)
        .lean();
      return rows.map((r) => ({
        fingerprint: r.fingerprint,
        type: capText(r.type, 100),
        message: capText(r.message, 250),
        count: r.count,
        status: r.status,
        lastPath: r.lastPath,
        lastSeen: r.lastSeen,
      }));
    },

    async getRecentLogs(level?: "debug" | "info" | "warn" | "error", limit = 20) {
      const capped = Math.min(30, Math.max(1, limit));
      const filter: Record<string, unknown> = { appId: appObjectId };
      if (level) filter.level = level;
      const rows = await AppLog.find(filter).sort({ timestamp: -1 }).limit(capped).lean();
      return rows.map((r) => ({
        level: r.level,
        message: capText(r.message, 300),
        traceId: (r as { traceId?: string }).traceId,
        timestamp: r.timestamp,
      }));
    },

    async getSlowTraces(range: RangeKey = "1h", limit = 10) {
      const capped = Math.min(20, Math.max(1, limit));
      const res = await tracesService.listTraces(appId, range, 1, capped);
      return res.items;
    },

    async getDbStats(range: RangeKey = "1h", limit = 10) {
      const capped = Math.min(20, Math.max(1, limit));
      const [ops, slow] = await Promise.all([
        dbService.groupedOperations(appId, range, 1, capped),
        dbService.slowQueries(appId, range, 50, 1, capped),
      ]);
      return {
        operations: ops.items,
        slowQueries: slow.items.map((q) => ({
          collectionName: q.collectionName,
          operation: q.operation,
          queryShape: capText(q.queryShape, 200),
          durationMs: q.durationMs,
          error: q.error ? capText(q.error, 150) : undefined,
          timestamp: q.timestamp,
        })),
      };
    },

    async getRuntimeStats(range: RangeKey = "1h") {
      const res = await infraService.runtimeTimeseries(appId, range);
      return { latest: res.latest, pointCount: res.series.length };
    },
  };
}
