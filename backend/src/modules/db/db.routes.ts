import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/asyncHandler";
import * as db from "./db.service";

const rangeSchema = z.enum(["15m", "1h", "6h", "24h", "7d"]).default("1h");
const pageSchema = z.object({
  range: rangeSchema,
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const slowSchema = pageSchema.extend({
  minMs: z.coerce.number().min(0).default(50),
});

const router = Router({ mergeParams: true });

router.get("/slow", asyncHandler(async (req, res) => {
  const q = slowSchema.parse(req.query);
  res.json({ data: await db.slowQueries(req.params.appId, q.range, q.minMs, q.page, q.limit) });
}));

router.get("/operations", asyncHandler(async (req, res) => {
  const q = pageSchema.parse(req.query);
  res.json({ data: await db.groupedOperations(req.params.appId, q.range, q.page, q.limit) });
}));

router.get("/pool", asyncHandler(async (req, res) => {
  const range = rangeSchema.parse(req.query.range);
  res.json({ data: await db.poolStats(req.params.appId, range) });
}));

export default router;
