import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "../components/ChartTooltip";
import { AlertTriangleIcon, CheckIcon, SearchIcon, XIcon } from "../components/Icons";
import { Badge, chartTheme, CopyButton, Empty, ErrorBox, MethodBadge, NoApp, PageHeader, SkeletonCard, type Tone } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ago, num, timeLabel } from "../lib/format";
import { useToast } from "../lib/toast";
import type { ErrorDetail, ErrorGroup } from "../lib/types";

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "ignored", label: "Ignored" },
] as const;

const STATUS_TONE: Record<ErrorGroup["status"], Tone> = {
  open: "bad",
  resolved: "good",
  ignored: "neutral",
};

function StackTrace({ stack }: { stack?: string }) {
  if (!stack) {
    return <div className="rounded-md border border-line bg-bg p-3 font-mono text-xs text-muted">No stack trace captured.</div>;
  }
  const lines = stack.split("\n");
  return (
    <pre className="max-h-72 overflow-auto rounded-md border border-line bg-bg p-3 font-mono text-xs leading-relaxed">
      {lines.map((line, i) => {
        const isLib = line.includes("node_modules") || line.includes("node:internal");
        const isHeading = i === 0;
        return (
          <div
            key={i}
            className={
              isHeading
                ? "font-semibold text-bad"
                : isLib
                  ? "text-muted/60"
                  : "text-slate-200"
            }
          >
            {line}
          </div>
        );
      })}
    </pre>
  );
}

