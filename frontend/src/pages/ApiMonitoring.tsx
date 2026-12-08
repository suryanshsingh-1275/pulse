import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import { SearchIcon, ServerIcon, XIcon } from "../components/Icons";
import { Empty, ErrorBox, MethodBadge, NoApp, PageHeader, RangePicker, SkeletonTable, Stat } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ms, num } from "../lib/format";
import type { EndpointStat } from "../lib/types";

type SortKey = "requests" | "avg" | "p50" | "p95" | "p99" | "errorRate";
const METHODS = ["ALL", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function StatusBar({ s2xx, s3xx, s4xx, s5xx, total }: { s2xx: number; s3xx: number; s4xx: number; s5xx: number; total: number }) {
  if (!total) return null;
  const pct = (n: number) => `${(n / total) * 100}%`;
  return (
    <div className="mb-1 flex h-1.5 w-28 overflow-hidden rounded-full bg-bg">
      {s2xx > 0 && <div style={{ width: pct(s2xx) }} className="bg-good" title={`2xx: ${s2xx}`} />}
      {s3xx > 0 && <div style={{ width: pct(s3xx) }} className="bg-accent" title={`3xx: ${s3xx}`} />}
      {s4xx > 0 && <div style={{ width: pct(s4xx) }} className="bg-warn" title={`4xx: ${s4xx}`} />}
      {s5xx > 0 && <div style={{ width: pct(s5xx) }} className="bg-bad" title={`5xx: ${s5xx}`} />}
    </div>
  );
}

export default function ApiMonitoring() {
  const { current, range } = useApps();
  const id = current?._id;
  const [sort, setSort] = useState<SortKey>("requests");
  const [dir, setDir] = useState<"desc" | "asc">("desc");
  const [method, setMethod] = useState<string>("ALL");
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["app", id, "endpoints", range],
    queryFn: () => api<EndpointStat[]>(`/apps/${id}/metrics/endpoints?range=${range}`),
    enabled: !!id,
  });

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data ?? [])
      .filter((r) => (method === "ALL" || r.method.toUpperCase() === method))
      .filter((r) => !q || `${r.method} ${r.path}`.toLowerCase().includes(q))
      .sort((a, b) => (dir === "desc" ? b[sort] - a[sort] : a[sort] - b[sort]));
  }, [data, method, filter, sort, dir]);

  const summary = useMemo(() => {
    const list = data ?? [];
    if (!list.length) return null;
    const slowest = [...list].sort((a, b) => b.p95 - a.p95)[0];
    const noisiest = [...list].sort((a, b) => b.errorRate - a.errorRate)[0];
    return { count: list.length, slowest, noisiest };
  }, [data]);

  if (!current) return <NoApp />;
  if (error) return <ErrorBox error={error} onRetry={() => refetch()} />;

  const toggleSort = (k: SortKey) => {
    if (sort === k) setDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSort(k);
      setDir("desc");
    }
  };

  const SortTh = ({ k, children }: { k: SortKey; children: string }) => (
    <th
      className="th cursor-pointer select-none whitespace-nowrap hover:text-slate-100"
      onClick={() => toggleSort(k)}
    >
      {children} {sort === k ? (dir === "desc" ? "↓" : "↑") : ""}
    </th>
  );

  const hasFilters = method !== "ALL" || filter.trim().length > 0;

  return (
    <>
      <PageHeader
        title="API Monitoring"
        subtitle="Per-endpoint latency percentiles and status distribution (failed = HTTP 5xx)"
        right={<RangePicker />}
      />

      {summary && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Stat label="Active endpoints" value={num(summary.count)} sub={`Last ${range}`} />
          <Stat
            label="Slowest P95"
            value={ms(summary.slowest.p95)}
            sub={<span className="font-mono">{summary.slowest.method} {summary.slowest.path}</span>}
            tone={summary.slowest.p95 > 1000 ? "warn" : undefined}
          />
          <Stat
            label="Highest 5xx rate"
            value={`${summary.noisiest.errorRate}%`}
            sub={<span className="font-mono">{summary.noisiest.method} {summary.noisiest.path}</span>}
            tone={summary.noisiest.errorRate >= 5 ? "bad" : summary.noisiest.errorRate >= 1 ? "warn" : "good"}
          />
        </div>
      )}

      <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <SearchIcon size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            className="input pr-8 pl-8"
            placeholder="Filter by route or method…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && (
            <button
              type="button"
              aria-label="Clear route filter"
              onClick={() => setFilter("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-slate-100 cursor-pointer"
            >
              <XIcon size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by HTTP method">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition cursor-pointer ${
                method === m
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-panel text-muted hover:border-line2 hover:text-slate-100"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <SkeletonTable rows={6} cols={8} />
      ) : !rows.length ? (
        <Empty
          icon={<ServerIcon size={18} />}
          title={hasFilters ? "No matching endpoints" : "No endpoint traffic in this range"}
          action={
            hasFilters && (
              <button
                type="button"
                className="btn text-xs"
                onClick={() => {
                  setFilter("");
                  setMethod("ALL");
                }}
              >
                Clear filters
              </button>
            )
          }
        >
          {hasFilters
            ? "Try broadening your route filter or selecting a different HTTP method."
            : "Send HTTP traffic through the SDK to see route-level latency percentiles and status breakdowns."}
        </Empty>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead className="border-b border-line bg-panel2/40">
              <tr>
                <th className="th">Endpoint</th>
                <SortTh k="requests">Requests</SortTh>
                <SortTh k="avg">Avg</SortTh>
                <SortTh k="p50">P50</SortTh>
                <SortTh k="p95">P95</SortTh>
                <SortTh k="p99">P99</SortTh>
                <SortTh k="errorRate">Error %</SortTh>
                <th className="th">Status breakdown</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const rowKey = `${r.method}:${r.path}`;
                const isOpen = expanded === rowKey;
                return (
                  <Fragment key={rowKey}>
                    <tr
                      onClick={() => setExpanded(isOpen ? null : rowKey)}
                      className={`cursor-pointer border-b border-line/60 last:border-0 transition hover:bg-panel2/70 ${
                        isOpen ? "bg-panel2/50" : ""
                      }`}
                    >
                      <td className="td font-mono text-xs">
                        <div className="flex items-center gap-2.5">
                          <MethodBadge method={r.method} />
                          <span className="text-slate-100">{r.path}</span>
                        </div>
                      </td>
                      <td className="td num">{num(r.requests)}</td>
                      <td className="td num">{ms(r.avg)}</td>
                      <td className="td num text-muted">{ms(r.p50)}</td>
                      <td className={`td num ${r.p95 > 1000 ? "text-warn" : ""}`}>{ms(r.p95)}</td>
                      <td className={`td num ${r.p99 > 2000 ? "text-bad" : "text-muted"}`}>{ms(r.p99)}</td>
                      <td className={`td num font-medium ${r.errorRate >= 5 ? "text-bad" : r.errorRate >= 1 ? "text-warn" : "text-good"}`}>
                        {r.errorRate}%
                      </td>
                      <td className="td">
                        <StatusBar s2xx={r.s2xx} s3xx={r.s3xx} s4xx={r.s4xx} s5xx={r.s5xx} total={r.requests} />
                        <div className="num font-mono text-[11px] text-muted">
                          <span className="text-good">{r.s2xx}</span> / {r.s3xx} /{" "}
                          <span className={r.s4xx ? "text-warn" : ""}>{r.s4xx}</span> /{" "}
                          <span className={r.s5xx ? "text-bad" : ""}>{r.s5xx}</span>
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-line/60 bg-bg/60">
                        <td colSpan={8} className="px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center gap-6">
                            <div>
                              <span className="text-muted">OK (non-5xx): </span>
                              <span className="num font-mono text-good">{num(r.success)}</span>
                            </div>
                            <div>
                              <span className="text-muted">Failed (5xx): </span>
                              <span className={`num font-mono ${r.failed ? "text-bad" : "text-slate-300"}`}>{num(r.failed)}</span>
                            </div>
                            <div>
                              <span className="text-muted">Latency spread: </span>
                              <span className="num font-mono text-slate-200">
                                P50 {ms(r.p50)} · Avg {ms(r.avg)} · P95 {ms(r.p95)} · P99 {ms(r.p99)}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
