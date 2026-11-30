import Link from "next/link";
import { notFound } from "next/navigation";
import { Stat, timeAgo } from "@/components/ui";
import { AdminBadge, ErrorState, Pager, SectionCard, dateTime, fmt, num, pct } from "@/components/admin/AdminUi";
import { RunsTable, type RunRow } from "@/components/admin/RunsTable";
import { adminRpc, asPage, pageParam, requireAdmin, UUID_RE, redirectIfPastEnd, type Page } from "@/lib/server/admin";

export const metadata = { title: "User" };
const LIMIT = 20;

type Detail = {
  id: string; email: string | null; created_at: string; last_sign_in_at: string | null; confirmed: boolean; provider: string | null; full_name: string | null;
  sender: { senderName?: string; productName?: string } | null; is_admin: boolean;
  stats: Record<string, number> & { runs_by_status?: Record<string, number> };
  recent_activity: { action: string; entity: string | null; entity_id: string | null; created_at: string; meta: Record<string, unknown> }[];
};

export default async function AdminUser({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const { supabase } = await requireAdmin();
  const [detail, runs] = await Promise.all([
    adminRpc<Detail | null>(supabase, "admin_user_detail", { p_user: id }),
    adminRpc<Page<RunRow>>(supabase, "admin_list_runs", { p_user: id, p_limit: LIMIT, p_offset: (page - 1) * LIMIT }),
  ]);
  if (detail.error) return <ErrorState message={detail.error} retryHref={`/admin/users/${id}`} />;
  const u = detail.data;
  if (!u) notFound();
  const s = u.stats ?? {};
  const rbs = s.runs_by_status ?? {};
  const runPage = asPage<RunRow>(runs.data, LIMIT);
  if (!runs.error) redirectIfPastEnd(`/admin/users/${id}`, {}, page, runPage.total, LIMIT);
  const activity = Array.isArray(u.recent_activity) ? u.recent_activity : [];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/users" className="text-xs text-slate-500 hover:underline">← All users</Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-slate-900">{u.email ?? "(no email)"}</h2>
          {u.is_admin && <AdminBadge />}
          {!u.confirmed && <span className="badge bg-amber-100 text-amber-800">Email unconfirmed</span>}
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Signed up {dateTime(u.created_at)} · last sign-in {timeAgo(u.last_sign_in_at)} · via {u.provider ?? "email"}
          {u.sender?.senderName ? ` · sends as ${u.sender.senderName}` : ""}
          {u.sender?.productName ? ` for ${u.sender.productName}` : ""}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{u.id}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="Prospects" value={fmt(s.companies)} />
        <Stat label="Runs" value={fmt(s.runs)} hint={`${fmt(rbs.completed)} ok · ${fmt(rbs.partial)} partial · ${fmt(rbs.failed)} failed`} />
        <Stat label="Contacts found" value={fmt(s.contacts)} hint={`${fmt(s.founder_emails)} founder emails`} />
        <Stat label="Emails drafted" value={fmt(s.emails)} hint={`${fmt(s.emails_sent)} sent`} />
        <Stat label="Tokens" value={fmt(s.tokens)} hint={`$${num(s.cost_usd).toFixed(4)} est.`} />
        <Stat label="AI error rate" value={pct(s.ai_failed, s.ai_calls)} hint={`${fmt(s.ai_failed)} of ${fmt(s.ai_calls)} calls`} />
      </div>

      <SectionCard title="Runs" action={<Link href={`/admin/calls?user=${u.id}`} className="text-xs font-medium text-indigo-600 hover:underline">This user&apos;s AI calls</Link>}>
        {runs.error ? (
          <div className="p-4"><ErrorState message={runs.error} retryHref={`/admin/users/${id}`} /></div>
        ) : (
          <>
            <RunsTable rows={runPage.rows} showUser={false} emptyHint="This user hasn't researched any prospects yet." />
            <Pager basePath={`/admin/users/${id}`} params={{}} page={page} total={runPage.total} limit={LIMIT} />
          </>
        )}
      </SectionCard>

      <SectionCard title="Recent activity" subtitle="Last 15 audit events for this user">
        {activity.length ? (
          <ul className="divide-y divide-slate-100 text-xs">
            {activity.map((a, i) => (
              <li key={i} className="flex justify-between gap-3 px-4 py-2">
                <span><span className="font-medium text-slate-700">{a.action}</span>{a.entity ? <span className="text-slate-400"> · {a.entity}</span> : null}</span>
                <span className="whitespace-nowrap text-slate-500" title={a.created_at}>{timeAgo(a.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-xs text-slate-500">No activity recorded.</p>
        )}
      </SectionCard>
    </div>
  );
}
