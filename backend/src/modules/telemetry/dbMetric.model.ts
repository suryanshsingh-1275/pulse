import { Schema, model } from "mongoose";
import { env } from "../../config/env";

const schema = new Schema({
  appId: { type: Schema.Types.ObjectId, required: true },
  collectionName: { type: String, required: true },
  operation: { type: String, required: true },
  queryShape: { type: String, required: true },
  durationMs: { type: Number, required: true },
  error: String,
  traceId: String,
  spanId: String,
  poolActive: Number,
  poolAvailable: Number,
  poolWaiting: Number,
  timestamp: { type: Date, required: true },
});

schema.index({ appId: 1, timestamp: -1 });
schema.index({ appId: 1, durationMs: -1, timestamp: -1 });
schema.index({ appId: 1, collectionName: 1, operation: 1, timestamp: -1 });
schema.index({ timestamp: 1 }, { expireAfterSeconds: env.TELEMETRY_TTL_DAYS * 86400 });

export const DbMetric = model("DbMetric", schema);
