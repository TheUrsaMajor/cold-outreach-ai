import Link from "next/link";
import { notFound } from "next/navigation";
import { Stat, TIER_LABEL } from "@/components/ui";
import { EmptyState, ErrorState, SectionCard, Th, dateTime, duration, fmt, num, safeHref } from "@/components/admin/AdminUi";
import { OUTCOME_LABEL, RunStatus } from "@/components/admin/RunsTable";
import { adminRpc, requireAdmin, UUID_RE } from "@/lib/server/admin";

export const metadata = { title: "Run" };

type Fact = { fact?: string; source_url?: string };
type RunDetail = {
  run: { id: string; status: string; outcome: string | null; input_url: string; pages_found: number; pages_crawled: number; pages_failed: number; robots_blocked: number; facts: Fact[]; errors: unknown[]; duration_ms: number | null; started_at: string; finished_at: string | null };
  company: { id: string; domain: string; url: string; name: string | null; industry: string | null; status: string; description: string | null };
  user: { id: string | null; email: string | null };
  pages: { url: string; status_code: number | null; title: string | null; word_count: number | null; error: string | null }[];
  contacts: { kind: string; value: string; tier: string; confidence: string; is_valid: boolean }[];
  founders: { name: string; title: string | null }[];
  emails: { id: string; subject: string; body: string; to_email: string | null; provider: string | null; model: string | null; is_fallback_template: boolean; spam_score: number | null; status: string; created_at: string }[];
  ai_calls: { provider: string; model: string; attempt: number; success: boolean; error: string | null; prompt_tokens: number; completion_tokens: number; latency_ms: number; cost_usd: number; created_at: string }[];
};

const arr = <T,>(v: T[] | null | undefined): T[] => (Array.isArray(v) ? v : []);

