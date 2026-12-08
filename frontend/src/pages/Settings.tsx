import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyIcon, ShieldIcon, TrashIcon } from "../components/Icons";
import Integration from "../components/Integration";
import { Badge, ConfirmModal, CopyButton, EnvBadge, NoApp, PageHeader } from "../components/ui";
import { api } from "../lib/api";
import { useApps } from "../lib/appContext";
import { useAuth } from "../lib/auth";
import { useToast } from "../lib/toast";
import type { Application, Env } from "../lib/types";

export default function Settings() {
  const { current } = useApps();
  const { user } = useAuth();
  const { notify } = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ["apps"] });

  const update = useMutation({
    mutationFn: (body: Partial<Application>) => api(`/apps/${current!._id}`, { method: "PATCH", body }),
    onSuccess: (_d, vars) => {
      refresh();
      if (vars.name) notify({ title: "Application renamed", message: vars.name, tone: "good" });
      else if (vars.environment) notify({ title: "Environment updated", message: vars.environment, tone: "good" });
      else if (typeof vars.enabled === "boolean")
        notify({ title: vars.enabled ? "Monitoring enabled" : "Monitoring paused", tone: "accent" });
    },
  });

  const rotate = useMutation({
    mutationFn: () => api<{ apiKey: string }>(`/apps/${current!._id}/rotate-key`, { method: "POST" }),
    onSuccess: (d) => {
      setNewKey(d.apiKey);
      setConfirmRotate(false);
      refresh();
      notify({
        title: "API key rotated",
        message: "Copy your new key now — the previous key has been invalidated.",
        tone: "warn",
      });
    },
  });

  const remove = useMutation({
    mutationFn: () => api(`/apps/${current!._id}`, { method: "DELETE" }),
    onSuccess: () => {
      const deletedName = current?.name;
      localStorage.removeItem("pulse_app");
      setConfirmDelete(false);
      refresh();
      notify({ title: "Application deleted", message: deletedName, tone: "accent" });
      navigate("/app/applications");
    },
  });

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Manage account identity, application configuration, API keys, and retention"
      />

      <div className="max-w-3xl space-y-4">
        <div className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="label">Signed-in account</div>
            <div className="text-sm font-medium text-slate-100">{user?.name}</div>
            <div className="text-xs text-muted">{user?.email}</div>
          </div>
          <Badge tone="good">
            <ShieldIcon size={12} /> Authenticated
          </Badge>
        </div>

        {!current ? (
          <NoApp />
        ) : (
          <>
            <div className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-100">{current.name}</h2>
                  <EnvBadge env={current.environment} />
                </div>
                <Badge tone={current.enabled ? "good" : "neutral"}>
                  {current.enabled ? "monitoring active" : "monitoring paused"}
                </Badge>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
                <div>
                  <label htmlFor="rename-app" className="label">Rename application</label>
                  <div className="flex gap-2">
                    <input
                      id="rename-app"
                      className="input"
                      placeholder={current.name}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn shrink-0"
                      disabled={name.trim().length < 2 || update.isPending}
                      onClick={() => {
                        update.mutate({ name: name.trim() });
                        setName("");
                      }}
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="env-app" className="label">Environment</label>
                  <select
                    id="env-app"
                    className="input"
                    value={current.environment}
                    disabled={update.isPending}
                    onChange={(e) => update.mutate({ environment: e.target.value as Env })}
                  >
                    <option value="development">development</option>
                    <option value="staging">staging</option>
                    <option value="production">production</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-md border border-line bg-bg/50 px-3.5 py-3">
                <div>
                  <div className="text-sm font-medium text-slate-200">Telemetry ingestion</div>
                  <div className="text-xs text-muted">
                    When paused, requests carrying this app&apos;s API key are rejected with HTTP 403.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={current.enabled}
                  aria-label="Toggle telemetry ingestion"
                  disabled={update.isPending}
                  onClick={() => update.mutate({ enabled: !current.enabled })}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition cursor-pointer ${
                    current.enabled ? "border-good/50 bg-good/25" : "border-line bg-panel2"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                      current.enabled ? "translate-x-6 bg-good" : "translate-x-1 bg-muted"
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <div className="flex items-center gap-2">
                  <span>Project ID:</span>
                  <code className="rounded bg-bg px-2 py-0.5 font-mono text-slate-300">{current.projectId}</code>
                  <CopyButton text={current.projectId} label="Copy ID" className="py-0.5 text-[11px]" />
                </div>
                <div>
                  Key prefix: <code className="font-mono text-slate-300">{current.apiKeyPrefix}…</code>
                </div>
              </div>
            </div>

            <div className="card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <KeyIcon size={14} className="text-accent" /> API Key Rotation
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Generate a fresh key if your token was exposed. The old key stops working immediately.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={rotate.isPending}
                  onClick={() => setConfirmRotate(true)}
                >
                  Rotate API key
                </button>
              </div>

              {newKey && (
                <div className="rounded-md border border-warn/40 bg-warn/5 p-3">
                  <div className="mb-2 text-xs font-medium text-warn">
                    New API key (shown once — update your service environment):
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="flex-1 overflow-x-auto rounded bg-bg px-3 py-2 font-mono text-sm text-slate-100">
                      {newKey}
                    </code>
                    <CopyButton text={newKey} label="Copy key" />
                  </div>
                </div>
              )}
            </div>

            <Integration apiKey={newKey ?? undefined} />

            <div className="card flex flex-wrap items-center justify-between gap-3 border-bad/30 bg-bad/5">
              <div>
                <h2 className="text-sm font-semibold text-bad">Danger zone</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Permanently remove <span className="text-slate-200">{current.name}</span> and cascade-delete all metrics,
                  errors, logs, and alert rules.
                </p>
              </div>
              <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)}>
                <TrashIcon size={14} /> Delete application
              </button>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={confirmRotate}
        title="Rotate API key?"
        description={`Rotating the API key for "${current?.name}" immediately invalidates the existing key (${current?.apiKeyPrefix}…). Any running SDK instances will receive HTTP 401 until updated.`}
        confirmLabel="Rotate key"
        busy={rotate.isPending}
        onConfirm={() => rotate.mutate()}
        onCancel={() => setConfirmRotate(false)}
      />

      <ConfirmModal
        open={confirmDelete}
        title={`Delete ${current?.name}?`}
        description="This permanently deletes the application along with all stored request metrics, error groups, logs, and alert history. This action cannot be undone."
        confirmLabel="Delete permanently"
        danger
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
