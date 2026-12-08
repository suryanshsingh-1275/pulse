import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActivityIcon, AlertTriangleIcon, EyeIcon, EyeOffIcon, ShieldIcon } from "../components/Icons";
import { useAuth } from "../lib/auth";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      navigate("/app");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-bg p-6">
      <Link to="/" className="mb-6 flex items-center gap-2 text-base font-semibold tracking-tight text-slate-100">
        <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent/30 bg-accent/15 text-accent">
          <ActivityIcon size={15} />
        </span>
        PULSE
      </Link>

      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Sign in to console</h1>
          <p className="mt-0.5 text-xs text-muted">Monitor live requests, errors, and alerts.</p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad" role="alert">
            <AlertTriangleIcon size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="login-email" className="label">Email</label>
          <input
            id="login-email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="login-password" className="label">Password</label>
          <div className="relative">
            <input
              id="login-password"
              className="input pr-9"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-2 flex items-center text-muted hover:text-slate-200 cursor-pointer"
            >
              {showPw ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
            </button>
          </div>
        </div>

        <button className="btn-primary w-full py-2" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>

        <p className="text-center text-xs text-muted">
          No account yet? <Link className="text-accent hover:underline" to="/register">Create an account</Link>
        </p>
      </form>

      <div className="mt-5 flex items-center gap-1.5 text-[11px] text-muted">
        <ShieldIcon size={12} />
        <span>JWT authenticated · Strict per-tenant data isolation</span>
      </div>
    </div>
  );
}
