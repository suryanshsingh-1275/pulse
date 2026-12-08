import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { BellIcon, PlusIcon, TrashIcon } from "../components/Icons";
import { Badge, ConfirmModal, Empty, ErrorBox, NoApp, PageHeader, SkeletonCard, type Tone } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ago, timeLabel } from "../lib/format";
import { useToast } from "../lib/toast";
import type { AlertEvent, AlertRule } from "../lib/types";

const METRIC_LABEL: Record<AlertRule["metric"], string> = {
  errorRate: "Error rate (%)",
  avgLatency: "Avg latency (ms)",
  p95Latency: "P95 latency (ms)",
};

const SEVERITY_TONE: Record<string, Tone> = {
  critical: "bad",
  warning: "warn",
  info: "accent",
};

const PRESETS: {
  label: string;
  name: string;
  metric: AlertRule["metric"];
  threshold: number;
  windowMinutes: number;
  severity: AlertRule["severity"];
}[] = [
  { label: "Error rate > 5%", name: "High 5xx error rate", metric: "errorRate", threshold: 5, windowMinutes: 5, severity: "critical" },
  { label: "P95 > 1000ms", name: "Slow P95 tail latency", metric: "p95Latency", threshold: 1000, windowMinutes: 5, severity: "warning" },
  { label: "Avg latency > 400ms", name: "Elevated avg latency", metric: "avgLatency", threshold: 400, windowMinutes: 10, severity: "info" },
];

