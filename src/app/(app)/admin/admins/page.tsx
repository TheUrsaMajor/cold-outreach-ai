import Link from "next/link";
import { timeAgo } from "@/components/ui";
import { EmptyState, ErrorState, SectionCard, Th, dateTime } from "@/components/admin/AdminUi";
import { AddAdminForm, RemoveAdminButton, type AdminRow } from "@/components/admin/AdminManager";
import { adminRpc, requireAdmin } from "@/lib/server/admin";

export const metadata = { title: "Admins" };

export default async function AdminAdmins() {
  const { supabase, user } = await requireAdmin();
  const res = await adminRpc<AdminRow[]>(supabase, "admin_list_admins");
  const rows = Array.isArray(res.data) ? res.data : [];
  return (
    <div className="space-y-6">
      <SectionCard title="Add an admin" subtitle="The person must already have an account (they sign up on the login page first). Admins can see every user's data and manage other admins.">
        <AddAdminForm />
      </SectionCard>
      <SectionCard title={`Admins (${rows.length})`} subtitle="Every grant and removal is written to the activity log. The last admin can't be removed.">
        {res.error ? (
          <div className="p-4"><ErrorState message={res.error} retryHref="/admin/admins" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><Th>Admin</Th><Th>Granted</Th><Th>Granted by</Th><Th>Last sign-in</Th><Th>{""}</Th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((a) => (
                  <tr key={a.user_id}>
                    <td className="px-4 py-2">
                      <Link href={`/admin/users/${a.user_id}`} className="font-medium text-indigo-700 hover:underline">{a.email ?? "(no email)"}</Link>
                      {a.user_id === user?.id && <span className="ml-2 text-xs text-slate-400">you</span>}
                      {a.note && <div className="text-xs text-slate-500">{a.note}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{dateTime(a.created_at)}</td>
                    <td className="px-4 py-2 text-xs text-slate-500">{a.granted_by_email ?? "initial setup"}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{timeAgo(a.last_sign_in_at)}</td>
                    <td className="px-4 py-2 text-right">
                      <RemoveAdminButton userId={a.user_id} email={a.email ?? "this admin"} isSelf={a.user_id === user?.id} isLast={rows.length <= 1} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <EmptyState title="No admins found" />}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
