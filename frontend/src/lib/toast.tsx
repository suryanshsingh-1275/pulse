import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertTriangleIcon, BellIcon, CheckIcon, XIcon } from "../components/Icons";

export type ToastTone = "good" | "warn" | "bad" | "accent";

export interface ToastInput {
  title: string;
  message?: string;
  tone?: ToastTone;
}

interface ToastItem extends ToastInput {
  id: number;
  tone: ToastTone;
}

interface ToastCtx {
  notify: (input: ToastInput) => void;
}

const Ctx = createContext<ToastCtx>({ notify: () => {} });
export const useToast = () => useContext(Ctx);

const BORDER: Record<ToastTone, string> = {
  good: "border-good/40",
  warn: "border-warn/40",
  bad: "border-bad/50",
  accent: "border-accent/40",
};

const ICON_COLOR: Record<ToastTone, string> = {
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
  accent: "text-accent",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    ({ title, message, tone = "accent" }: ToastInput) => {
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-3), { id, title, message, tone }]);
      window.setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  return (
    <Ctx.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2 pl-4"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-panel p-3 shadow-2xl ${BORDER[t.tone]}`}
          >
            <span className={`mt-0.5 shrink-0 ${ICON_COLOR[t.tone]}`}>
              {t.tone === "bad" || t.tone === "warn" ? (
                <AlertTriangleIcon size={16} />
              ) : t.tone === "good" ? (
                <CheckIcon size={16} />
              ) : (
                <BellIcon size={16} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-100">{t.title}</div>
              {t.message && <div className="mt-0.5 text-xs leading-relaxed text-muted">{t.message}</div>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-muted hover:bg-panel2 hover:text-slate-100 cursor-pointer"
            >
              <XIcon size={14} />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
