import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { redis } from "../../config/redis";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";
import { buildTriageGraph } from "./ai.graph";
import { getAiProviderInfo, getChatModel, isAiConfigured } from "./ai.provider";
import { AiMessage } from "./aiMessage.model";

const chatSchema = z.object({
  question: z.string().trim().min(2).max(1000),
});

const router = Router({ mergeParams: true });

router.get("/status", (_req, res) => {
  res.json({ data: getAiProviderInfo() });
});

router.get(
  "/history",
  asyncHandler(async (req, res) => {
    const rows = await AiMessage.find({ appId: new Types.ObjectId(req.params.appId) })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    res.json({ data: rows.reverse() });
  })
);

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

      const answer = finalState?.answer ?? "No response generated.";
      const citations = finalState?.citations ?? [];
      const steps = finalState?.steps ?? [];

      await AiMessage.insertMany([
        { appId: new Types.ObjectId(appId), role: "user", content: question },
        { appId: new Types.ObjectId(appId), role: "assistant", content: answer, citations, steps },
      ]).catch(() => {});

      sendEvent("done", { answer, citations, steps });
    } catch (err) {
      const msg = (err as Error).message || "AI triage failed";
      const friendly = /401|403|api.?key/i.test(msg)
        ? "Invalid AI_API_KEY. Check your provider key in backend/.env."
        : /429|quota|rate/i.test(msg)
          ? "AI provider rate limit exceeded. Please wait and retry."
          : msg;
      sendEvent("error", { message: friendly });
    } finally {
      res.end();
    }
  })
);

export default router;
