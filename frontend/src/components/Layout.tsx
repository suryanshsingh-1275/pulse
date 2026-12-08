import { useState, type ComponentType } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { AppProvider, useApps } from "../lib/appContext";
import { useLive, type SocketStatus } from "../lib/useLive";
import {
  ActivityIcon,
  AlertTriangleIcon,
  BellIcon,
  CpuIcon,
  DatabaseIcon,
  FileTextIcon,
  GitBranchIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  ServerIcon,
  SettingsIcon,
  SparklesIcon,
  XIcon,
} from "./Icons";
import { Badge, EnvBadge } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  soon?: boolean;
}

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Observability",
    items: [
      { to: "/app", label: "Overview", icon: ActivityIcon },
      { to: "/app/api", label: "API Monitoring", icon: ServerIcon },
      { to: "/app/errors", label: "Error Tracking", icon: AlertTriangleIcon },
      { to: "/app/logs", label: "Logs", icon: FileTextIcon },
      { to: "/app/alerts", label: "Alerts", icon: BellIcon },
    ],
  },
  {
    title: "Workspace",
    items: [
      { to: "/app/applications", label: "Applications", icon: LayersIcon },
      { to: "/app/settings", label: "Settings", icon: SettingsIcon },
    ],
  },
  {
    title: "Roadmap",
    items: [
      { to: "/app/traces", label: "Distributed Tracing", icon: GitBranchIcon, soon: true },
      { to: "/app/infrastructure", label: "Infrastructure", icon: CpuIcon, soon: true },
      { to: "/app/database", label: "Database Monitoring", icon: DatabaseIcon, soon: true },
      { to: "/app/ai", label: "AI Assistant", icon: SparklesIcon, soon: true },
    ],
  },
];

function StatusIndicator({ status }: { status: SocketStatus }) {
  const cfg =
    status === "connected"
      ? { dot: "bg-good", text: "Live", cls: "text-good" }
      : status === "connecting"
        ? { dot: "bg-warn animate-pulse", text: "Connecting", cls: "text-warn" }
        : { dot: "bg-muted", text: "Offline", cls: "text-muted" };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.cls}`} title={`Realtime socket: ${status}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.text}
    </span>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const { apps, current, select } = useApps();
  const navigate = useNavigate();

  const initials = (user?.name ?? user?.email ?? "P")
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
        <NavLink to="/app" onClick={onNavigate} className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-slate-100">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-accent/30 bg-accent/15 text-accent">
            <ActivityIcon size={14} />
          </span>
          PULSE
        </NavLink>
        {onNavigate && (
          <button type="button" onClick={onNavigate} className="btn-ghost p-1 md:hidden" aria-label="Close navigation">
            <XIcon size={16} />
          </button>
        )}
      </div>

      <div className="border-b border-line px-3 py-3">
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="app-switcher" className="label mb-0">Application</label>
          {current && (
            <span className={`text-[10px] font-medium ${current.enabled ? "text-good" : "text-muted"}`}>
              {current.enabled ? "● active" : "○ paused"}
            </span>
          )}
        </div>
        <select
          id="app-switcher"
          className="input py-1.5 text-xs"
          value={current?._id ?? ""}
          onChange={(e) => select(e.target.value)}
          disabled={!apps.length}
        >
          {!apps.length && <option>No applications</option>}
          {apps.map((a) => (
            <option key={a._id} value={a._id}>
              {a.name} ({a.environment})
            </option>
          ))}
        </select>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3" aria-label="Primary navigation">
        {SECTIONS.map((section) => (
          <div key={section.title}>
            <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted/70">
              {section.title}
            </div>
            <div className="space-y-0.5">
              {section.items.map(({ to, label, icon: ItemIcon, soon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === "/app"}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition ${
                      isActive
                        ? "bg-accent/15 font-medium text-accent"
                        : soon
                          ? "text-muted/75 hover:bg-panel2 hover:text-slate-200"
                          : "text-muted hover:bg-panel2 hover:text-slate-100"
                    }`
                  }
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ItemIcon size={15} className="shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {soon && (
                    <span className="ml-2 shrink-0 rounded border border-line bg-bg px-1.5 py-0.5 text-[10px] text-muted">
                      Soon
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-panel2 font-mono text-xs font-semibold text-accent">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-slate-200">{user?.name || "Developer"}</div>
            <div className="truncate text-[11px] text-muted">{user?.email}</div>
          </div>
          <button
            type="button"
            title="Sign out"
            aria-label="Sign out"
            className="btn-ghost p-1.5 text-muted hover:text-bad"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            <LogOutIcon size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function Shell() {
  const { current } = useApps();
  const { last: live, status } = useLive(current?._id);
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex h-full bg-bg">
      {/* Desktop fixed sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-line bg-panel md:block">
        <SidebarContent />
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/70" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 w-64 border-r border-line bg-panel">
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top utility bar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line bg-panel/60 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="btn-ghost p-1.5 md:hidden"
              aria-label="Open navigation"
            >
              <MenuIcon size={18} />
            </button>
            {current ? (
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-medium text-slate-200">{current.name}</span>
                <EnvBadge env={current.environment} />
                {!current.enabled && <Badge tone="neutral">Paused</Badge>}
              </div>
            ) : (
              <span className="text-xs text-muted">Workspace</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {live && (
              <span className="num hidden items-center gap-1.5 rounded border border-line bg-panel2 px-2 py-0.5 font-mono text-[11px] text-slate-300 sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                +{live.requests} req{live.failed > 0 ? <span className="text-bad"> · {live.failed} err</span> : ""}
              </span>
            )}
            <StatusIndicator status={status} />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function Layout() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
