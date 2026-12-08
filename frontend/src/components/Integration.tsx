import { useState } from "react";
import { CopyButton } from "./ui";

type Tab = "express" | "env" | "manual";

export default function Integration({ apiKey }: { apiKey?: string }) {
  const [tab, setTab] = useState<Tab>("express");
  const key = apiKey ?? "<YOUR_API_KEY>";
  const origin = typeof window !== "undefined" ? window.location.origin.replace("5173", "4000") : "http://localhost:4000";

  const snippets: Record<Tab, { label: string; filename: string; code: string }> = {
    express: {
      label: "Express Middleware",
      filename: "server.ts",
      code: `// 1. Install SDK
// npm install pulse-monitor

import express from "express";
import { initPulse } from "pulse-monitor";

const pulse = initPulse({
  apiKey: process.env.PULSE_API_KEY!,
  endpoint: process.env.PULSE_ENDPOINT ?? "${origin}",
  flushIntervalMs: 3000,
  ignorePaths: ["/health"],
});

const app = express();
app.use(pulse.middleware());

// ... your routes ...

// Register AFTER routes to capture unhandled exceptions
app.use(pulse.errorHandler());`,
    },
    env: {
      label: "Environment (.env)",
      filename: ".env",
      code: `PULSE_API_KEY=${key}
PULSE_ENDPOINT=${origin}`,
    },
    manual: {
      label: "Logs & Errors",
      filename: "service.ts",
      code: `// Structured application logs (sensitive keys are auto-redacted)
pulse.log("info", "checkout completed", {
  orderId: "ord_1294",
  amountUsd: 49.0,
  authorization: "Bearer secret", // redacted before leaving process
});

// Manual exception capture with request context
try {
  await chargeCard();
} catch (err) {
  pulse.captureException(err, { path: "/api/checkout", method: "POST" });
}`,
    },
  };

  const active = snippets[tab];

  return (
    <div className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel2/60 px-4 py-2.5">
        <div className="flex items-center gap-1" role="tablist" aria-label="SDK integration examples">
          {(Object.keys(snippets) as Tab[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                tab === k ? "bg-accent text-black" : "text-muted hover:bg-panel2 hover:text-slate-100"
              }`}
            >
              {snippets[k].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[11px] text-muted sm:inline">{active.filename}</span>
          <CopyButton text={active.code} className="py-1 text-xs" />
        </div>
      </div>
      <pre className="overflow-x-auto bg-bg/60 p-4 font-mono text-xs leading-relaxed text-slate-300">
        {active.code}
      </pre>
    </div>
  );
}
