import { fmt, num } from "./AdminUi";

type Point = { day: string; value: number; failed?: number };

/**
 * Single-series daily bar chart in plain HTML. One hue, thin bars with rounded
 * tops anchored to the baseline, a native hover tooltip per bar, and the exact
 * numbers in the daily table below it on the page.
 */
export function DailyBars({ title, points, unit }: { title: string; points: Point[]; unit: string }) {
  const max = Math.max(1, ...points.map((p) => num(p.value)));
  const total = points.reduce((n, p) => n + num(p.value), 0);
  return (
    <figure className="card p-4">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{title}</span>
        <span className="text-xs tabular-nums text-slate-500">{fmt(total)} {unit} total</span>
      </figcaption>
      {total === 0 ? (
        <div className="grid h-32 place-items-center text-xs text-slate-400">No activity in this period</div>
      ) : (
        <div className="mt-3 flex h-32 items-end gap-[2px] border-b border-slate-200" role="img" aria-label={`${title}: ${points.map((p) => `${p.day} ${num(p.value)}`).join(", ")}`}>
          {points.map((p) => {
            const v = num(p.value);
            const h = v ? Math.max(3, (v / max) * 100) : 0;
            const tip = `${p.day}: ${fmt(v)} ${unit}${p.failed ? ` (${fmt(p.failed)} failed)` : ""}`;
            return (
              <div key={p.day} className="group relative flex h-full flex-1 items-end" title={tip}>
                <div className="w-full rounded-t-[4px] bg-indigo-500 transition-colors group-hover:bg-indigo-700" style={{ height: `${h}%` }} />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] text-white group-hover:block">{tip}</span>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>{points[0]?.day.slice(5) ?? ""}</span>
        <span>{points[points.length - 1]?.day.slice(5) ?? ""}</span>
      </div>
    </figure>
  );
}
