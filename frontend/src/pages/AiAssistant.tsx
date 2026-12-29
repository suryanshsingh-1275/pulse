import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SparklesIcon } from "../components/Icons";
import { Badge, Empty, ErrorBox, NoApp, PageHeader } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";

interface AiStatus {
  configured: boolean;
  provider: string;
  model: string;
}

interface StepItem {
  node: string;
  detail: string;
}

interface CitationItem {
  source: string;
  summary: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  steps?: StepItem[];
  citations?: CitationItem[];
}

const PROMPTS = [
  "Why are 5xx errors spiking?",
  "Which database queries are slowest?",
  "Check memory and event-loop lag",
  "Summarize recent slow traces",
];

export default function AiAssistant() {
  const { current } = useApps();
  const id = current?._id;
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingSteps, setStreamingSteps] = useState<StepItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ["app", id, "ai", "status"],
    queryFn: () => api<AiStatus>(`/apps/${id}/ai/status`),
    enabled: !!id,
  });

  if (!current) return <NoApp />;
  if (statusQuery.error) return <ErrorBox error={statusQuery.error} onRetry={() => statusQuery.refetch()} />;

  const status = statusQuery.data;

  async function ask(qText: string) {
    const q = qText.trim();
    if (!q || !id || isStreaming) return;
    setQuestion("");
    setStreamError(null);
    setStreamingSteps([]);
    setIsStreaming(true);
    setMessages((prev) => [...prev, { role: "user", content: q }]);

    try {
      const token = localStorage.getItem("pulse_token");
      const res = await fetch(`/api/v1/apps/${id}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ question: q }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error?.message || `Request failed (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Streaming not supported by browser");

      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith("event: ")) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith("data: ")) {
            const data = JSON.parse(line.slice(6));
            if (currentEvent === "step") {
              setStreamingSteps((prev) => [...prev, data as StepItem]);
            } else if (currentEvent === "done") {
              setMessages((prev) => [
                ...prev,
                {
                  role: "assistant",
                  content: data.answer,
                  steps: data.steps,
                  citations: data.citations,
                },
              ]);
            } else if (currentEvent === "error") {
              setStreamError(data.message ?? "AI triage failed");
            }
          }
        }
      }
    } catch (e) {
      setStreamError((e as Error).message);
    } finally {
      setIsStreaming(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Assistant"
        subtitle="Read-only root-cause triage grounded in your app telemetry"
        badge={
          status ? (
            <Badge tone={status.configured ? "accent" : "neutral"}>
              {status.configured ? `${status.provider} · ${status.model}` : "Not configured"}
            </Badge>
          ) : undefined
        }
      />

      {status && !status.configured ? (
        <div className="card space-y-2 border-pink-200 bg-pink-50/40">
          <h2 className="text-sm font-semibold text-slate-900">AI Assistant is not configured</h2>
          <p className="text-xs leading-relaxed text-muted">
            Set <code className="font-mono text-slate-800">AI_API_KEY</code> (and optional{" "}
            <code className="font-mono text-slate-800">AI_PROVIDER=gemini|groq|openai</code>) in{" "}
            <code className="font-mono text-slate-800">backend/.env</code> to enable root-cause triage. The rest of
            PULSE works normally without a key.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={isStreaming}
                onClick={() => void ask(p)}
                className="btn-ghost text-xs"
              >
                {p}
              </button>
            ))}
          </div>

          <div className="card space-y-4">
            {messages.length === 0 && !isStreaming ? (
              <Empty icon={<SparklesIcon size={20} />} title="Ask PULSE AI">
                Ask about recent errors, slow queries, traces, or runtime health for {current.name}.
              </Empty>
            ) : (
              <div className="space-y-4">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-3.5 text-xs ${
                      m.role === "user"
                        ? "ml-auto max-w-xl bg-pink-50 text-slate-900 border border-pink-200"
                        : "bg-slate-50 text-slate-800 border border-line"
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                    {m.steps && m.steps.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-2">
                        {m.steps.map((s, i) => (
                          <Badge key={i} tone="neutral">
                            {s.node}: {s.detail}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.citations.map((c, i) => (
                          <Badge key={i} tone="accent">
                            {c.source} ({c.summary})
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {isStreaming && (
                  <div className="rounded-lg border border-line bg-slate-50 p-3.5 text-xs">
                    <div className="font-medium text-slate-700">Analyzing telemetry…</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {streamingSteps.map((s, i) => (
                        <Badge key={i} tone="accent">
                          {s.node}: {s.detail}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {streamError && (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {streamError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask(question);
              }}
              className="flex gap-2 border-t border-line pt-3"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about errors, slow queries, traces, or memory..."
                className="input flex-1 text-xs"
                disabled={isStreaming}
              />
              <button type="submit" className="btn-primary text-xs" disabled={isStreaming || !question.trim()}>
                {isStreaming ? "Thinking…" : "Ask"}
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
