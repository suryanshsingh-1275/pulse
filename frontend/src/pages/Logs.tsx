import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  ChevronRightIcon,
  FileTextIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from "../components/Icons";
import { Badge, CopyButton, Empty, ErrorBox, NoApp, PageHeader, SkeletonTable, type Tone } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { timeLabel } from "../lib/format";
import type { LogEntry } from "../lib/types";

const LEVELS = [
  { value: "", label: "All" },
  { value: "debug", label: "Debug" },
  { value: "info", label: "Info" },
  { value: "warn", label: "Warn" },
  { value: "error", label: "Error" },
] as const;

const LEVEL_TONE: Record<LogEntry["level"], Tone> = {
  debug: "neutral",
  info: "accent",
  warn: "warn",
  error: "bad",
};

interface LogsResponse {
  logs: LogEntry[];
  nextCursor: string | null;
}

export default function Logs() {
  const { current } = useApps();
  const id = current?._id;
  const [level, setLevel] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [liveTail, setLiveTail] = useState(true);
  const [older, setOlder] = useState<LogEntry[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // Reset pagination when app or filters change
  useEffect(() => {
    setOlder([]);
    setOlderCursor(null);
    setOpen(null);
  }, [id, level, q]);

  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["app", id, "logs", level, q],
    queryFn: () =>
      api<LogsResponse>(
        `/apps/${id}/logs?${new URLSearchParams({ ...(level && { level }), ...(q && { q }) })}`
      ),
    enabled: !!id,
    refetchInterval: liveTail ? 10_000 : false,
  });

  if (!current) return <NoApp />;
  if (error) return <ErrorBox error={error} onRetry={() => refetch()} />;

  const firstPage = data?.logs ?? [];
  const seenIds = new Set(firstPage.map((l) => l._id));
  const combined = [...firstPage, ...older.filter((l) => !seenIds.has(l._id))];
  const nextCursor = older.length > 0 ? olderCursor : (data?.nextCursor ?? null);

  const loadOlder = async () => {
    if (!id || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api<LogsResponse>(
        `/apps/${id}/logs?${new URLSearchParams({
          ...(level && { level }),
          ...(q && { q }),
          before: nextCursor,
        })}`
      );
      setOlder((prev) => [...prev, ...res.logs]);
      setOlderCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Logs"
        subtitle="Structured application logs (sensitive keys are redacted by the SDK)"
        right={
          <>
            <button
              type="button"
              className={`btn text-xs ${liveTail ? "border-good/40 text-good" : ""}`}
              onClick={() => setLiveTail((v) => !v)}
              title={liveTail ? "Pause 10s auto-refresh" : "Resume 10s auto-refresh"}
            >
              {liveTail ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
              {liveTail ? "Auto-refresh on" : "Paused"}
            </button>
            <button
              type="button"
              className="btn text-xs"
              disabled={isFetching}
              onClick={() => {
                setOlder([]);
                setOlderCursor(null);
                void refetch();
              }}
            >
              <RefreshIcon size={13} className={isFetching ? "animate-spin" : ""} />
              Refresh
            </button>
          </>
        }
      />

      <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <SearchIcon size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input
            className="input pr-8 pl-8"
            placeholder="Full-text search in log messages…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear log search"
              onClick={() => setQ("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-slate-100 cursor-pointer"
            >
              <XIcon size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by log level">
          {LEVELS.map((l) => (
            <button
              key={l.value || "all"}
              type="button"
              onClick={() => setLevel(l.value)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                level === l.value
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-panel text-muted hover:border-line2 hover:text-slate-100"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <SkeletonTable rows={7} cols={3} />
      ) : !combined.length ? (
        <Empty
          icon={<FileTextIcon size={18} />}
          title={q || level ? "No logs match your filters" : "No logs ingested yet"}
          action={
            (q || level) && (
              <button
                type="button"
                className="btn text-xs"
                onClick={() => {
                  setQ("");
                  setLevel("");
                }}
              >
                Clear filters
              </button>
            )
          }
        >
          {q || level
            ? "Try changing the log level filter or clearing the search query."
            : "Call pulse.log(level, message, meta) in your application to stream structured logs here."}
        </Empty>
      ) : (
        <div className="space-y-3">
          <div className="card divide-y divide-line/60 overflow-hidden p-0 font-mono text-xs">
            {combined.map((l) => {
              const hasMeta = !!(l.meta && Object.keys(l.meta).length);
              const isOpen = open === l._id;
              const metaJson = hasMeta ? JSON.stringify(l.meta, null, 2) : "";
              return (
                <div
                  key={l._id}
                  onClick={() => hasMeta && setOpen(isOpen ? null : l._id)}
                  className={`px-3.5 py-2.5 transition ${hasMeta ? "cursor-pointer hover:bg-panel2/60" : ""}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-4 shrink-0 text-muted">
                      {hasMeta && (
                        <ChevronRightIcon size={13} className={`transition-transform ${isOpen ? "rotate-90 text-accent" : ""}`} />
                      )}
                    </span>
                    <span className="num shrink-0 text-[11px] text-muted" title={timeLabel(l.timestamp, true)}>
                      {new Date(l.timestamp).toLocaleTimeString([], {
                        hour12: false,
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                    <Badge tone={LEVEL_TONE[l.level]} className="w-14 justify-center uppercase">
                      {l.level}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-slate-200">{l.message}</span>
                    {hasMeta && !isOpen && (
                      <span className="hidden shrink-0 text-[11px] text-muted sm:inline">
                        {Object.keys(l.meta!).length} meta
                      </span>
                    )}
                  </div>
                  {isOpen && hasMeta && (
                    <div className="mt-2.5 ml-7" onClick={(e) => e.stopPropagation()}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[10px] uppercase tracking-wider text-muted">Metadata</span>
                        <CopyButton text={metaJson} label="Copy JSON" className="py-0.5 text-[11px]" />
                      </div>
                      <pre className="overflow-x-auto rounded-md border border-line bg-bg p-2.5 text-slate-300">
                        {metaJson}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {nextCursor && (
            <div className="flex justify-center">
              <button type="button" className="btn text-xs" disabled={loadingMore} onClick={loadOlder}>
                {loadingMore ? "Loading older logs…" : "Load older logs"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
