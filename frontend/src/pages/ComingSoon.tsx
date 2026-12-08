import { Link } from "react-router-dom";
import { CpuIcon, DatabaseIcon, GitBranchIcon, SparklesIcon } from "../components/Icons";
import { Badge, PageHeader } from "../components/ui";

const DETAILS: Record<string, { icon: typeof GitBranchIcon; summary: string; capabilities: string[] }> = {
  "Distributed Tracing": {
    icon: GitBranchIcon,
    summary: "End-to-end request waterfall spans across downstream HTTP calls, queues, and middleware.",
    capabilities: [
      "W3C traceparent propagation via pulse-monitor SDK",
      "Span waterfall timeline with duration breakdown",
      "Correlation between slow spans and grouped ErrorEvents",
    ],
  },
  Infrastructure: {
    icon: CpuIcon,
    summary: "Lightweight host & Node.js runtime telemetry sampled directly inside the SDK.",
    capabilities: [
      "Process RSS / heap used vs heap total memory tracking",
      "Event-loop lag percentiles and CPU load averages",
      "Active handle and BullMQ worker saturation metrics",
    ],
  },
  "Database Monitoring": {
    icon: DatabaseIcon,
    summary: "Query timing instrumentation and slow-query fingerprinting without external paid agents.",
    capabilities: [
      "Mongoose / driver command latency tracking",
      "Slow query collection and normalized operation grouping",
      "Connection pool utilization and timeout diagnostics",
    ],
  },
  "AI Assistant": {
    icon: SparklesIcon,
    summary: "Optional local or BYO-key root-cause triage built on top of your existing error and log streams.",
    capabilities: [
      "Summarize recurring error groups and recent regressions",
      "Correlate spike timestamps with structured logs",
      "Zero paid dependency required for core observability",
    ],
  },
};

export default function ComingSoon({ title, phase }: { title: string; phase: string }) {
  const info = DETAILS[title];
  const Icon = info?.icon ?? SparklesIcon;

  return (
    <>
      <PageHeader
        title={title}
        subtitle="Planned roadmap capability"
        badge={<Badge tone="accent">{phase} · Coming Soon</Badge>}
      />

      <div className="card max-w-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-panel2 text-accent">
            <Icon size={18} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{title} is scheduled for {phase}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {info?.summary ?? "The data model and BullMQ ingestion pipeline already support extending this view."}
            </p>
          </div>
        </div>

        {info && (
          <div className="rounded-md border border-line bg-bg/60 p-3.5">
            <div className="label">Planned scope</div>
            <ul className="space-y-1.5 text-xs text-slate-300">
              {info.capabilities.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <Link to="/app" className="btn text-xs">
            Back to Overview
          </Link>
          <Link to="/app/api" className="btn-ghost text-xs">
            View API Monitoring
          </Link>
        </div>
      </div>
    </>
  );
}
