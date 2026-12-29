import { Schema, model } from "mongoose";
import { env } from "../../config/env";

const schema = new Schema({
  appId: { type: Schema.Types.ObjectId, required: true },
  traceId: { type: String, required: true },
  spanId: { type: String, required: true },
  parentSpanId: String,
  name: { type: String, required: true },
  kind: { type: String, enum: ["server", "client", "db", "queue", "internal"], default: "internal" },
  status: { type: String, enum: ["ok", "error"], default: "ok" },
  durationMs: { type: Number, required: true },
  startTime: { type: Date, required: true },
  attributes: Schema.Types.Mixed,
  timestamp: { type: Date, required: true },
});

schema.index({ appId: 1, timestamp: -1 });
schema.index({ appId: 1, traceId: 1, startTime: 1 });
schema.index({ appId: 1, status: 1, timestamp: -1 });
schema.index({ appId: 1, durationMs: -1, timestamp: -1 });
schema.index({ timestamp: 1 }, { expireAfterSeconds: env.TELEMETRY_TTL_DAYS * 86400 });

export const Span = model("Span", schema);
