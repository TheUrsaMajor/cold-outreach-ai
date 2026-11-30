import { z } from "zod";
import { adminRpc, requireAdmin } from "@/lib/server/admin";
import { assertSameOrigin, HttpError, jsonError } from "@/lib/server/common";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(320),
  note: z.string().trim().max(200).optional(),
});

/** Grant admin to an existing user by email. The database function re-checks that the caller is an admin. */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const { supabase, user, admin } = await requireAdmin();
    if (!user) throw new HttpError(401, "Please sign in.");
    if (!admin) throw new HttpError(403, "You need admin access for this.");
    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
    const res = await adminRpc<{ user_id: string; email: string; already_admin: boolean }>(supabase, "admin_add", { p_email: parsed.data.email, p_note: parsed.data.note ?? null });
    if (res.error) {
      const status = res.code === "P0002" ? 404 : res.code === "22023" ? 400 : res.code === "42501" ? 403 : 500;
      throw new HttpError(status, res.error);
    }
    return Response.json({ ok: true, ...res.data });
  } catch (e) {
    return jsonError(e);
  }
}
