import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/asyncHandler";
import * as infra from "./infra.service";

const rangeSchema = z.enum(["15m", "1h", "6h", "24h", "7d"]).default("1h");

const router = Router({ mergeParams: true });

router.get("/runtime", asyncHandler(async (req, res) => {
  const range = rangeSchema.parse(req.query.range);
  res.json({ data: await infra.runtimeTimeseries(req.params.appId, range) });
}));

router.get("/queues", asyncHandler(async (_req, res) => {
  res.json({ data: await infra.queueSaturation() });
}));

export default router;
