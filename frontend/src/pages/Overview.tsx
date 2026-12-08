import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartTooltip } from "../components/ChartTooltip";
import { ActivityIcon, ArrowUpRightIcon, BellIcon, RefreshIcon } from "../components/Icons";
import { Badge, chartTheme, EnvBadge, ErrorBox, NoApp, PageHeader, RangePicker, Stat } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ago, ms, num, timeLabel } from "../lib/format";
import type { AlertEvent, Overview as OverviewT, SeriesPoint } from "../lib/types";

export default function Overview() {
  const { current, range } = useApps();
  const id = current?._id;

  const overview = useQuery({
    queryKey: ["app", id, "overview", range],
    queryFn: () => api<OverviewT>(`/apps/${id}/metrics/overview?range=${range}`),
    enabled: !!id,
  });
  const series = useQuery({
    queryKey: ["app", id, "timeseries", range],
    queryFn: () => api<SeriesPoint[]>(`/apps/${id}/metrics/timeseries?range=${range}`),
    enabled: !!id,
  });
  const incidents = useQuery({
    queryKey: ["app", id, "alerts", "history"],
    queryFn: () => api<AlertEvent[]>(`/apps/${id}/alerts/history`),
    enabled: !!id,
  });

  if (!current) return <NoApp />;
  if (overview.error) return <ErrorBox error={overview.error} onRetry={() => overview.refetch()} />;

  const o = overview.data;
  const long = range === "24h" || range === "7d";
  const data = (series.data ?? []).map((p) => ({ ...p, label: timeLabel(p.t, long) }));
  const healthTone =
    o?.health === "healthy" ? "good" : o?.health === "degraded" ? "warn" : o?.health === "critical" ? "bad" : undefined;

  const refetchAll = () => {
    void overview.refetch();
    void series.refetch();
    void incidents.refetch();
  };

  const refreshing = overview.isFetching || series.isFetching;

  return (
    <>
      <PageHeader
        title={current.name}
        subtitle="Real-time service throughput, tail latency, and incident feed"
        badge={<EnvBadge env={current.environment} />}
        right={
          <>
            <button
              type="button"
              className="btn"
              onClick={refetchAll}
              disabled={refreshing}
              title="Refresh metrics"
            >
              <RefreshIcon size={14} className={refreshing ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <RangePicker />
          </>
        }
      />

      {o?.health === "no-data" && (
        <div className="card mb-4 flex flex-col justify-between gap-3 border-accent/30 bg-accent/5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <ActivityIcon size={16} className="mt-0.5 shrink-0 text-accent" />
            <div>
              <div className="text-sm font-medium text-slate-200">No telemetry recorded in the last {range}</div>
              <p className="mt-0.5 text-xs text-muted">
                Install <code className="font-mono text-slate-300">pulse-monitor</code> in your backend or pick a wider time range.
              </p>
            </div>
          </div>
          <Link to="/app/applications" className="btn shrink-0 text-xs">
            View SDK Setup <ArrowUpRightIcon size={13} />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Health status"
          value={o ? o.health : "—"}
          sub={o?.health === "healthy" ? "Error rate < 1%" : o?.health === "degraded" ? "Error rate 1% – 5%" : o?.health === "critical" ? "Error rate ≥ 5%" : "Awaiting traffic"}
          tone={healthTone}
          loading={overview.isLoading}
        />
        <Stat
          label="Total requests"
          value={o ? num(o.total) : "—"}
          sub={`Window: last ${range}`}
          loading={overview.isLoading}
        />
        <Stat
          label="Throughput"
          value={o ? `${o.rpm} rpm` : "—"}
          sub="Requests per minute"
          loading={overview.isLoading}
        />
        <Stat
          label="Error rate (5xx)"
          value={o ? `${o.errorRate}%` : "—"}
          sub="Server failures only"
          tone={o && o.errorRate >= 5 ? "bad" : o && o.errorRate >= 1 ? "warn" : undefined}
          loading={overview.isLoading}
        />
        <Stat label="Avg latency" value={o ? ms(o.avgLatency) : "—"} loading={overview.isLoading} />
        <Stat label="P50 median" value={o ? ms(o.p50) : "—"} loading={overview.isLoading} />
        <Stat label="P95 latency" value={o ? ms(o.p95) : "—"} tone={o && o.p95 > 1000 ? "warn" : undefined} loading={overview.isLoading} />
        <Stat label="P99 tail" value={o ? ms(o.p99) : "—"} tone={o && o.p99 > 2000 ? "bad" : undefined} loading={overview.isLoading} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-200">Request volume</h3>
            <span className="text-[11px] text-muted">req / bucket</span>
          </div>
          {series.isLoading ? (
            <div className="skeleton h-[240px] w-full" />
          ) : !data.length ? (
            <div className="flex h-[240px] items-center justify-center text-xs text-muted">No time-series points in range.</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={data}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="label" stroke={chartTheme.axis} fontSize={11} tickLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} width={44} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip long={long} formatValue={(v) => num(v)} />} />
                <Area type="monotone" dataKey="requests" name="Requests" stroke="#4f9dff" strokeWidth={1.75} fill="#4f9dff1c" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-slate-200">Latency (ms)</h3>
            <div className="flex items-center gap-3 text-[11px] text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-good" /> Avg</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warn" /> P95</span>
            </div>
          </div>
          {series.isLoading ? (
            <div className="skeleton h-[240px] w-full" />
          ) : !data.length ? (
            <div className="flex h-[240px] items-center justify-center text-xs text-muted">No latency samples in range.</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="label" stroke={chartTheme.axis} fontSize={11} tickLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} width={48} tickLine={false} axisLine={false} tickFormatter={(v) => ms(Number(v))} />
                <Tooltip content={<ChartTooltip long={long} formatValue={(v) => ms(v)} />} />
                <Line type="monotone" dataKey="avg" name="Avg" stroke="#34d399" strokeWidth={1.75} dot={false} />
                <Line type="monotone" dataKey="p95" name="P95" stroke="#fbbf24" strokeWidth={1.75} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-200">Failed requests (5xx)</h3>
            <span className="text-[11px] text-muted">server errors</span>
          </div>
          {series.isLoading ? (
            <div className="skeleton h-[210px] w-full" />
          ) : !data.length ? (
            <div className="flex h-[210px] items-center justify-center text-xs text-muted">No failed requests in range.</div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={data}>
                <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                <XAxis dataKey="label" stroke={chartTheme.axis} fontSize={11} tickLine={false} />
                <YAxis stroke={chartTheme.axis} fontSize={11} width={40} allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip long={long} formatValue={(v) => num(v)} />} />
                <Bar dataKey="errors" name="5xx Errors" fill="#f87171" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card flex flex-col justify-between">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-medium text-slate-200">
                <BellIcon size={14} className="text-muted" /> Recent incidents
              </h3>
              <Link to="/app/alerts" className="text-xs text-accent hover:underline">
                Manage rules
              </Link>
            </div>
            {incidents.isLoading ? (
              <div className="space-y-2">
                <div className="skeleton h-10 w-full" />
                <div className="skeleton h-10 w-full" />
              </div>
            ) : !incidents.data?.length ? (
              <div className="flex h-[170px] items-center justify-center text-xs text-muted">
                No alert transitions recorded yet.
              </div>
            ) : (
              <ul className="divide-y divide-line/60">
                {incidents.data.slice(0, 5).map((e) => (
                  <li key={e._id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.state === "firing" ? "bg-bad" : "bg-good"}`} />
                      <div className="min-w-0">
                        <div className="truncate text-sm text-slate-200">{e.message}</div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                          <Badge tone={e.state === "firing" ? "bad" : "good"}>{e.state}</Badge>
                          <span>{e.severity}</span>
                          <span>· {ago(e.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