export default function Alerts() {
  const { current } = useApps();
  const id = current?._id;
  const qc = useQueryClient();
  const { notify } = useToast();
  const refresh = () => qc.invalidateQueries({ queryKey: ["app", id, "alerts"] });

  const [form, setForm] = useState<{
    name: string;
    metric: AlertRule["metric"];
    threshold: number;
    windowMinutes: number;
    severity: AlertRule["severity"];
  }>({
    name: "",
    metric: "errorRate",
    threshold: 5,
    windowMinutes: 5,
    severity: "warning",
  });
  const [pendingDelete, setPendingDelete] = useState<AlertRule | null>(null);

  const rules = useQuery({
    queryKey: ["app", id, "alerts", "rules"],
    queryFn: () => api<AlertRule[]>(`/apps/${id}/alerts/rules`),
    enabled: !!id,
  });
  const history = useQuery({
    queryKey: ["app", id, "alerts", "history"],
    queryFn: () => api<AlertEvent[]>(`/apps/${id}/alerts/history`),
    enabled: !!id,
  });

  const create = useMutation({
    mutationFn: () => api(`/apps/${id}/alerts/rules`, { method: "POST", body: form }),
    onSuccess: () => {
      refresh();
      notify({ title: "Alert rule created", message: `${form.name} is now active.`, tone: "good" });
      setForm({ ...form, name: "" });
    },
  });

  const toggle = useMutation({
    mutationFn: (r: AlertRule) =>
      api(`/apps/${id}/alerts/rules/${r._id}`, { method: "PATCH", body: { enabled: !r.enabled } }),
    onSuccess: (_d, r) => {
      refresh();
      notify({ title: r.enabled ? "Rule paused" : "Rule enabled", message: r.name, tone: "accent" });
    },
  });

  const remove = useMutation({
    mutationFn: (r: AlertRule) => api(`/apps/${id}/alerts/rules/${r._id}`, { method: "DELETE" }),
    onSuccess: (_d, r) => {
      refresh();
      setPendingDelete(null);
      notify({ title: "Alert rule deleted", message: r.name, tone: "accent" });
    },
  });

  if (!current) return <NoApp />;
  if (rules.error) return <ErrorBox error={rules.error} onRetry={() => rules.refetch()} />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <>
      <PageHeader
        title="Alerts"
        subtitle="Evaluated every 30s with a Redis distributed lock (requires at least 5 requests in window)"
      />

      <form onSubmit={submit} className="card mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-slate-200">Create alert rule</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted">Presets:</span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() =>
                  setForm({
                    name: p.name,
                    metric: p.metric,
                    threshold: p.threshold,
                    windowMinutes: p.windowMinutes,
                    severity: p.severity,
                  })
                }
                className="rounded border border-line bg-bg px-2 py-0.5 text-[11px] text-muted transition hover:border-accent/60 hover:text-slate-100 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid items-end gap-3 md:grid-cols-6">
          <div className="md:col-span-2">
            <label htmlFor="alert-name" className="label">Rule name</label>
            <input
              id="alert-name"
              className="input"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="High error rate"
            />
          </div>
          <div>
            <label htmlFor="alert-metric" className="label">Metric</label>
            <select
              id="alert-metric"
              className="input"
              value={form.metric}
              onChange={(e) => setForm({ ...form, metric: e.target.value as AlertRule["metric"] })}
            >
              {Object.entries(METRIC_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="alert-threshold" className="label">
              Threshold &gt; {form.metric === "errorRate" ? "(%)" : "(ms)"}
            </label>
            <input
              id="alert-threshold"
              className="input num"
              type="number"
              min={0.01}
              step="any"
              required
              value={form.threshold}
              onChange={(e) => setForm({ ...form, threshold: Number(e.target.value) })}
            />
          </div>
          <div>
            <label htmlFor="alert-window" className="label">Window (min)</label>
            <input
              id="alert-window"
              className="input num"
              type="number"
              min={1}
              max={1440}
              required
              value={form.windowMinutes}
              onChange={(e) => setForm({ ...form, windowMinutes: Number(e.target.value) })}
            />
          </div>
          <div>
            <label htmlFor="alert-severity" className="label">Severity</label>
            <select
              id="alert-severity"
              className="input"
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value as AlertRule["severity"] })}
            >
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-bad">{create.error ? (create.error as Error).message : ""}</div>
          <button className="btn-primary" disabled={create.isPending || form.name.trim().length < 2}>
            <PlusIcon size={14} />
            {create.isPending ? "Creating…" : "Add rule"}
          </button>
        </div>
      </form>

      <div className="grid gap-4 xl:grid-cols-2">
        <div>
          <h3 className="mb-2.5 text-sm font-medium text-slate-200">Configured rules</h3>
          {rules.isLoading ? (
            <div className="space-y-2">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
          ) : !rules.data?.length ? (
            <Empty icon={<BellIcon size={18} />} title="No alert rules yet">
              Use a preset above or define a custom threshold to receive real-time alerts.
            </Empty>
          ) : (
            <div className="space-y-2">
              {rules.data.map((r) => (
                <div
                  key={r._id}
                  className={`card flex flex-wrap items-center justify-between gap-3 ${
                    !r.enabled ? "opacity-60" : r.state === "firing" ? "border-bad/50" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-100">{r.name}</span>
                      <Badge tone={r.state === "firing" ? "bad" : "good"}>
                        {r.state === "firing" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-bad" />}
                        {r.state}
                      </Badge>
                      <Badge tone={SEVERITY_TONE[r.severity] ?? "neutral"}>{r.severity}</Badge>
                      {!r.enabled && <Badge tone="neutral">disabled</Badge>}
                    </div>
                    <div className="num mt-1 text-xs text-muted">
                      {METRIC_LABEL[r.metric]} &gt; {r.threshold}
                      {r.metric === "errorRate" ? "%" : "ms"} over {r.windowMinutes}m window
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className="btn text-xs"
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate(r)}
                    >
                      {r.enabled ? "Pause" : "Enable"}
                    </button>
                    <button
                      type="button"
                      className="btn-danger px-2.5 text-xs"
                      aria-label={`Delete ${r.name}`}
                      onClick={() => setPendingDelete(r)}
                    >
                      <TrashIcon size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-2.5 text-sm font-medium text-slate-200">Transition history</h3>
          {history.isLoading ? (
            <div className="space-y-2">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </div>
          ) : !history.data?.length ? (
            <Empty icon={<BellIcon size={18} />} title="No alert transitions yet">
              Firing and resolved notifications appear here automatically and stream live via Socket.IO.
            </Empty>
          ) : (
            <ul className="space-y-2">
              {history.data.map((e) => (
                <li key={e._id} className="card flex items-start gap-2.5 text-sm">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.state === "firing" ? "bg-bad" : "bg-good"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-slate-200">{e.message}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <Badge tone={e.state === "firing" ? "bad" : "good"}>{e.state}</Badge>
                      <Badge tone={SEVERITY_TONE[e.severity] ?? "neutral"}>{e.severity}</Badge>
                      <span title={timeLabel(e.createdAt, true)}>{ago(e.createdAt)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ConfirmModal
        open={!!pendingDelete}
        title="Delete alert rule"
        description={`Delete "${pendingDelete?.name}"? Future threshold breaches will no longer trigger events for this rule.`}
        confirmLabel="Delete rule"
        danger
        busy={remove.isPending}
        onConfirm={() => pendingDelete && remove.mutate(pendingDelete)}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
