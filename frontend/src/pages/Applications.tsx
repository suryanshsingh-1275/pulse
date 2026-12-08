import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ActivityIcon,
  ArrowUpRightIcon,
  KeyIcon,
  LayersIcon,
  PlusIcon,
  ServerIcon,
  SettingsIcon,
  XIcon,
} from "../components/Icons";
import Integration from "../components/Integration";
import { Badge, CopyButton, Empty, EnvBadge, PageHeader, SkeletonCard } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { ago } from "../lib/format";
import { useToast } from "../lib/toast";
import type { Application, Env } from "../lib/types";

export default function Applications() {
  const { apps, loading, current, select } = useApps();
  const { notify } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState<Env>("development");
  const [created, setCreated] = useState<{ application: Application; apiKey: string } | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const create = useMutation({
    mutationFn: () =>
      api<{ application: Application; apiKey: string }>("/apps", {
        method: "POST",
        body: { name: name.trim(), environment },
      }),
    onSuccess: (d) => {
      setCreated(d);
      setName("");
      select(d.application._id);
      qc.invalidateQueries({ queryKey: ["apps"] });
      notify({
        title: "Application created",
        message: `${d.application.name} (${d.application.environment}) is ready to receive telemetry.`,
        tone: "good",
      });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <>
      <PageHeader
        title="Applications"
        subtitle="Manage monitored services, environments, and per-app ingestion keys."
        right={
          <button type="button" className="btn" onClick={() => setShowGuide((v) => !v)}>
            <KeyIcon size={14} />
            {showGuide ? "Hide SDK Guide" : "SDK Guide"}
          </button>
        }
      />

      <form onSubmit={submit} className="card mb-6 grid items-end gap-3 md:grid-cols-[1fr_200px_auto]">
        <div>
          <label htmlFor="app-name" className="label">Application name</label>
          <input
            id="app-name"
            className="input"
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="payments-api"
          />
        </div>
        <div>
          <label htmlFor="app-env" className="label">Environment</label>
          <select
            id="app-env"
            className="input"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as Env)}
          >
            <option value="development">Development</option>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </select>
        </div>
        <button className="btn-primary" disabled={create.isPending || name.trim().length < 2}>
          <PlusIcon size={15} />
          {create.isPending ? "Creating…" : "Create app"}
        </button>
        {create.error && <div className="text-sm text-bad md:col-span-3">{(create.error as Error).message}</div>}
      </form>

      {created && (
        <div className="mb-6 space-y-3">
          <div className="card border-warn/50 bg-warn/5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-warn">
                  Save your API key for {created.application.name} now
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  Only a SHA-256 hash is stored on the server. This plaintext key will never be shown again.
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost p-1"
                aria-label="Dismiss key banner"
                onClick={() => setCreated(null)}
              >
                <XIcon size={15} />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-md border border-line bg-bg px-3 py-2 font-mono text-sm text-slate-100">
                {created.apiKey}
              </code>
              <CopyButton text={created.apiKey} label="Copy key" />
            </div>
          </div>
          <Integration apiKey={created.apiKey} />
        </div>
      )}

      {showGuide && !created && (
        <div className="mb-6">
          <Integration />
        </div>
      )}

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      ) : !apps.length ? (
        <Empty
          icon={<LayersIcon size={18} />}
          title="No applications yet"
        >
          Create your first application above to generate an ingestion key and start streaming live telemetry.
        </Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {apps.map((a) => {
            const active = current?._id === a._id;
            return (
              <div
                key={a._id}
                onClick={() => select(a._id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    select(a._id);
                  }
                }}
                className={`card flex cursor-pointer flex-col justify-between transition hover:border-line2 ${
                  active ? "border-accent/70 bg-panel2/40" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-slate-100">{a.name}</span>
                        {active && <Badge tone="accent">Selected</Badge>}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <EnvBadge env={a.environment} />
                        <Badge tone={a.enabled ? "good" : "neutral"}>
                          <span className={`h-1.5 w-1.5 rounded-full ${a.enabled ? "bg-good" : "bg-muted"}`} />
                          {a.enabled ? "monitoring" : "paused"}
                        </Badge>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted">{ago(a.createdAt)}</span>
                  </div>

                  <div className="mt-3 space-y-1 rounded-md border border-line/70 bg-bg/50 px-2.5 py-2 font-mono text-[11px] text-muted">
                    <div className="flex items-center justify-between gap-2">
                      <span>key</span>
                      <span className="text-slate-300">{a.apiKeyPrefix}…</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>project</span>
                      <span className="truncate text-slate-300">{a.projectId}</span>
                    </div>
                  </div>
                </div>

                <div
                  className="mt-3 flex items-center justify-between border-t border-line/70 pt-2.5 text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-3">
                    <Link
                      to="/app"
                      onClick={() => select(a._id)}
                      className="inline-flex items-center gap-1 text-muted hover:text-accent"
                    >
                      <ActivityIcon size={13} /> Overview
                    </Link>
                    <Link
                      to="/app/api"
                      onClick={() => select(a._id)}
                      className="inline-flex items-center gap-1 text-muted hover:text-accent"
                    >
                      <ServerIcon size={13} /> APIs
                    </Link>
                  </div>
                  <Link
                    to="/app/settings"
                    onClick={() => select(a._id)}
                    className="inline-flex items-center gap-1 text-muted hover:text-slate-100"
                  >
                    <SettingsIcon size={13} /> Settings <ArrowUpRightIcon size={12} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
