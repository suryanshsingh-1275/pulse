import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import { SkeletonCard } from "./components/ui";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";

const Overview = lazy(() => import("./pages/Overview"));
const Applications = lazy(() => import("./pages/Applications"));
const ApiMonitoring = lazy(() => import("./pages/ApiMonitoring"));
const Errors = lazy(() => import("./pages/Errors"));
const Infrastructure = lazy(() => import("./pages/Infrastructure"));
const Logs = lazy(() => import("./pages/Logs"));
const Alerts = lazy(() => import("./pages/Alerts"));
const DatabaseMonitoring = lazy(() => import("./pages/DatabaseMonitoring"));
const Settings = lazy(() => import("./pages/Settings"));
const Traces = lazy(() => import("./pages/Traces"));
const ComingSoon = lazy(() => import("./pages/ComingSoon"));

function RouteFallback() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-7 w-48" />
      <div className="grid gap-3 md:grid-cols-2">
        <SkeletonCard lines={4} />
        <SkeletonCard lines={4} />
      </div>
    </div>
  );
}

function NotFoundPage({ consoleMode = false }: { consoleMode?: boolean }) {
  return (
    <div className={`flex flex-col items-center justify-center p-6 text-center ${consoleMode ? "py-20" : "min-h-full bg-bg"}`}>
      <div className="card max-w-md space-y-3 p-6">
        <div className="font-mono text-xs text-accent">404 · NOT FOUND</div>
        <h1 className="text-lg font-semibold text-slate-100">Page not found</h1>
        <p className="text-sm text-muted">The route you requested does not exist.</p>
        <Link to={consoleMode ? "/app" : "/"} className="btn-primary inline-flex">
          {consoleMode ? "Return to Overview" : "Go home"}
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/app" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Suspense fallback={<RouteFallback />}><Overview /></Suspense>} />
        <Route path="applications" element={<Suspense fallback={<RouteFallback />}><Applications /></Suspense>} />
        <Route path="api" element={<Suspense fallback={<RouteFallback />}><ApiMonitoring /></Suspense>} />
        <Route path="errors" element={<Suspense fallback={<RouteFallback />}><Errors /></Suspense>} />
        <Route path="logs" element={<Suspense fallback={<RouteFallback />}><Logs /></Suspense>} />
        <Route path="traces" element={<Suspense fallback={<RouteFallback />}><Traces /></Suspense>} />
        <Route path="infrastructure" element={<Suspense fallback={<RouteFallback />}><Infrastructure /></Suspense>} />
        <Route path="database" element={<Suspense fallback={<RouteFallback />}><DatabaseMonitoring /></Suspense>} />
        <Route path="alerts" element={<Suspense fallback={<RouteFallback />}><Alerts /></Suspense>} />
        <Route path="ai" element={<Suspense fallback={<RouteFallback />}><ComingSoon title="AI Assistant" phase="Phase 7" /></Suspense>} />
        <Route path="settings" element={<Suspense fallback={<RouteFallback />}><Settings /></Suspense>} />
        <Route path="*" element={<NotFoundPage consoleMode />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
