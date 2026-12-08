import { Link } from "react-router-dom";
import { ActivityIcon, AlertTriangleIcon, ArrowUpRightIcon, BellIcon, FileTextIcon, ServerIcon, ShieldIcon } from "../components/Icons";
import { CopyButton } from "../components/ui";
import { useAuth } from "../lib/auth";

const SNIPPET = `npm install pulse-monitor

import express from "express";
import { initPulse } from "pulse-monitor";

const pulse = initPulse({ apiKey: process.env.PULSE_API_KEY! });
const app = express();

app.use(pulse.middleware());
// ...your routes...
app.use(pulse.errorHandler());`;

const FEATURES = [
  {
    icon: ServerIcon,
    title: "P50 / P95 / P99 Percentiles",
    desc: "MongoDB native $percentile aggregations and range-binned $dateTrunc time series across 15m to 7d windows.",
  },
  {
    icon: AlertTriangleIcon,
    title: "Error Fingerprinting",
    desc: "Groups exceptions by type and stripped stack location, automatically reopening resolved regressions.",
  },
  {
    icon: FileTextIcon,
    title: "Redacted Log Explorer",
    desc: "Cursor-paginated structured log search with automatic SDK redaction for passwords, tokens, and cards.",
  },
  {
    icon: BellIcon,
    title: "Realtime Live Alerts",
    desc: "Redis-locked 30s evaluator checks error rate and latency rules, pushing state transitions via Socket.IO.",
  },
];

export default function Landing() {
  const { user } = useAuth();

  return (
    <div className="min-h-full bg-bg">
      <header className="border-b border-line bg-panel/60">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-100">
            <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent/30 bg-accent/15 text-accent">
              <ActivityIcon size={14} />
            </span>
            PULSE
          </Link>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to="/app" className="btn-primary">
                Open Console <ArrowUpRightIcon size={14} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-ghost">Sign in</Link>
                <Link to="/register" className="btn-primary">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-good" />
              Self-hosted Node.js observability
            </div>
            <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight text-slate-100 sm:text-4xl">
              See what your backend is actually doing.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-muted">
              Drop in one lightweight SDK. Capture request timings, tail latency percentiles, grouped stack traces,
              redacted logs, and live alerts in minutes.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {user ? (
                <Link to="/app" className="btn-primary">
                  Go to Dashboard <ArrowUpRightIcon size={15} />
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn-primary">Create free account</Link>
                  <Link to="/login" className="btn">Sign in to console</Link>
                </>
              )}
            </div>
            <div className="mt-6 flex items-center gap-2 text-xs text-muted">
              <ShieldIcon size={14} className="text-good" />
              <span>Multi-tenant isolated · SHA-256 API keys · Sensitive payload redaction built-in</span>
            </div>
          </div>

          <div className="card overflow-hidden p-0">
            <div className="flex items-center justify-between border-b border-line bg-panel2/70 px-3.5 py-2.5">
              <div className="flex items-center gap-2 font-mono text-xs text-muted">
                <span className="h-2 w-2 rounded-full bg-accent" />
                server.ts
              </div>
              <CopyButton text={SNIPPET} className="py-1 text-xs" />
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-300">
              {SNIPPET}
            </pre>
          </div>
        </div>

        <section className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: FeatureIcon, title, desc }) => (
            <div key={title} className="card flex flex-col gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-panel2 text-accent">
                <FeatureIcon size={16} />
              </div>
              <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
              <p className="text-xs leading-relaxed text-muted">{desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
