import { Schema, model } from "mongoose";
import { env } from "../../config/env";

const schema = new Schema({
  appId: { type: Schema.Types.ObjectId, required: true },
  rssBytes: { type: Number, required: true },
  heapUsedBytes: { type: Number, required: true },
  heapTotalBytes: { type: Number, required: true },
  externalBytes: Number,
  cpuLoad1m: Number,
  cpuPercent: Number,
  eventLoopLagP50Ms: Number,
  eventLoopLagP95Ms: Number,
  eventLoopLagP99Ms: Number,
  activeHandles: Number,
  timestamp: { type: Date, required: true },
});

schema.index({ appId: 1, timestamp: -1 });
schema.index({ timestamp: 1 }, { expireAfterSeconds: env.TELEMETRY_TTL_DAYS * 86400 });

export const RuntimeMetric = model("RuntimeMetric", schema);
