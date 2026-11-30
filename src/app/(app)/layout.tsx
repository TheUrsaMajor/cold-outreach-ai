import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await requireUser();
  if (!user) redirect("/login");
  // Only decides whether to show the Admin link; the admin pages check again themselves.
  const admin = await isAdmin(supabase);
  return (
    <AppShell email={user.email ?? ""} isAdmin={admin}>
      {children}
    </AppShell>
  );
}
