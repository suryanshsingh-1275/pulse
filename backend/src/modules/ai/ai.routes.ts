import { Router } from "express";
import { z } from "zod";
import { redis } from "../../config/redis";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";
import { buildTriageGraph } from "./ai.graph";
import { getAiProviderInfo, getChatModel, isAiConfigured } from "./ai.provider";

const chatSchema = z.object({
  question: z.string().trim().min(2).max(1000),
});

const router = Router({ mergeParams: true });

router.get("/status", (_req, res) => {
  res.json({ data: getAiProviderInfo() });
});

router.post(
  "/chat",
  asyncHandler(async (req, res) => {
    if (!isAiConfigured()) {
      throw new ApiError(503, "AI Assistant is not configured. Set AI_API_KEY in backend/.env.");
    }
    const { question } = chatSchema.parse(req.body);
    const appId = req.params.appId;

    // Per-app rate limit: 20 AI queries/min
    try {
      const rlKey = `rl:ai:${appId}:${Math.floor(Date.now() / 60_000)}`;
      const count = await redis.incr(rlKey);
      if (count === 1) await redis.expire(rlKey, 90);
      if (count > 20) {
        res.setHeader("Retry-After", "30");
        throw new ApiError(429, "AI rate limit exceeded. Try again in a few seconds.");
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
    }

    const model = getChatModel();
    if (!model) {
      throw new ApiError(503, "AI model unavailable.");
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const graph = buildTriageGraph(model);
      const stream = await graph.stream(
        {
          question,
          appId,
          category: "general",
          evidence: {},
          citations: [],
          analysis: "",
          verified: false,
          answer: "",
          steps: [],
        },
        { recursionLimit: 10 }
      );

      let finalState: any = null;
      for await (const chunk of stream) {
        const [nodeName, nodeUpdate] = Object.entries(chunk)[0] ?? [];
        if (nodeName && nodeUpdate) {
          finalState = { ...(finalState ?? {}), ...(nodeUpdate as object) };
          const steps = (nodeUpdate as { steps?: { node: string; detail: string }[] }).steps;
          if (steps?.length) {
            sendEvent("step", steps[steps.length - 1]);
          }
        }
      }

      sendEvent("done", {
        answer: finalState?.answer ?? "No response generated.",
        citations: finalState?.citations ?? [],
        steps: finalState?.steps ?? [],
      });
    } catch (err) {
      sendEvent("error", { message: (err as Error).message || "AI triage failed" });
    } finally {
      res.end();
    }
  })
);

export default router;
