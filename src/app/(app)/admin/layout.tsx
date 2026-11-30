import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { requireAdmin } from "@/lib/server/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, admin } = await requireAdmin();
  if (!user) redirect("/login?next=/admin");
  // Non-admins get a plain 404 so the admin area isn't advertised.
  if (!admin) notFound();
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold text-slate-900">Admin</h1>
          <span className="badge bg-violet-100 text-violet-800">Restricted</span>
        </div>
        <p className="mt-1 text-sm text-slate-500">Workspace-wide view of users, research runs and AI usage. Only admins can open these pages; every query is re-checked in the database.</p>
      </div>
      <AdminNav />
      {children}
    </div>
  );
}
