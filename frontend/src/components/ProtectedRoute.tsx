import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { ActivityIcon } from "./Icons";
import { useAuth } from "../lib/auth";

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-3 bg-bg text-xs text-muted">
        <span className="flex h-8 w-8 animate-pulse items-center justify-center rounded-md border border-accent/30 bg-accent/15 text-accent">
          <ActivityIcon size={16} />
        </span>
        <span>Restoring session…</span>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
