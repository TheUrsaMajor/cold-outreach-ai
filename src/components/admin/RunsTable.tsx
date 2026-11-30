import Link from "next/link";
import { timeAgo } from "@/components/ui";
import { EmptyState, Th, duration, fmt, num } from "./AdminUi";

export type RunRow = {
  id: string; status: string; outcome: string | null; started_at: string; finished_at: string | null; duration_ms: number | null;
  pages_crawled: number; pages_failed: number; errors: number; ai_profile: { provider?: string; model?: string; attempts?: number; template?: boolean } | null;
  company_id: string; domain: string; company_name: string | null; user_id: string; email: string | null; tokens: number;
};

export const RUN_STATUS_STYLE: Record<string, string> = {
  running: "bg-amber-100 text-amber-800",
  completed: "bg-emerald-100 text-emerald-800",
  partial: "bg-sky-100 text-sky-800",
  failed: "bg-red-100 text-red-700",
};

export const OUTCOME_LABEL: Record<string, string> = {
  founder_email: "Founder email",
  company_email: "Company email",
  other_contact: "Other contact",
  none: "No contact",
};

export function RunStatus({ status }: { status: string }) {
  return <span className={`badge ${RUN_STATUS_STYLE[status] ?? "bg-slate-100 text-slate-700"}`}>{status}</span>;
}

export function RunsTable({ rows, showUser = true, emptyHint }: { rows: RunRow[]; showUser?: boolean; emptyHint?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            <Th>Prospect</Th>
            {showUser && <Th>User</Th>}
            <Th>Status</Th>
            <Th>Contact found</Th>
            <Th>Pages</Th>
            <Th>Model used</Th>
            <Th>Tokens</Th>
            <Th>Duration</Th>
            <Th>Started</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const ai = r.ai_profile ?? {};
            return (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="px-4 py-2">
                  <Link href={`/admin/runs/${r.id}`} className="font-medium text-indigo-700 hover:underline">{r.company_name || r.domain}</Link>
                  <div className="text-xs text-slate-400">{r.domain}</div>
                </td>
                {showUser && (
                  <td className="max-w-[200px] truncate px-4 py-2 text-xs">
                    <Link href={`/admin/users/${r.user_id}`} className="text-slate-600 hover:underline">{r.email ?? "deleted user"}</Link>
                  </td>
                )}
                <td className="px-4 py-2"><RunStatus status={r.status} />{num(r.errors) > 0 && <div className="mt-0.5 text-xs text-red-600">{fmt(r.errors)} errors</div>}</td>
                <td className="px-4 py-2 text-xs text-slate-600">{r.outcome ? OUTCOME_LABEL[r.outcome] ?? r.outcome : "—"}</td>
                <td className="px-4 py-2 text-xs tabular-nums">{fmt(r.pages_crawled)}{num(r.pages_failed) > 0 && <span className="text-slate-400"> / {fmt(r.pages_failed)} failed</span>}</td>
                <td className="px-4 py-2 text-xs">
                  {ai.model ? (
                    <>
                      <div className={ai.template ? "text-amber-700" : "text-slate-700"}>{ai.template ? "template fallback" : ai.model}</div>
                      {num(ai.attempts) > 1 && <div className="text-slate-400">{fmt(ai.attempts)} attempts</div>}
                    </>
                  ) : "—"}
                </td>
                <td className="px-4 py-2 text-xs tabular-nums">{fmt(r.tokens)}</td>
                <td className="px-4 py-2 text-xs tabular-nums">{duration(r.duration_ms)}</td>
                <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500" title={r.started_at}>{timeAgo(r.started_at)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <EmptyState title="No runs found" hint={emptyHint} />}
    </div>
  );
}
