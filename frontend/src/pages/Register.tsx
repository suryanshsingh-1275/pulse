import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActivityIcon, AlertTriangleIcon, EyeIcon, EyeOffIcon, ShieldIcon } from "../components/Icons";
import { useAuth } from "../lib/auth";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate("/app/applications");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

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
          <h1 className="text-lg font-semibold text-slate-100">Create your account</h1>
          <p className="mt-0.5 text-xs text-muted">Start observing your services in under 2 minutes.</p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad" role="alert">
            <AlertTriangleIcon size={14} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="reg-name" className="label">Full name</label>
          <input
            id="reg-name"
            className="input"
            autoComplete="name"
            placeholder="Alex Rivera"
            required
            minLength={2}
            value={form.name}
            onChange={set("name")}
          />
        </div>

        <div>
          <label htmlFor="reg-email" className="label">Work email</label>
          <input
            id="reg-email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            required
            value={form.email}
            onChange={set("email")}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="reg-password" className="label mb-0">Password</label>
            <span className={`text-[11px] ${form.password.length >= 8 ? "text-good" : "text-muted"}`}>
              {form.password.length}/8+ chars
            </span>
          </div>
          <div className="relative">
            <input
              id="reg-password"
              className="input pr-9"
              type={showPw ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              minLength={8}
              required
              value={form.password}
              onChange={set("password")}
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
          {busy ? "Creating account…" : "Create account"}
        </button>

        <p className="text-center text-xs text-muted">
          Already registered? <Link className="text-accent hover:underline" to="/login">Sign in</Link>
        </p>
      </form>

      <div className="mt-5 flex items-center gap-1.5 text-[11px] text-muted">
        <ShieldIcon size={12} />
        <span>Passwords hashed with bcrypt · API keys stored as SHA-256</span>
      </div>
    </div>
  );
}
