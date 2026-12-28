import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DatabaseIcon } from "../components/Icons";
import { Badge, Empty, ErrorBox, NoApp, PageHeader, RangePicker, SkeletonTable, Stat } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ms, num } from "../lib/format";

interface SlowQueryItem {
  _id: string;
  collectionName: string;
  operation: string;
  queryShape: string;
  durationMs: number;
  error?: string;
  timestamp: string;
}

interface GroupedOpItem {
  collectionName: string;
  operation: string;
  queryShape: string;
  count: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  errorCount: number;
  lastSeen: string;
}

interface PoolStats {
  latest: {
    poolActive: number;
    poolAvailable: number;
    poolWaiting: number;
    timestamp: string;
  } | null;
}

export default function DatabaseMonitoring() {
  const { current, range } = useApps();
  const id = current?._id;
  const [minMs, setMinMs] = useState(50);
  const [page, setPage] = useState(1);

  const opsQuery = useQuery({
    queryKey: ["app", id, "db", "operations", range],
    queryFn: () =>
      api<{ items: GroupedOpItem[]; total: number }>(`/apps/${id}/db/operations?range=${range}&limit=25`),
    enabled: !!id,
  });

  const slowQuery = useQuery({
    queryKey: ["app", id, "db", "slow", range, minMs, page],
    queryFn: () =>
      api<{ items: SlowQueryItem[]; total: number; page: number; limit: number }>(
        `/apps/${id}/db/slow?range=${range}&minMs=${minMs}&page=${page}&limit=20`
      ),
    enabled: !!id,
  });

  const poolQuery = useQuery({
    queryKey: ["app", id, "db", "pool", range],
    queryFn: () => api<PoolStats>(`/apps/${id}/db/pool?range=${range}`),
    enabled: !!id,
  });

  if (!current) return <NoApp />;
  if (opsQuery.error) return <ErrorBox error={opsQuery.error} onRetry={() => opsQuery.refetch()} />;
  if (slowQuery.error) return <ErrorBox error={slowQuery.error} onRetry={() => slowQuery.refetch()} />;

  const pool = poolQuery.data?.latest;
  const ops = opsQuery.data?.items ?? [];
  const slow = slowQuery.data?.items ?? [];
  const slowTotal = slowQuery.data?.total ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Database Monitoring"
        subtitle="Query latency, normalized shapes, and connection pool health"
        right={<RangePicker />}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Pool Active" value={pool ? num(pool.poolActive) : "—"} sub="In-use connections" />
        <Stat label="Pool Available" value={pool ? num(pool.poolAvailable) : "—"} sub="Idle connections" />
        <Stat
          label="Pool Waiting"
          value={pool ? num(pool.poolWaiting) : "—"}
          sub="Queued checkout requests"
          tone={pool && pool.poolWaiting > 0 ? "warn" : undefined}
        />
      </div>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Grouped Operations</h2>
            <p className="text-xs text-muted">Normalized query shapes sorted by average latency</p>
          </div>
          <Badge tone="neutral">{ops.length} shapes</Badge>
        </div>

        {opsQuery.isLoading ? (
          <SkeletonTable rows={5} />
        ) : ops.length === 0 ? (
          <Empty
            icon={<DatabaseIcon size={20} />}
            title="No database operations recorded"
          >
            Enable pulse.instrumentMongoose(mongoose) in your service to capture query timings.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-[11px] uppercase text-muted">
                <tr>
                  <th className="py-2 pr-3">Collection</th>
                  <th className="py-2 pr-3">Op</th>
                  <th className="py-2 pr-3">Query Shape</th>
                  <th className="py-2 pr-3 text-right">Count</th>
                  <th className="py-2 pr-3 text-right">Avg</th>
                  <th className="py-2 pr-3 text-right">P95</th>
                  <th className="py-2 pr-3 text-right">Max</th>
                  <th className="py-2 text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ops.map((op) => (
                  <tr key={`${op.collectionName}-${op.operation}-${op.queryShape}`} className="hover:bg-panel2/50">
                    <td className="py-2 pr-3 font-medium text-slate-900">{op.collectionName}</td>
                    <td className="py-2 pr-3">
                      <Badge tone="accent">{op.operation}</Badge>
                    </td>
                    <td className="max-w-xs truncate py-2 pr-3 font-mono text-[11px] text-slate-600" title={op.queryShape}>
                      {op.queryShape}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{num(op.count)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{ms(op.avgMs)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{ms(op.p95Ms)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{ms(op.maxMs)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {op.errorCount > 0 ? <Badge tone="bad">{op.errorCount}</Badge> : "0"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Slow Queries</h2>
            <p className="text-xs text-muted">Individual queries exceeding threshold</p>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            Min duration (ms)
            <select
              value={minMs}
              onChange={(e) => {
                setMinMs(Number(e.target.value));
                setPage(1);
              }}
              className="input w-24 py-1 text-xs"
            >
              <option value={10}>10 ms</option>
              <option value={50}>50 ms</option>
              <option value={100}>100 ms</option>
              <option value={250}>250 ms</option>
              <option value={500}>500 ms</option>
            </select>
          </label>
        </div>

        {slowQuery.isLoading ? (
          <SkeletonTable rows={5} />
        ) : slow.length === 0 ? (
          <Empty
            icon={<DatabaseIcon size={20} />}
            title="No slow queries"
          >
            {`No queries exceeded ${minMs} ms in the selected time range.`}
          </Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line text-[11px] uppercase text-muted">
                  <tr>
                    <th className="py-2 pr-3">Collection</th>
                    <th className="py-2 pr-3">Op</th>
                    <th className="py-2 pr-3">Query Shape</th>
                    <th className="py-2 pr-3 text-right">Duration</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {slow.map((q) => (
                    <tr key={q._id} className="hover:bg-panel2/50">
                      <td className="py-2 pr-3 font-medium text-slate-900">{q.collectionName}</td>
                      <td className="py-2 pr-3">
                        <Badge tone="neutral">{q.operation}</Badge>
                      </td>
                      <td className="max-w-sm truncate py-2 pr-3 font-mono text-[11px] text-slate-600" title={q.queryShape}>
                        {q.queryShape}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-bad">{ms(q.durationMs)}</td>
                      <td className="py-2 text-right text-muted">{new Date(q.timestamp).toLocaleTimeString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {slowTotal > 20 && (
              <div className="flex items-center justify-between pt-2 text-xs text-muted">
                <span>
                  Page {page} of {Math.ceil(slowTotal / 20)}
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
                    disabled={page * 20 >= slowTotal}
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
    </div>
  );
}
