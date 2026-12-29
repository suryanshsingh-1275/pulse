import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"" | "ok" | "error">((searchParams.get("status") as "" | "ok" | "error") || "");
  const [minMs, setMinMs] = useState(0);
  const [search, setSearch] = useState("");
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(searchParams.get("traceId"));

  const listQuery = useQuery({
    queryKey: ["app", id, "traces", range, page, statusFilter, minMs, search],
    queryFn: () => {
      const params = new URLSearchParams({ range, page: String(page), limit: "20" });
      if (statusFilter) params.set("status", statusFilter);
      if (minMs > 0) params.set("minMs", String(minMs));
      if (search.trim()) params.set("search", search.trim());
      return api<{ items: TraceSummary[]; total: number }>(`/apps/${id}/traces?${params.toString()}`);
    },
    enabled: !!id,
  });

  const detailQuery = useQuery({
    queryKey: ["app", id, "trace", selectedTraceId],
    queryFn: () =>
      api<{
        traceId: string;
        spans: SpanItem[];
        errors: { _id: string; type: string; message: string; fingerprint: string; timestamp: string }[];
        logs: { _id: string; level: string; message: string; timestamp: string }[];
      }>(`/apps/${id}/traces/${selectedTraceId}`),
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Recent Traces</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter endpoint..."
              aria-label="Filter endpoint"
              className="input w-40 py-1 text-xs"
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "" | "ok" | "error");
                setPage(1);
              }}
              aria-label="Filter status"
              className="input w-28 py-1 text-xs"
            >
              <option value="">All status</option>
              <option value="ok">OK</option>
              <option value="error">Error</option>
            </select>
            <select
              value={minMs}
              onChange={(e) => {
                setMinMs(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Minimum duration"
              className="input w-28 py-1 text-xs"
            >
              <option value={0}>Any duration</option>
              <option value={50}>&ge; 50 ms</option>
              <option value={200}>&ge; 200 ms</option>
              <option value={500}>&ge; 500 ms</option>
            </select>
            <Badge tone="neutral">{total} traces</Badge>
          </div>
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

          {(detailQuery.data?.errors?.length ?? 0) > 0 && (
            <div className="space-y-2 border-t border-line pt-3">
              <h3 className="text-xs font-semibold text-slate-900">Linked Errors ({detailQuery.data!.errors.length})</h3>
              <div className="space-y-1.5">
                {detailQuery.data!.errors.map((err) => (
                  <div key={err._id} className="flex items-center justify-between rounded border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs">
                    <div className="truncate">
                      <span className="font-semibold text-red-700">{err.type}:</span>{" "}
                      <span className="text-slate-800">{err.message}</span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[11px] text-muted">{err.fingerprint.slice(0, 8)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(detailQuery.data?.logs?.length ?? 0) > 0 && (
            <div className="space-y-2 border-t border-line pt-3">
              <h3 className="text-xs font-semibold text-slate-900">Linked Logs ({detailQuery.data!.logs.length})</h3>
              <div className="max-h-48 space-y-1 overflow-y-auto font-mono text-[11px]">
                {detailQuery.data!.logs.map((log) => (
                  <div key={log._id} className="flex gap-2 rounded bg-slate-50 px-2 py-1">
                    <span className="uppercase text-muted">{log.level}</span>
                    <span className="text-slate-800">{log.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
