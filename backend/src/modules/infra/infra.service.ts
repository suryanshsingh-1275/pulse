import { Types } from "mongoose";
import { telemetryQueue } from "../../queues/telemetry.queue";
import { RANGES, type RangeKey } from "../metrics/metrics.service";
import { RuntimeMetric } from "../telemetry/runtimeMetric.model";

const WORKER_CONCURRENCY = 5;
const MAX_QUEUE_DEPTH = 10_000;

export async function queueSaturation() {
  const counts = await telemetryQueue.getJobCounts("waiting", "active", "completed", "failed", "delayed");
  const waiting = counts.waiting ?? 0;
  const active = counts.active ?? 0;
  const saturationPercent = Math.min(100, Math.round(((waiting + active) / MAX_QUEUE_DEPTH) * 10000) / 100);
  return {
    waiting,
    active,
    completed: counts.completed ?? 0,
    failed: counts.failed ?? 0,
    delayed: counts.delayed ?? 0,
    concurrency: WORKER_CONCURRENCY,
    maxQueueDepth: MAX_QUEUE_DEPTH,
    saturationPercent,
  };
}

export async function runtimeTimeseries(appId: string, range: RangeKey) {
  const cfg = RANGES[range];
  const since = new Date(Date.now() - cfg.ms);
  const match = { appId: new Types.ObjectId(appId), timestamp: { $gte: since } };

  const [latest, series] = await Promise.all([
    RuntimeMetric.findOne(match).sort({ timestamp: -1 }).lean(),
    RuntimeMetric.aggregate([
      { $match: match },
      { $sort: { timestamp: 1 } },
      {
        $group: {
          _id: { $dateTrunc: { date: "$timestamp", unit: cfg.unit, binSize: cfg.bin } },
          rssMb: { $avg: { $divide: ["$rssBytes", 1048576] } },
          heapUsedMb: { $avg: { $divide: ["$heapUsedBytes", 1048576] } },
          heapTotalMb: { $avg: { $divide: ["$heapTotalBytes", 1048576] } },
          cpuPercent: { $avg: "$cpuPercent" },
          cpuLoad1m: { $avg: "$cpuLoad1m" },
          eventLoopLagP50Ms: { $avg: "$eventLoopLagP50Ms" },
          eventLoopLagP95Ms: { $avg: "$eventLoopLagP95Ms" },
          eventLoopLagP99Ms: { $avg: "$eventLoopLagP99Ms" },
          activeHandles: { $avg: "$activeHandles" },
        },
      },
      { $sort: { _id: 1 } },
      {
        $project: {
          _id: 0,
          timestamp: "$_id",
          rssMb: { $round: ["$rssMb", 1] },
          heapUsedMb: { $round: ["$heapUsedMb", 1] },
          heapTotalMb: { $round: ["$heapTotalMb", 1] },
          cpuPercent: { $round: [{ $ifNull: ["$cpuPercent", 0] }, 1] },
          cpuLoad1m: { $round: [{ $ifNull: ["$cpuLoad1m", 0] }, 2] },
          eventLoopLagP50Ms: { $round: [{ $ifNull: ["$eventLoopLagP50Ms", 0] }, 2] },
          eventLoopLagP95Ms: { $round: [{ $ifNull: ["$eventLoopLagP95Ms", 0] }, 2] },
          eventLoopLagP99Ms: { $round: [{ $ifNull: ["$eventLoopLagP99Ms", 0] }, 2] },
          activeHandles: { $round: [{ $ifNull: ["$activeHandles", 0] }, 0] },
        },
      },
    ]),
  ]);

  return { latest, series };
}

export async function runtimeWindowStats(appId: string | Types.ObjectId, minutes: number) {
  const since = new Date(Date.now() - minutes * 60_000);
  const [r] = await RuntimeMetric.aggregate<any>([
    { $match: { appId: new Types.ObjectId(String(appId)), timestamp: { $gte: since } } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        memoryRssMb: { $avg: { $divide: ["$rssBytes", 1048576] } },
        eventLoopLagP95Ms: { $avg: "$eventLoopLagP95Ms" },
      },
    },
  ]);
  if (!r) return { total: 0, memoryRssMb: 0, eventLoopLagP95Ms: 0 };
  return {
    total: r.total as number,
    memoryRssMb: Number(r.memoryRssMb ?? 0),
    eventLoopLagP95Ms: Number(r.eventLoopLagP95Ms ?? 0),
  };
}
