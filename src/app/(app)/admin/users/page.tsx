import Link from "next/link";
import { timeAgo } from "@/components/ui";
import { AdminBadge, EmptyState, ErrorState, Pager, SectionCard, Th, fmt, num } from "@/components/admin/AdminUi";
import { adminRpc, asPage, pageParam, requireAdmin, strParam, redirectIfPastEnd, type Page } from "@/lib/server/admin";

export const metadata = { title: "Users" };
const LIMIT = 25;

type UserRow = { id: string; email: string | null; created_at: string; last_sign_in_at: string | null; confirmed: boolean; is_admin: boolean; companies: number; runs: number; runs_failed: number; last_run_at: string | null; emails: number; tokens: number };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const q = strParam(sp.q, 200);
  const { supabase } = await requireAdmin();
  const res = await adminRpc<Page<UserRow>>(supabase, "admin_list_users", { p_search: q || null, p_limit: LIMIT, p_offset: (page - 1) * LIMIT });
  const data = asPage<UserRow>(res.data, LIMIT);
  if (!res.error) redirectIfPastEnd("/admin/users", { q }, page, data.total, LIMIT);

  return (
    <SectionCard
      title="Registered users"
      subtitle="Everyone with an account, newest first. Open a user to see their runs, AI usage and activity."
      action={
        <form className="flex gap-2" action="/admin/users">
          <input name="q" defaultValue={q} className="input w-56 py-1.5" placeholder="Search by email or user ID" aria-label="Search users" maxLength={200} />
          <button className="btn-secondary py-1.5">Search</button>
          {q && <Link href="/admin/users" className="btn-ghost py-1.5">Clear</Link>}
        </form>
      }
    >
      {res.error ? (
        <div className="p-4"><ErrorState message={res.error} retryHref="/admin/users" /></div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr><Th>User</Th><Th>Signed up</Th><Th>Last sign-in</Th><Th>Prospects</Th><Th>Runs</Th><Th>Last run</Th><Th>Emails</Th><Th>Tokens</Th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link href={`/admin/users/${u.id}`} className="font-medium text-indigo-700 hover:underline">{u.email ?? "(no email)"}</Link>
                      <div className="mt-0.5 flex gap-1">
                        {u.is_admin && <AdminBadge />}
                        {!u.confirmed && <span className="badge bg-amber-100 text-amber-800">Unconfirmed</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{timeAgo(u.created_at)}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{timeAgo(u.last_sign_in_at)}</td>
                    <td className="px-4 py-2 tabular-nums">{fmt(u.companies)}</td>
                    <td className="px-4 py-2 tabular-nums">{fmt(u.runs)}{num(u.runs_failed) > 0 && <span className="ml-1 text-xs text-red-600">({fmt(u.runs_failed)} failed)</span>}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{timeAgo(u.last_run_at)}</td>
                    <td className="px-4 py-2 tabular-nums">{fmt(u.emails)}</td>
                    <td className="px-4 py-2 tabular-nums">{fmt(u.tokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && <EmptyState title={q ? "No users match that search" : "No users yet"} hint={q ? "Try part of the email address." : undefined} />}
          </div>
          <Pager basePath="/admin/users" params={{ q }} page={page} total={data.total} limit={LIMIT} />
        </>
      )}
    </SectionCard>
  );
}
