import Link from "next/link";

export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function fmt(v: unknown): string {
  return num(v).toLocaleString("en-US");
}

export function pct(part: unknown, whole: unknown): string {
  const w = num(whole);
  if (!w) return "—";
  return `${Math.round((num(part) / w) * 1000) / 10}%`;
}

export function dateTime(iso: unknown): string {
  if (typeof iso !== "string" || !iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

export function duration(ms: unknown): string {
  const n = num(ms);
  if (!n) return "—";
  return n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)}s`;
}

export function ErrorState({ message, retryHref }: { message: string; retryHref?: string }) {
  return (
    <div className="card border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
      <div className="font-medium">Couldn&apos;t load this section</div>
      <div className="mt-1">{message}</div>
      {retryHref && (
        <Link href={retryHref} className="mt-2 inline-block text-xs font-medium underline">
          Retry
        </Link>
      )}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="px-4 py-10 text-center">
      <div className="text-sm font-medium text-slate-700">{title}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

/** Server-rendered pager driven by ?page=, keeping other query params. */
export function Pager({ basePath, params, page, total, limit }: { basePath: string; params: Record<string, string>; page: number; total: number; limit: number }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const href = (p: number) => {
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), ...(p > 1 ? { page: String(p) } : {}) });
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = total ? (page - 1) * limit + 1 : 0;
  const to = Math.min(total, page * limit);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
      <span>
        {total ? `${fmt(from)}–${fmt(to)} of ${fmt(total)}` : "0 results"}
      </span>
      <div className="flex gap-2">
        {page > 1 ? <Link className="btn-secondary px-2.5 py-1 text-xs" href={href(page - 1)}>Previous</Link> : <span className="btn-secondary px-2.5 py-1 text-xs opacity-40">Previous</span>}
        <span className="self-center">Page {page} of {pages}</span>
        {page < pages ? <Link className="btn-secondary px-2.5 py-1 text-xs" href={href(page + 1)}>Next</Link> : <span className="btn-secondary px-2.5 py-1 text-xs opacity-40">Next</span>}
      </div>
    </div>
  );
}

export function Meter({ used, limit, label }: { used: number; limit?: number; label: string }) {
  if (!limit) return <span className="text-xs text-slate-400">no published limit</span>;
  const ratio = used / limit;
  const color = ratio >= 0.9 ? "bg-red-500" : ratio >= 0.7 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="min-w-[150px]">
      <div className="h-1.5 rounded bg-slate-100">
        <div className={`h-1.5 rounded ${color}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <div className="mt-0.5 text-xs tabular-nums text-slate-500">
        {fmt(used)} / {fmt(limit)} {label} ({Math.round(ratio * 100)}%)
      </div>
    </div>
  );
}

export function Th({ children }: { children: React.ReactNode }) {
  return <th className="whitespace-nowrap px-4 py-2 font-medium">{children}</th>;
}

export function SectionCard({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 p-4">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AdminBadge() {
  return <span className="badge bg-violet-100 text-violet-800">Admin</span>;
}

/** Only http(s) links from crawled data are rendered as links. */
export function safeHref(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
