import { adminRpc, requireAdmin, UUID_RE } from "@/lib/server/admin";
import { assertSameOrigin, HttpError, jsonError } from "@/lib/server/common";

export const dynamic = "force-dynamic";

/** Revoke admin. The database function refuses to remove the last admin. */
export async function DELETE(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  try {
    assertSameOrigin(req);
    const { userId } = await params;
    if (!UUID_RE.test(userId)) throw new HttpError(400, "Invalid user id.");
    const { supabase, user, admin } = await requireAdmin();
    if (!user) throw new HttpError(401, "Please sign in.");
    if (!admin) throw new HttpError(403, "You need admin access for this.");
    const res = await adminRpc<{ user_id: string; removed: boolean }>(supabase, "admin_remove", { p_user: userId });
    if (res.error) {
      const status = res.code === "23514" ? 409 : res.code === "42501" ? 403 : 500;
      throw new HttpError(status, res.error);
    }
    return Response.json({ ok: true, ...res.data, self: userId === user.id });
  } catch (e) {
    return jsonError(e);
  }
}
