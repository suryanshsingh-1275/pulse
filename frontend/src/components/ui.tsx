import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useApps } from "../lib/appContext";
import type { Env, Range } from "../lib/types";
import { AlertTriangleIcon, CheckIcon, CopyIcon, LayersIcon, RefreshIcon, XIcon } from "./Icons";

export function PageHeader({
  title,
  subtitle,
  badge,
  right,
}: {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="truncate text-xl font-semibold tracking-tight text-slate-100">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export type Tone = "good" | "warn" | "bad" | "accent" | "neutral";

const TONE_BADGE: Record<Tone, string> = {
  good: "border-good/25 bg-good/10 text-good",
  warn: "border-warn/25 bg-warn/10 text-warn",
  bad: "border-bad/25 bg-bad/10 text-bad",
  accent: "border-accent/25 bg-accent/10 text-accent",
  neutral: "border-line bg-panel2 text-muted",
};

export function Badge({ children, tone = "neutral", className = "" }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${TONE_BADGE[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function EnvBadge({ env }: { env: Env }) {
  const tone: Tone = env === "production" ? "warn" : env === "staging" ? "accent" : "neutral";
  return <Badge tone={tone}>{env}</Badge>;
}

export function MethodBadge({ method }: { method: string }) {
  const m = method.toUpperCase();
  const cls =
    m === "GET"
      ? "bg-accent/15 text-accent border-accent/25"
      : m === "POST"
        ? "bg-good/15 text-good border-good/25"
        : m === "PUT" || m === "PATCH"
          ? "bg-warn/15 text-warn border-warn/25"
          : m === "DELETE"
            ? "bg-bad/15 text-bad border-bad/25"
            : "bg-panel2 text-muted border-line";
  return (
    <span className={`inline-block w-14 rounded border py-0.5 text-center font-mono text-[11px] font-semibold ${cls}`}>
      {m}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  loading,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "good" | "warn" | "bad";
  loading?: boolean;
}) {
  const color = tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-slate-100";
  const dot = tone === "good" ? "bg-good" : tone === "warn" ? "bg-warn" : tone === "bad" ? "bg-bad" : null;
  return (
    <div className="card flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted">{label}</span>
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      </div>
      {loading ? (
        <div className="skeleton mt-2 h-7 w-24" />
      ) : (
        <div className={`num mt-1.5 text-2xl font-semibold tracking-tight ${color}`}>{value}</div>
      )}
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

const RANGES: Range[] = ["15m", "1h", "6h", "24h", "7d"];

export function RangePicker() {
  const { range, setRange } = useApps();
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-line bg-panel" role="group" aria-label="Time range">
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={range === r}
          onClick={() => setRange(r)}
          className={`num px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
            range === r ? "bg-accent text-black" : "text-muted hover:bg-panel2 hover:text-slate-100"
          }`}
        >
          {r}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors when denied
    }
  };

  return (
    <button type="button" className={`btn ${copied ? "border-good/50 text-good" : ""} ${className}`} onClick={handleCopy}>
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card space-y-2.5">
      <div className="skeleton h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className={`skeleton h-3.5 ${i === lines - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="card overflow-hidden p-0">
      <div className="border-b border-line bg-panel2/50 px-3 py-2.5">
        <div className="skeleton h-3 w-40" />
      </div>
      <div className="divide-y divide-line/60">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-3 px-3 py-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((_, c) => (
              <div key={c} className={`skeleton h-4 ${c === 0 ? "w-4/5" : "w-1/2"}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={onCancel}
    >
      <div className="card w-full max-w-md border-line2 bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {danger && (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bad/15 text-bad">
                <AlertTriangleIcon size={16} />
              </span>
            )}
            <h2 id="confirm-modal-title" className="text-base font-semibold text-slate-100">
              {title}
            </h2>
          </div>
          <button type="button" className="btn-ghost p-1" aria-label="Close modal" onClick={onCancel}>
            <XIcon size={16} />
          </button>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-muted">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "btn-danger border-bad bg-bad text-black hover:bg-bad/90 hover:text-black" : "btn-primary"}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function NoApp() {
  return (
    <div className="card mx-auto mt-16 max-w-md py-8 text-center">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-panel2 text-accent">
        <LayersIcon size={20} />
      </div>
      <h2 className="text-lg font-semibold text-slate-100">No application selected</h2>
      <p className="mt-1 text-sm text-muted">Create an application to get an API key and start ingesting telemetry.</p>
      <Link to="/app/applications" className="btn-primary mt-5 inline-flex">
        Create application
      </Link>
    </div>
  );
}

export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center justify-center py-10 text-center">
      {icon && (
        <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-md border border-line bg-panel2 text-muted">
          {icon}
        </div>
      )}
      {title && <div className="mb-1 text-sm font-medium text-slate-200">{title}</div>}
      <div className="max-w-md text-sm text-muted">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="card flex items-center justify-between gap-3 border-bad/40 bg-bad/5 text-sm text-bad">
      <div className="flex items-center gap-2.5">
        <AlertTriangleIcon size={16} className="shrink-0" />
        <span>{(error as Error)?.message || "Something went wrong"}</span>
      </div>
      {onRetry && (
        <button type="button" className="btn shrink-0 border-bad/30 text-xs text-bad hover:border-bad" onClick={onRetry}>
          <RefreshIcon size={13} /> Retry
        </button>
      )}
    </div>
  );
}

export const chartTheme = {
  grid: "#232834",
  axis: "#8a93a6",
  tooltip: {
    background: "#12151c",
    border: "1px solid #2f3646",
    borderRadius: 6,
    fontSize: 12,
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.45)",
  },
};
