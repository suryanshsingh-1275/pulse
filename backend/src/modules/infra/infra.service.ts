import { Types } from "mongoose";
import { RANGES, type RangeKey } from "../metrics/metrics.service";
import { RuntimeMetric } from "../telemetry/runtimeMetric.model";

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
