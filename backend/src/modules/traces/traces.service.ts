import { Types } from "mongoose";
import { ApiError } from "../../utils/ApiError";
import { RANGES, type RangeKey } from "../metrics/metrics.service";
import { AppLog } from "../telemetry/appLog.model";
import { ErrorEvent } from "../telemetry/errorEvent.model";
import { Span } from "../telemetry/span.model";

export async function listTraces(
  appId: string,
  range: RangeKey,
  page: number,
  limit: number,
  filters: { status?: "ok" | "error"; minMs?: number; search?: string } = {}
) {
  const since = new Date(Date.now() - RANGES[range].ms);
  const match: Record<string, unknown> = { appId: new Types.ObjectId(appId), timestamp: { $gte: since } };
  if (filters.status) match.status = filters.status;
  if (filters.minMs && filters.minMs > 0) match.durationMs = { $gte: filters.minMs };
  if (filters.search?.trim()) {
    const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    match.name = { $regex: escaped, $options: "i" };
  }
  const skip = (page - 1) * limit;

  const [items, countRows] = await Promise.all([
    Span.aggregate<any>([
      { $match: match },
      { $sort: { startTime: 1 } },
      {
        $group: {
          _id: "$traceId",
          rootName: { $first: "$name" },
          startTime: { $min: "$startTime" },
          durationMs: { $max: "$durationMs" },
          spanCount: { $sum: 1 },
          hasError: { $max: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] } },
        },
      },
      { $sort: { startTime: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          _id: 0,
          traceId: "$_id",
          rootName: 1,
          startTime: 1,
          durationMs: { $round: ["$durationMs", 2] },
          spanCount: 1,
          status: { $cond: [{ $eq: ["$hasError", 1] }, "error", "ok"] },
        },
      },
    ]),
    Span.aggregate([{ $match: match }, { $group: { _id: "$traceId" } }, { $count: "total" }]),
  ]);

  return {
    items,
    total: countRows[0]?.total ?? 0,
    page,
    limit,
  };
}

export async function getTraceDetail(appId: string, traceId: string) {
  const appObjectId = new Types.ObjectId(appId);
  const [spans, errors, logs] = await Promise.all([
    Span.find({ appId: appObjectId, traceId }).sort({ startTime: 1 }).lean(),
    ErrorEvent.find({ appId: appObjectId, traceId }).sort({ timestamp: -1 }).limit(50).lean(),
    AppLog.find({ appId: appObjectId, traceId }).sort({ timestamp: 1 }).limit(100).lean(),
  ]);
  if (!spans.length) throw new ApiError(404, "Trace not found");
  return { traceId, spans, errors, logs };
}