export default function Errors() {
  const { current } = useApps();
  const id = current?._id;
  const qc = useQueryClient();
  const { notify } = useToast();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ["app", id, "errors", status, q],
    queryFn: () =>
      api<ErrorGroup[]>(`/apps/${id}/errors?${new URLSearchParams({ ...(status && { status }), ...(q && { q }) })}`),
    enabled: !!id,
  });

  const detail = useQuery({
    queryKey: ["app", id, "errors", "detail", selected],
    queryFn: () => api<ErrorDetail>(`/apps/${id}/errors/${selected}`),
    enabled: !!id && !!selected,
  });

  const setGroupStatus = useMutation({
    mutationFn: (s: ErrorGroup["status"]) =>
      api(`/apps/${id}/errors/${selected}`, { method: "PATCH", body: { status: s } }),
    onSuccess: (_data, nextStatus) => {
      qc.invalidateQueries({ queryKey: ["app", id, "errors"] });
      notify({
        title: `Error marked ${nextStatus}`,
        tone: nextStatus === "resolved" ? "good" : "accent",
      });
    },
  });

  if (!current) return <NoApp />;
  if (list.error) return <ErrorBox error={list.error} onRetry={() => list.refetch()} />;

  const activeGroup = detail.data?.group;
  const latestStack = detail.data?.recent[0]?.stack;

  return (
    <>
      <PageHeader
        title="Error Tracking"
        subtitle="Exceptions fingerprinted by error type and top stack frame (resolved errors reopen on regression)"
      />

      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <SearchIcon size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            className="input pr-8 pl-8"
            placeholder="Search error type, message, or path…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQ("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-slate-100 cursor-pointer"
            >
              <XIcon size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by error status">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value || "all"}
              type="button"
              onClick={() => setStatus(f.value)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                status === f.value
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-panel text-muted hover:border-line2 hover:text-slate-100"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1.1fr]">
        <div className="space-y-2">
          {list.isLoading ? (
            <>
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
              <SkeletonCard lines={2} />
            </>
          ) : !list.data?.length ? (
            <Empty
              icon={<AlertTriangleIcon size={18} />}
              title={q || status ? "No matching error groups" : "No errors captured"}
              action={
                (q || status) && (
                  <button
                    type="button"
                    className="btn text-xs"
                    onClick={() => {
                      setQ("");
                      setStatus("");
                    }}
                  >
                    Clear filters
                  </button>
                )
              }
            >
              {q || status
                ? "Try clearing your search filter or checking another status tab."
                : "No unhandled exceptions have been reported for this application yet."}
            </Empty>
          ) : (
            list.data.map((g) => {
              const isSelected = selected === g.fingerprint;
              return (
                <button
                  key={g._id}
                  type="button"
                  onClick={() => setSelected(g.fingerprint)}
                  className={`card block w-full text-left transition hover:border-line2 cursor-pointer ${
                    isSelected ? "border-accent/80 bg-panel2/50" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-mono text-sm font-semibold text-slate-100">{g.type}</span>
                      <Badge tone={STATUS_TONE[g.status]}>{g.status}</Badge>
                    </div>
                    <span className="num shrink-0 rounded bg-panel2 px-2 py-0.5 font-mono text-xs text-slate-200">
                      {num(g.count)}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm text-slate-300">{g.message}</div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <span className="truncate font-mono">{g.lastPath ?? "—"}</span>
                    <span className="shrink-0">last seen {ago(g.lastSeen)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="xl:sticky xl:top-6">
          {!selected ? (
            <Empty icon={<AlertTriangleIcon size={18} />} title="Select an error group">
              Click any error group on the left to inspect its 24h frequency, stack trace, and recent occurrences.
            </Empty>
          ) : detail.isLoading ? (
            <SkeletonCard lines={8} />
          ) : detail.error ? (
            <ErrorBox error={detail.error} onRetry={() => detail.refetch()} />
          ) : (
            activeGroup &&
            detail.data && (
              <div className="card space-y-5">
                <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-semibold text-slate-100">{activeGroup.type}</span>
                      <Badge tone={STATUS_TONE[activeGroup.status]}>{activeGroup.status}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-300">{activeGroup.message}</p>
                    <div className="mt-2 text-xs text-muted">
                      First seen {timeLabel(activeGroup.firstSeen, true)} · Last seen {timeLabel(activeGroup.lastSeen, true)} ·{" "}
                      <span className="num text-slate-200">{num(activeGroup.count)} total</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {activeGroup.status !== "resolved" && (
                      <button
                        type="button"
                        className="btn border-good/40 text-xs text-good hover:border-good"
                        disabled={setGroupStatus.isPending}
                        onClick={() => setGroupStatus.mutate("resolved")}
                      >
                        <CheckIcon size={13} /> Resolve
                      </button>
                    )}
                    {activeGroup.status !== "ignored" && (
                      <button
                        type="button"
                        className="btn text-xs"
                        disabled={setGroupStatus.isPending}
                        onClick={() => setGroupStatus.mutate("ignored")}
                      >
                        Ignore
                      </button>
                    )}
                    {activeGroup.status !== "open" && (
                      <button
                        type="button"
                        className="btn border-bad/40 text-xs text-bad hover:border-bad"
                        disabled={setGroupStatus.isPending}
                        onClick={() => setGroupStatus.mutate("open")}
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="label">Occurrences (last 24h)</div>
                  <ResponsiveContainer width="100%" height={125}>
                    <BarChart data={detail.data.frequency.map((f) => ({ ...f, label: timeLabel(f.t) }))}>
                      <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                      <XAxis dataKey="label" stroke={chartTheme.axis} fontSize={10} tickLine={false} />
                      <YAxis stroke={chartTheme.axis} fontSize={10} width={30} allowDecimals={false} tickLine={false} axisLine={false} />
                      <Tooltip content={<ChartTooltip long formatValue={(v) => num(v)} />} />
                      <Bar dataKey="count" name="Events" fill="#f87171" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="label mb-0">Latest stack trace</span>
                    {latestStack && <CopyButton text={latestStack} label="Copy stack" className="py-1 text-xs" />}
                  </div>
                  <StackTrace stack={latestStack} />
                </div>

                <div>
                  <div className="label">Recent occurrences</div>
                  <ul className="divide-y divide-line/60 rounded-md border border-line bg-bg/50">
                    {detail.data.recent.slice(0, 8).map((e) => (
                      <li key={e._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2 font-mono">
                          {e.method && <MethodBadge method={e.method} />}
                          <span className="truncate text-slate-200">{e.path ?? "—"}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-muted">
                          {e.environment && <Badge>{e.environment}</Badge>}
                          <span>{timeLabel(e.timestamp, true)}</span>
                          {e.requestId && <span className="text-slate-400">req:{e.requestId.slice(0, 8)}</span>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </>
  );
}
