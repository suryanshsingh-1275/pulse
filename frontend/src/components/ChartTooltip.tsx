import { timeLabel } from "../lib/format";

interface TooltipEntry {
  name?: string;
  dataKey?: string;
  value?: number;
  color?: string;
  payload?: { t?: string; label?: string };
}

export function ChartTooltip({
  active,
  payload,
  label,
  long = false,
  formatValue,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
  long?: boolean;
  formatValue?: (val: number, key: string) => string;
}) {
  if (!active || !payload?.length) return null;
  const rawIso = payload[0]?.payload?.t;
  const heading = rawIso ? timeLabel(rawIso, long) : label;

  return (
    <div className="rounded-md border border-line2 bg-panel px-3 py-2 text-xs shadow-2xl">
      {heading && <div className="mb-1.5 font-mono text-[11px] text-muted">{heading}</div>}
      <div className="space-y-1">
        {payload.map((entry) => {
          const key = String(entry.dataKey ?? entry.name ?? "");
          const val = Number(entry.value ?? 0);
          return (
            <div key={key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color ?? "#4f9dff" }} />
                {entry.name ?? key}
              </span>
              <span className="num font-mono font-medium text-slate-100">
                {formatValue ? formatValue(val, key) : val.toLocaleString()}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