export default async function AdminRun({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const res = await adminRpc<RunDetail | null>(supabase, "admin_run_detail", { p_run: id });
  if (res.error) return <ErrorState message={res.error} retryHref={`/admin/runs/${id}`} />;
  if (!res.data?.run) notFound();
  const { run, company, user } = res.data;
  const pages = arr(res.data.pages);
  const contacts = arr(res.data.contacts);
  const founders = arr(res.data.founders);
  const emails = arr(res.data.emails);
  const calls = arr(res.data.ai_calls);
  const facts = arr(run.facts);
  const errors = arr(run.errors).map((e) => (typeof e === "string" ? e : JSON.stringify(e)));
  const tokens = calls.reduce((n, c) => n + num(c.prompt_tokens) + num(c.completion_tokens), 0);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/runs" className="text-xs text-slate-500 hover:underline">← All runs</Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold text-slate-900">{company?.name || company?.domain}</h2>
          <RunStatus status={run.status} />
        </div>
        <p className="mt-1 text-xs text-slate-500">
          <a href={safeHref(run.input_url)} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{run.input_url}</a>
          {" · "}by {user?.id ? <Link href={`/admin/users/${user.id}`} className="text-indigo-600 hover:underline">{user.email ?? "user"}</Link> : "deleted user"}
          {" · "}started {dateTime(run.started_at)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Contact found" value={<span className="text-lg">{run.outcome ? OUTCOME_LABEL[run.outcome] ?? run.outcome : "—"}</span>} />
        <Stat label="Pages crawled" value={fmt(run.pages_crawled)} hint={`${fmt(run.pages_found)} found · ${fmt(run.pages_failed)} failed · ${fmt(run.robots_blocked)} robots-blocked`} />
        <Stat label="Duration" value={duration(run.duration_ms)} />
        <Stat label="AI calls" value={fmt(calls.length)} hint={`${fmt(calls.filter((c) => !c.success).length)} failed`} />
        <Stat label="Tokens" value={fmt(tokens)} />
        <Stat label="Emails drafted" value={fmt(emails.length)} />
      </div>

      {errors.length > 0 && (
        <div className="card border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="mb-1 font-medium">Errors during this run</div>
          <ul className="list-disc space-y-0.5 pl-4">{errors.slice(0, 20).map((e, i) => <li key={i} className="break-words">{e}</li>)}</ul>
        </div>
      )}

      <SectionCard title="AI calls (fallback chain)" subtitle="Each attempt in order. A failed attempt falls through to the next model.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500"><tr><Th>#</Th><Th>Model</Th><Th>Result</Th><Th>Tokens in / out</Th><Th>Latency</Th><Th>Cost</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {calls.map((c, i) => (
                <tr key={i}>
                  <td className="px-4 py-1.5 tabular-nums">{c.attempt}</td>
                  <td className="px-4 py-1.5"><div>{c.model}</div><div className="text-slate-400">{c.provider}</div></td>
                  <td className="max-w-[420px] break-words px-4 py-1.5">{c.success ? <span className="text-emerald-700">ok</span> : <span className="text-red-700">{c.error ?? "failed"}</span>}</td>
                  <td className="px-4 py-1.5 tabular-nums">{fmt(c.prompt_tokens)} / {fmt(c.completion_tokens)}</td>
                  <td className="px-4 py-1.5 tabular-nums">{duration(c.latency_ms)}</td>
                  <td className="px-4 py-1.5 tabular-nums">${num(c.cost_usd).toFixed(5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!calls.length && <EmptyState title="No AI calls for this run" hint="The run may have stopped before generation." />}
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Contacts and founders" subtitle="Current data for this prospect">
          <div className="space-y-3 p-4 text-sm">
            {founders.length > 0 && <div className="text-xs text-slate-600">Founders: {founders.map((f) => `${f.name}${f.title ? ` (${f.title})` : ""}`).join(", ")}</div>}
            {contacts.length ? (
              <ul className="space-y-1 text-xs">
                {contacts.slice(0, 30).map((c, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className={`break-all ${c.is_valid ? "text-slate-700" : "text-slate-400 line-through"}`}>{c.value}</span>
                    <span className="whitespace-nowrap text-slate-400">{TIER_LABEL[c.tier] ?? c.tier} · {c.confidence}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">No contacts found.</p>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Facts used for personalisation">
          {facts.length ? (
            <ul className="max-h-72 space-y-1.5 overflow-auto p-4 text-xs">
              {facts.slice(0, 40).map((f, i) => (
                <li key={i}>
                  <span className="text-slate-700">{f.fact}</span>
                  {safeHref(f.source_url) && <a href={safeHref(f.source_url)} target="_blank" rel="noopener noreferrer nofollow" className="ml-1 text-indigo-600 hover:underline">source</a>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No facts extracted" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Generated emails">
        {emails.length ? (
          <div className="divide-y divide-slate-100">
            {emails.map((e) => (
              <article key={e.id} className="p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>To {e.to_email ?? "(no address)"} · {e.is_fallback_template ? <span className="text-amber-700">template fallback</span> : e.model ?? "unknown model"} · spam score {e.spam_score ?? "—"}</span>
                  <span>{e.status} · {dateTime(e.created_at)}</span>
                </div>
                <div className="mt-1 font-medium text-slate-900">{e.subject}</div>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-sm text-slate-700">{e.body}</pre>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState title="No email drafted in this run" />
        )}
      </SectionCard>

      <SectionCard title={`Crawled pages (${fmt(pages.length)})`}>
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><Th>URL</Th><Th>Status</Th><Th>Words</Th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {pages.map((p, i) => (
                <tr key={i}>
                  <td className="max-w-[520px] px-4 py-1.5"><div className="truncate" title={p.url}>{p.title || p.url}</div>{p.error && <div className="text-red-600">{p.error}</div>}</td>
                  <td className="px-4 py-1.5 tabular-nums">{p.status_code ?? "—"}</td>
                  <td className="px-4 py-1.5 tabular-nums">{fmt(p.word_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!pages.length && <EmptyState title="No pages stored for this run" />}
        </div>
      </SectionCard>
    </div>
  );
}
