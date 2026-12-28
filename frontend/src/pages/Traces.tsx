import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { GitBranchIcon } from "../components/Icons";
import { Badge, Empty, ErrorBox, NoApp, PageHeader, RangePicker, SkeletonTable } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ms } from "../lib/format";

interface TraceSummary {
  traceId: string;
  rootName: string;
  startTime: string;
  durationMs: number;
  spanCount: number;
  status: "ok" | "error";
}

interface SpanItem {
  _id: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: "server" | "client" | "db" | "queue" | "internal";
  status: "ok" | "error";
  durationMs: number;
  startTime: string;
}

const KIND_COLOR: Record<SpanItem["kind"], string> = {
  server: "bg-pink-500",
  client: "bg-indigo-500",
  db: "bg-amber-500",
  queue: "bg-emerald-500",
  internal: "bg-slate-400",
};

export default function Traces() {
  const { current, range } = useApps();
  const id = current?._id;
  const [page, setPage] = useState(1);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["app", id, "traces", range, page],
    queryFn: () =>
      api<{ items: TraceSummary[]; total: number }>(`/apps/${id}/traces?range=${range}&page=${page}&limit=20`),
    enabled: !!id,
  });

  const detailQuery = useQuery({
    queryKey: ["app", id, "trace", selectedTraceId],
    queryFn: () => api<{ traceId: string; spans: SpanItem[] }>(`/apps/${id}/traces/${selectedTraceId}`),
    enabled: !!id && !!selectedTraceId,
  });

  if (!current) return <NoApp />;
  if (listQuery.error) return <ErrorBox error={listQuery.error} onRetry={() => listQuery.refetch()} />;

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const spans = detailQuery.data?.spans ?? [];

  const traceStart = spans.length ? Math.min(...spans.map((s) => new Date(s.startTime).getTime())) : 0;
  const traceEnd = spans.length
    ? Math.max(...spans.map((s) => new Date(s.startTime).getTime() + s.durationMs))
    : 1;
  const totalDuration = Math.max(1, traceEnd - traceStart);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Distributed Tracing"
        subtitle="End-to-end request waterfalls across services, databases, and queues"
        right={<RangePicker />}
      />

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent Traces</h2>
          <Badge tone="neutral">{total} traces</Badge>
        </div>

        {listQuery.isLoading ? (
          <SkeletonTable rows={5} />
        ) : items.length === 0 ? (
          <Empty icon={<GitBranchIcon size={20} />} title="No traces recorded">
            Use pulse.middleware() and pulse.instrumentFetch() to capture distributed traces.
          </Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line text-[11px] uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-3">Root Operation</th>
                    <th className="py-2 pr-3">Trace ID</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Spans</th>
                    <th className="py-2 pr-3 text-right">Duration</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((t) => (
                    <tr
                      key={t.traceId}
                      onClick={() => setSelectedTraceId(t.traceId)}
                      className={`cursor-pointer hover:bg-panel2/60 ${
                        selectedTraceId === t.traceId ? "bg-pink-50/70" : ""
                      }`}
                    >
                      <td className="py-2 pr-3 font-medium text-slate-900">{t.rootName}</td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-muted">{t.traceId.slice(0, 16)}…</td>
                      <td className="py-2 pr-3">
                        <Badge tone={t.status === "error" ? "bad" : "good"}>{t.status}</Badge>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{t.spanCount}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{ms(t.durationMs)}</td>
                      <td className="py-2 text-right text-muted">{new Date(t.startTime).toLocaleTimeString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {total > 20 && (
              <div className="flex items-center justify-between pt-2 text-xs text-muted">
                <span>
                  Page {page} of {Math.ceil(total / 20)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-ghost px-2 py-1 text-xs"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2 py-1 text-xs"
                    disabled={page * 20 >= total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {selectedTraceId && (
        <section className="card space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Trace Waterfall</h2>
              <p className="font-mono text-xs text-muted">{selectedTraceId}</p>
            </div>
            <button type="button" className="btn-ghost text-xs" onClick={() => setSelectedTraceId(null)}>
              Close
            </button>
          </div>

          {detailQuery.isLoading ? (
            <SkeletonTable rows={4} />
          ) : detailQuery.error ? (
            <ErrorBox error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
          ) : (
            <div className="space-y-2">
              {spans.map((span) => {
                const offsetMs = Math.max(0, new Date(span.startTime).getTime() - traceStart);
                const leftPct = Math.min(98, (offsetMs / totalDuration) * 100);
                const widthPct = Math.max(1.5, Math.min(100 - leftPct, (span.durationMs / totalDuration) * 100));
                return (
                  <div key={span.spanId} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <div className="col-span-4 flex items-center gap-2 truncate">
                      <Badge tone={span.status === "error" ? "bad" : "neutral"}>{span.kind}</Badge>
                      <span className="truncate font-medium text-slate-800" title={span.name}>
                        {span.name}
                      </span>
                    </div>
                    <div className="col-span-6 relative h-5 rounded bg-slate-100">
                      <div
                        className={`absolute top-1 h-3 rounded ${
                          span.status === "error" ? "bg-red-500" : KIND_COLOR[span.kind]
                        }`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        title={`${span.name} (${ms(span.durationMs)})`}
                      />
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-muted">
                      {ms(span.durationMs)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
