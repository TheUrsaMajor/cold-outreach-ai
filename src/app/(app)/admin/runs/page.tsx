import Link from "next/link";
import { ErrorState, Pager, SectionCard } from "@/components/admin/AdminUi";
import { RunsTable, type RunRow } from "@/components/admin/RunsTable";
import { adminRpc, asPage, pageParam, requireAdmin, strParam, UUID_RE, redirectIfPastEnd, type Page } from "@/lib/server/admin";

export const metadata = { title: "Runs" };
const LIMIT = 25;
const STATUSES = ["", "running", "completed", "partial", "failed"];

export default async function AdminRuns({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const q = strParam(sp.q, 200);
  const statusRaw = strParam(sp.status, 20);
  const status = STATUSES.includes(statusRaw) ? statusRaw : "";
  const userRaw = strParam(sp.user, 36);
  const user = UUID_RE.test(userRaw) ? userRaw : "";
  const { supabase } = await requireAdmin();
  const res = await adminRpc<Page<RunRow>>(supabase, "admin_list_runs", { p_user: user || null, p_status: status || null, p_search: q || null, p_limit: LIMIT, p_offset: (page - 1) * LIMIT });
  const data = asPage<RunRow>(res.data, LIMIT);
  if (!res.error) redirectIfPastEnd("/admin/runs", { q, status, user }, page, data.total, LIMIT);

  return (
    <SectionCard
      title="Research runs"
      subtitle="Every crawl + email generation across all users, newest first."
      action={
        <form className="flex flex-wrap gap-2" action="/admin/runs">
          {user && <input type="hidden" name="user" value={user} />}
          <input name="q" defaultValue={q} className="input w-48 py-1.5" placeholder="Domain or company" aria-label="Search runs" maxLength={200} />
          <select name="status" defaultValue={status} className="input w-36 py-1.5" aria-label="Status">
            {STATUSES.map((s) => <option key={s} value={s}>{s || "Any status"}</option>)}
          </select>
          <button className="btn-secondary py-1.5">Filter</button>
          {(q || status || user) && <Link href="/admin/runs" className="btn-ghost py-1.5">Clear</Link>}
        </form>
      }
    >
      {user && <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">Showing one user&apos;s runs. <Link href={`/admin/users/${user}`} className="text-indigo-600 hover:underline">Open user</Link></div>}
      {res.error ? (
        <div className="p-4"><ErrorState message={res.error} retryHref="/admin/runs" /></div>
      ) : (
        <>
          <RunsTable rows={data.rows} emptyHint={q || status ? "Try clearing the filters." : "Runs appear here once someone researches a prospect."} />
          <Pager basePath="/admin/runs" params={{ q, status, user }} page={page} total={data.total} limit={LIMIT} />
        </>
      )}
    </SectionCard>
  );
}
