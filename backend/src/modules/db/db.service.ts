import { Types } from "mongoose";
import { DbMetric } from "../telemetry/dbMetric.model";
import { RANGES, type RangeKey } from "../metrics/metrics.service";

const sinceDate = (range: RangeKey) => new Date(Date.now() - RANGES[range].ms);

export async function slowQueries(
  appId: string,
  range: RangeKey,
  minMs: number,
  page: number,
  limit: number
) {
  const since = sinceDate(range);
  const filter = {
    appId: new Types.ObjectId(appId),
    timestamp: { $gte: since },
    durationMs: { $gte: minMs },
  };
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    DbMetric.find(filter)
      .sort({ durationMs: -1, timestamp: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    DbMetric.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}

export async function groupedOperations(
  appId: string,
  range: RangeKey,
  page: number,
  limit: number
) {
  const since = sinceDate(range);
  const match = { appId: new Types.ObjectId(appId), timestamp: { $gte: since } };
  const skip = (page - 1) * limit;

  const [rows, countRows] = await Promise.all([
    DbMetric.aggregate<any>([
      { $match: match },
      {
        $group: {
          _id: {
            collectionName: "$collectionName",
            operation: "$operation",
            queryShape: "$queryShape",
          },
          count: { $sum: 1 },
          avgMs: { $avg: "$durationMs" },
          maxMs: { $max: "$durationMs" },
          p95: { $percentile: { input: "$durationMs", p: [0.95], method: "approximate" } },
          errorCount: { $sum: { $cond: [{ $ifNull: ["$error", false] }, 1, 0] } },
          lastSeen: { $max: "$timestamp" },
        },
      },
      { $sort: { avgMs: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          _id: 0,
          collectionName: "$_id.collectionName",
          operation: "$_id.operation",
          queryShape: "$_id.queryShape",
          count: 1,
          avgMs: { $round: ["$avgMs", 2] },
          p95Ms: { $round: [{ $ifNull: [{ $arrayElemAt: ["$p95", 0] }, 0] }, 2] },
          maxMs: { $round: ["$maxMs", 2] },
          errorCount: 1,
          lastSeen: 1,
        },
      },
    ] as any[]),
    DbMetric.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            collectionName: "$collectionName",
            operation: "$operation",
            queryShape: "$queryShape",
          },
        },
      },
      { $count: "total" },
    ]),
  ]);

  return {
    items: rows,
    total: countRows[0]?.total ?? 0,
    page,
    limit,
  };
}

export async function poolStats(appId: string, range: RangeKey) {
  const since = sinceDate(range);
  const match = {
    appId: new Types.ObjectId(appId),
    timestamp: { $gte: since },
    poolActive: { $exists: true },
  };

  const [latest, series] = await Promise.all([
    DbMetric.findOne(match).sort({ timestamp: -1 }).select("poolActive poolAvailable poolWaiting timestamp").lean(),
    DbMetric.aggregate([
      { $match: match },
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: { $dateTrunc: { date: "$timestamp", unit: "minute", binSize: 5 } },
          poolActive: { $avg: "$poolActive" },
          poolAvailable: { $avg: "$poolAvailable" },
          poolWaiting: { $avg: "$poolWaiting" },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          timestamp: "$_id",
          poolActive: { $round: ["$poolActive", 1] },
          poolAvailable: { $round: ["$poolAvailable", 1] },
          poolWaiting: { $round: ["$poolWaiting", 1] },
        },
      },
    ]),
  ]);

  return {
    latest: latest
      ? {
          poolActive: latest.poolActive ?? 0,
          poolAvailable: latest.poolAvailable ?? 0,
          poolWaiting: latest.poolWaiting ?? 0,
          timestamp: latest.timestamp,
        }
      : null,
    series,
  };
}
