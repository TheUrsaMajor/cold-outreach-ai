import Link from "next/link";
import { timeAgo } from "@/components/ui";
import { EmptyState, ErrorState, Pager, SectionCard, Th } from "@/components/admin/AdminUi";
import { adminRpc, asPage, pageParam, requireAdmin, redirectIfPastEnd, type Page } from "@/lib/server/admin";

export const metadata = { title: "Activity" };
const LIMIT = 50;

type Event = { id: number; created_at: string; action: string; entity: string | null; entity_id: string | null; meta: Record<string, unknown> | null; user_id: string; email: string | null };

function metaSummary(meta: Record<string, unknown> | null): string {
  if (!meta || typeof meta !== "object") return "";
  return Object.entries(meta)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .slice(0, 5)
    .map(([k, v]) => `${k}: ${String(v).slice(0, 60)}`)
    .join(" · ");
}

export default async function AdminActivity({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const { supabase } = await requireAdmin();
  const res = await adminRpc<Page<Event>>(supabase, "admin_list_audit", { p_limit: LIMIT, p_offset: (page - 1) * LIMIT });
  const data = asPage<Event>(res.data, LIMIT);
  if (!res.error) redirectIfPastEnd("/admin/activity", {}, page, data.total, LIMIT);
  return (
    <SectionCard title="Activity log" subtitle="Audit events from every user: research runs, edits, sends, settings and admin changes.">
      {res.error ? (
        <div className="p-4"><ErrorState message={res.error} retryHref="/admin/activity" /></div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500"><tr><Th>When</Th><Th>User</Th><Th>Action</Th><Th>Details</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-4 py-1.5 text-slate-500" title={e.created_at}>{timeAgo(e.created_at)}</td>
                    <td className="max-w-[200px] truncate px-4 py-1.5"><Link href={`/admin/users/${e.user_id}`} className="hover:underline">{e.email ?? "deleted user"}</Link></td>
                    <td className="whitespace-nowrap px-4 py-1.5 font-medium text-slate-700">{e.action}{e.entity ? <span className="font-normal text-slate-400"> · {e.entity}</span> : null}</td>
                    <td className="max-w-[460px] break-words px-4 py-1.5 text-slate-500">{metaSummary(e.meta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && <EmptyState title="No activity yet" />}
          </div>
          <Pager basePath="/admin/activity" params={{}} page={page} total={data.total} limit={LIMIT} />
        </>
      )}
    </SectionCard>
  );
}
