import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../utils/asyncHandler";
import * as traces from "./traces.service";

const listSchema = z.object({
  range: z.enum(["15m", "1h", "6h", "24h", "7d"]).default("1h"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(["ok", "error"]).optional(),
  minMs: z.coerce.number().min(0).optional(),
  search: z.string().max(100).optional(),
});

const router = Router({ mergeParams: true });

router.get("/", asyncHandler(async (req, res) => {
  const q = listSchema.parse(req.query);
  res.json({
    data: await traces.listTraces(req.params.appId, q.range, q.page, q.limit, {
      status: q.status,
      minMs: q.minMs,
      search: q.search,
    }),
  });
}));

router.get("/:traceId", asyncHandler(async (req, res) => {
  res.json({ data: await traces.getTraceDetail(req.params.appId, req.params.traceId) });
}));

export default router;
