import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CpuIcon } from "../components/Icons";
import { Badge, Empty, ErrorBox, NoApp, PageHeader, RangePicker, SkeletonCard, Stat } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ms, num } from "../lib/format";

interface RuntimePoint {
  timestamp: string;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  cpuPercent: number;
  cpuLoad1m: number;
  eventLoopLagP50Ms: number;
  eventLoopLagP95Ms: number;
  eventLoopLagP99Ms: number;
  activeHandles: number;
}

interface RuntimeData {
  latest: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    cpuPercent?: number;
    eventLoopLagP95Ms?: number;
    activeHandles?: number;
  } | null;
  series: RuntimePoint[];
}

interface QueueData {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  concurrency: number;
  maxQueueDepth: number;
  saturationPercent: number;
}

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const mb = (bytes?: number) => (bytes == null ? "—" : `${(bytes / 1048576).toFixed(1)} MB`);

export default function Infrastructure() {
  const { current, range } = useApps();
  const id = current?._id;

  const runtimeQuery = useQuery({
    queryKey: ["app", id, "infra", "runtime", range],
    queryFn: () => api<RuntimeData>(`/apps/${id}/infra/runtime?range=${range}`),
    enabled: !!id,
  });

  const queueQuery = useQuery({
    queryKey: ["app", id, "infra", "queues"],
    queryFn: () => api<QueueData>(`/apps/${id}/infra/queues`),
    enabled: !!id,
    refetchInterval: 15_000,
  });

  if (!current) return <NoApp />;
  if (runtimeQuery.error) return <ErrorBox error={runtimeQuery.error} onRetry={() => runtimeQuery.refetch()} />;

  const latest = runtimeQuery.data?.latest;
  const series = runtimeQuery.data?.series ?? [];
  const q = queueQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Infrastructure"
        subtitle="Node.js runtime memory, CPU, event-loop lag, and BullMQ worker saturation"
        right={<RangePicker />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="RSS Memory" value={mb(latest?.rssBytes)} sub="Resident set size" />
        <Stat label="Heap Used" value={mb(latest?.heapUsedBytes)} sub={`of ${mb(latest?.heapTotalBytes)}`} />
        <Stat
          label="CPU Usage"
          value={latest?.cpuPercent != null ? `${latest.cpuPercent.toFixed(1)}%` : "—"}
          sub="Process CPU"
        />
        <Stat
          label="Event-Loop P95"
          value={latest?.eventLoopLagP95Ms != null ? ms(latest.eventLoopLagP95Ms) : "—"}
          sub="Loop delay"
          tone={latest?.eventLoopLagP95Ms && latest.eventLoopLagP95Ms > 100 ? "warn" : undefined}
        />
        <Stat
          label="Active Handles"
          value={latest?.activeHandles != null ? num(latest.activeHandles) : "—"}
          sub="Open sockets/timers"
        />
      </div>

      {runtimeQuery.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonCard lines={6} />
          <SkeletonCard lines={6} />
        </div>
      ) : series.length === 0 ? (
        <Empty icon={<CpuIcon size={20} />} title="No runtime metrics yet">
          Runtime sampling is enabled by default in pulse-monitor SDK and flushes every 10 seconds.
        </Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Memory Usage (MB)</h2>
              <Badge tone="neutral">RSS &amp; Heap</Badge>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="timestamp" tickFormatter={fmtTime} tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => fmtTime(String(v))} />
                  <Area type="monotone" dataKey="rssMb" name="RSS (MB)" stroke="#ec4899" fill="#fbcfe8" fillOpacity={0.4} />
                  <Area type="monotone" dataKey="heapUsedMb" name="Heap Used (MB)" stroke="#6366f1" fill="#c7d2fe" fillOpacity={0.4} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Event-Loop Lag (ms)</h2>
              <Badge tone="accent">P50 / P95 / P99</Badge>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="timestamp" tickFormatter={fmtTime} tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip labelFormatter={(v) => fmtTime(String(v))} />
                  <Line type="monotone" dataKey="eventLoopLagP50Ms" name="P50 (ms)" stroke="#10b981" dot={false} />
                  <Line type="monotone" dataKey="eventLoopLagP95Ms" name="P95 (ms)" stroke="#ec4899" dot={false} />
                  <Line type="monotone" dataKey="eventLoopLagP99Ms" name="P99 (ms)" stroke="#ef4444" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">BullMQ Telemetry Queue</h2>
            <p className="text-xs text-muted">Ingestion queue depth and worker saturation</p>
          </div>
          {q && (
            <Badge tone={q.saturationPercent > 80 ? "bad" : q.saturationPercent > 50 ? "warn" : "good"}>
              {q.saturationPercent}% saturated
            </Badge>
          )}
        </div>
        {q ? (
          <div className="grid gap-3 sm:grid-cols-5">
            <Stat label="Waiting" value={num(q.waiting)} sub={`Max ${num(q.maxQueueDepth)}`} />
            <Stat label="Active" value={num(q.active)} sub={`Concurrency ${q.concurrency}`} />
            <Stat label="Delayed" value={num(q.delayed)} />
            <Stat label="Completed" value={num(q.completed)} />
            <Stat label="Failed" value={num(q.failed)} tone={q.failed > 0 ? "bad" : undefined} />
          </div>
        ) : (
          <p className="text-xs text-muted">Loading queue metrics…</p>
        )}
      </section>
    </div>
  );
}
