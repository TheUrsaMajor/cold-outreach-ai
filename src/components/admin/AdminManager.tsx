"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type AdminRow = { user_id: string; email: string | null; created_at: string; note: string | null; granted_by_email: string | null; last_sign_in_at: string | null };

async function readError(res: Response, fallback: string) {
  const body = await res.json().catch(() => null);
  return (body && typeof body.error === "string" && body.error) || fallback;
}

export function AddAdminForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !email.trim()) return;
        setBusy(true);
        setMsg(null);
        try {
          const res = await fetch("/api/admin/admins", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim(), note: note.trim() || undefined }) });
          if (!res.ok) {
            setMsg({ ok: false, text: await readError(res, "Couldn't add that admin. Please retry.") });
          } else {
            const data = await res.json().catch(() => ({}));
            setMsg({ ok: true, text: data.already_admin ? `${email.trim()} is already an admin.` : `${email.trim()} is now an admin.` });
            setEmail("");
            setNote("");
            router.refresh();
          }
        } catch {
          setMsg({ ok: false, text: "Network error. Check your connection and retry." });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="admin-email">Email of a registered user</label>
        <input id="admin-email" type="email" required className="input" placeholder="teammate@company.com" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="admin-note">Note (optional)</label>
        <input id="admin-note" className="input" placeholder="Why they need access" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </div>
      <button className="btn-primary" disabled={busy || !email.trim()}>{busy ? "Adding…" : "Add admin"}</button>
      {msg && <p className={`text-xs sm:col-span-3 ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p>}
    </form>
  );
}

export function RemoveAdminButton({ userId, email, isSelf, isLast }: { userId: string; email: string; isSelf: boolean; isLast: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (isLast) return <span className="text-xs text-slate-400" title="There must always be at least one admin.">Last admin</span>;
  return (
    <div className="flex flex-col items-end gap-1">
      {confirming ? (
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-600">{isSelf ? "Remove your own access?" : `Remove ${email}?`}</span>
          <button
            className="btn-danger px-2.5 py-1 text-xs"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                const res = await fetch(`/api/admin/admins/${userId}`, { method: "DELETE" });
                if (!res.ok) {
                  setErr(await readError(res, "Couldn't remove this admin. Please retry."));
                } else if (isSelf) {
                  router.replace("/");
                  router.refresh();
                  return;
                } else {
                  setConfirming(false);
                  router.refresh();
                }
              } catch {
                setErr("Network error. Please retry.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Removing…" : "Yes, remove"}
          </button>
          <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
        </div>
      ) : (
        <button className="btn-danger px-2.5 py-1 text-xs" onClick={() => setConfirming(true)}>Remove</button>
      )}
      {err && <span className="text-xs text-red-600" role="alert">{err}</span>}
    </div>
  );
}
