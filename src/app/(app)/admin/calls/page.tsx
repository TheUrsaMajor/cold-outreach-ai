import Link from "next/link";
import { timeAgo } from "@/components/ui";
import { EmptyState, ErrorState, Pager, SectionCard, Th, duration, fmt, num } from "@/components/admin/AdminUi";
import { adminRpc, asPage, pageParam, requireAdmin, strParam, UUID_RE, redirectIfPastEnd, type Page } from "@/lib/server/admin";

export const metadata = { title: "AI calls" };
const LIMIT = 50;
const PROVIDERS = ["", "groq", "gemini", "openrouter", "template"];

type Call = { id: string; created_at: string; provider: string; model: string; attempt: number; success: boolean; error: string | null; prompt_tokens: number; completion_tokens: number; latency_ms: number; cost_usd: number; run_id: string | null; user_id: string; email: string | null };

export default async function AdminCalls({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = pageParam(sp.page);
  const providerRaw = strParam(sp.provider, 20);
  const provider = PROVIDERS.includes(providerRaw) ? providerRaw : "";
  const failed = strParam(sp.failed, 1) === "1" ? "1" : "";
  const userRaw = strParam(sp.user, 36);
  const user = UUID_RE.test(userRaw) ? userRaw : "";
  const { supabase } = await requireAdmin();
  const res = await adminRpc<Page<Call>>(supabase, "admin_list_ai_calls", { p_user: user || null, p_provider: provider || null, p_failed_only: failed === "1", p_limit: LIMIT, p_offset: (page - 1) * LIMIT });
  const data = asPage<Call>(res.data, LIMIT);
  if (!res.error) redirectIfPastEnd("/admin/calls", { provider, failed, user }, page, data.total, LIMIT);

  return (
    <SectionCard
      title="AI calls"
      subtitle="Every model request, including failed attempts that fell back to the next model."
      action={
        <form className="flex flex-wrap items-center gap-2" action="/admin/calls">
          {user && <input type="hidden" name="user" value={user} />}
          <select name="provider" defaultValue={provider} className="input w-36 py-1.5" aria-label="Provider">
            {PROVIDERS.map((p) => <option key={p} value={p}>{p || "All providers"}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" name="failed" value="1" defaultChecked={failed === "1"} /> Failed only
          </label>
          <button className="btn-secondary py-1.5">Filter</button>
          {(provider || failed || user) && <Link href="/admin/calls" className="btn-ghost py-1.5">Clear</Link>}
        </form>
      }
    >
      {user && <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">Showing one user&apos;s calls. <Link href={`/admin/users/${user}`} className="text-indigo-600 hover:underline">Open user</Link></div>}
      {res.error ? (
        <div className="p-4"><ErrorState message={res.error} retryHref="/admin/calls" /></div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><Th>When</Th><Th>User</Th><Th>Model</Th><Th>Attempt</Th><Th>Result</Th><Th>Tokens in / out</Th><Th>Latency</Th><Th>Cost</Th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-4 py-1.5 text-slate-500" title={c.created_at}>{timeAgo(c.created_at)}</td>
                    <td className="max-w-[180px] truncate px-4 py-1.5"><Link href={`/admin/users/${c.user_id}`} className="hover:underline">{c.email ?? "deleted user"}</Link></td>
                    <td className="px-4 py-1.5"><div>{c.model}</div><div className="text-slate-400">{c.provider}</div></td>
                    <td className="px-4 py-1.5 tabular-nums">{c.attempt}</td>
                    <td className="max-w-[380px] break-words px-4 py-1.5">
                      {c.success ? <span className="text-emerald-700">ok</span> : <span className="text-red-700">{c.error ?? "failed"}</span>}
                      {c.run_id && <Link href={`/admin/runs/${c.run_id}`} className="ml-2 text-indigo-600 hover:underline">run</Link>}
                    </td>
                    <td className="px-4 py-1.5 tabular-nums">{fmt(c.prompt_tokens)} / {fmt(c.completion_tokens)}</td>
                    <td className="px-4 py-1.5 tabular-nums">{duration(c.latency_ms)}</td>
                    <td className="px-4 py-1.5 tabular-nums">${num(c.cost_usd).toFixed(5)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.rows.length && <EmptyState title={failed ? "No failed calls" : "No AI calls yet"} />}
          </div>
          <Pager basePath="/admin/calls" params={{ provider, failed, user }} page={page} total={data.total} limit={LIMIT} />
        </>
      )}
    </SectionCard>
  );
}
