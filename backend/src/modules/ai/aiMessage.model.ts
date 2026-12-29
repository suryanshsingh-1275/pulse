import { Schema, model } from "mongoose";
import { env } from "../../config/env";

const schema = new Schema({
  appId: { type: Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true },
  steps: [{ node: String, detail: String }],
  citations: [{ source: String, summary: String }],
  createdAt: { type: Date, default: Date.now, required: true },
});

schema.index({ appId: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: env.TELEMETRY_TTL_DAYS * 86400 });

export const AiMessage = model("AiMessage", schema);
