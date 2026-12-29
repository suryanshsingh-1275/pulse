import { AIMessage } from "@langchain/core/messages";
import { describe, expect, it, vi } from "vitest";
import { buildTriageGraph } from "../src/modules/ai/ai.graph";

const mockTools = () => ({
  getMetricsOverview: vi.fn().mockResolvedValue({ total: 100, errorRate: 5, p50: 12, p95: 45, p99: 120 }),
  getErrorGroups: vi.fn().mockResolvedValue([{ fingerprint: "fp1", type: "TypeError", message: "boom", count: 5 }]),
  getRecentLogs: vi.fn().mockResolvedValue([{ level: "error", message: "failed", timestamp: new Date() }]),
  getSlowTraces: vi.fn().mockResolvedValue([]),
  getDbStats: vi.fn().mockResolvedValue({ operations: [], slowQueries: [] }),
  getRuntimeStats: vi.fn().mockResolvedValue({ latest: null, pointCount: 0 }),
});

describe("AI triage graph with mocked model", () => {
  it("runs classify -> gatherEvidence -> analyze -> verify -> answer", async () => {
    const mockModel = {
      invoke: vi.fn().mockResolvedValue(new AIMessage("Root cause: TypeError in handler.")),
    } as any;

    const graph = buildTriageGraph(mockModel, mockTools as any);
    const result = await graph.invoke({
      question: "Why are 500 errors spiking?",
      appId: "507f1f77bcf86cd799439012",
      category: "general",
      evidence: {},
      citations: [],
      analysis: "",
      verified: false,
      answer: "",
      steps: [],
    });

    expect(result.category).toBe("errors");
    expect(result.verified).toBe(true);
    expect(result.answer).toContain("TypeError");
    expect(result.steps.map((s) => s.node)).toEqual(["classify", "gatherEvidence", "analyze", "verify", "answer"]);
  });
});
