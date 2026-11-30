import Link from "next/link";
import { Stat, StatusBadge, timeAgo } from "@/components/ui";
import { DailyBars } from "@/components/admin/DailyBars";
import { EmptyState, ErrorState, Meter, SectionCard, Th, duration, fmt, num, pct } from "@/components/admin/AdminUi";
import { adminRpc, requireAdmin } from "@/lib/server/admin";
import { FREE_TIER_LIMITS } from "@/lib/ai/pricing";
import { configuredChain } from "@/lib/ai/providers";

type Totals = Record<string, number>;
type Daily = { day: string; runs: number; runs_failed: number; signups: number; ai_calls: number; ai_failed: number; tokens: number };
type ModelRow = { provider: string; model: string; calls: number; ok: number; prompt_tokens: number; completion_tokens: number; tokens: number; avg_latency_ms: number; cost_usd: number; calls_24h: number; tokens_24h: number; rate_limited_24h: number; last_used: string | null };
type Peak = { provider: string; model: string; peak_rpm: number; peak_tpm: number };
type RecentError = { id: string; created_at: string; provider: string; model: string; error: string | null; email: string | null; user_id: string; run_id: string | null };
type Overview = { generated_at: string; days: number; totals: Totals; runs_by_status: Record<string, number>; runs_by_outcome: Record<string, number>; daily: Daily[]; models: ModelRow[]; peaks_24h: Peak[]; recent_errors: RecentError[] };

const RANGES = [7, 14, 30, 90];
const OUTCOME_LABEL: Record<string, string> = { founder_email: "Founder email found", company_email: "Company email found", other_contact: "Other contact only", none: "No contact found", unknown: "Unknown" };

export default async function AdminOverview({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const daysRaw = Number(Array.isArray(sp.days) ? sp.days[0] : sp.days);
  const days = RANGES.includes(daysRaw) ? daysRaw : 14;
  const { supabase } = await requireAdmin();
  const res = await adminRpc<Overview>(supabase, "admin_overview", { p_days: days });
  if (res.error || !res.data) return <ErrorState message={res.error ?? "No data returned."} retryHref={`/admin?days=${days}`} />;

  const o = res.data;
  const t = o.totals ?? {};
  const daily = Array.isArray(o.daily) ? o.daily : [];
  const models = Array.isArray(o.models) ? o.models : [];
  const peaks = new Map((Array.isArray(o.peaks_24h) ? o.peaks_24h : []).map((p) => [`${p.provider}:${p.model}`, p]));
  const errors = Array.isArray(o.recent_errors) ? o.recent_errors : [];
  const chain = configuredChain();

  // Headroom rows: every model in the configured chain (even unused) plus any model seen in logs with a known limit.
  const headroomKeys = new Map<string, { provider: string; model: string }>();
  for (const c of chain) headroomKeys.set(`${c.provider}:${c.model}`, c);
  for (const m of models) if (FREE_TIER_LIMITS[m.model]) headroomKeys.set(`${m.provider}:${m.model}`, m);
  const headroom = [...headroomKeys.values()]
    .map((k) => {
      const m = models.find((x) => x.provider === k.provider && x.model === k.model);
      const p = peaks.get(`${k.provider}:${k.model}`);
      return { ...k, lim: FREE_TIER_LIMITS[k.model], calls24: num(m?.calls_24h), tokens24: num(m?.tokens_24h), rl24: num(m?.rate_limited_24h), peakRpm: num(p?.peak_rpm), peakTpm: num(p?.peak_tpm) };
    })
    .sort((a, b) => (a.provider === "groq" ? -1 : 0) - (b.provider === "groq" ? -1 : 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">Updated {timeAgo(o.generated_at)} · all users · times in UTC</p>
        <div className="flex gap-1" role="group" aria-label="Date range">
          {RANGES.map((d) => (
            <Link key={d} href={`/admin?days=${d}`} className={`rounded-md px-2.5 py-1 text-xs ${d === days ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
              {d}d
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="Registered users" value={fmt(t.users)} hint={`${fmt(t.users_new_7d)} new · ${fmt(t.users_active_7d)} active (7d)`} />
        <Stat label="Research runs" value={fmt(t.runs)} hint={`${fmt(t.runs_24h)} in 24h${num(t.runs_running) ? ` · ${fmt(t.runs_running)} running` : ""}`} />
        <Stat label="Prospects" value={fmt(t.companies)} />
        <Stat label="Emails drafted" value={fmt(t.emails)} hint={`${fmt(t.emails_sent)} sent · ${fmt(t.emails_replied)} replied`} />
        <Stat label="Tokens" value={fmt(t.tokens)} hint={`${fmt(t.tokens_24h)} in 24h`} />
        <Stat label="Est. spend" value={`$${num(t.cost_usd).toFixed(4)}`} hint="At list prices; free tiers cost $0" />
        <Stat label="AI call error rate" value={pct(t.ai_failed, t.ai_calls)} hint={`${fmt(t.ai_failed)} of ${fmt(t.ai_calls)} model calls failed`} />
        <Stat label="Fallback rate" value={pct(t.first_try_failed, t.generations)} hint="Generations where the first model failed" />
        <Stat label="Template fallback" value={pct(t.template_used, t.generations)} hint={`${fmt(t.template_used)} of ${fmt(t.generations)} generations`} />
        <Stat label="Run failure rate" value={pct(o.runs_by_status?.failed, t.runs)} hint={`${fmt(o.runs_by_status?.failed)} failed · ${fmt(o.runs_by_status?.partial)} partial`} />
        <Stat label="Contact hit rate" value={pct(num(o.runs_by_outcome?.founder_email) + num(o.runs_by_outcome?.company_email), Object.values(o.runs_by_outcome ?? {}).reduce((a, b) => a + num(b), 0))} hint="Finished runs that found an email" />
        <Stat label="Admins" value={fmt(t.admins)} />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <DailyBars title="Research runs per day" unit="runs" points={daily.map((d) => ({ day: d.day, value: d.runs, failed: d.runs_failed }))} />
        <DailyBars title="AI model calls per day" unit="calls" points={daily.map((d) => ({ day: d.day, value: d.ai_calls, failed: d.ai_failed }))} />
        <DailyBars title="Tokens per day" unit="tokens" points={daily.map((d) => ({ day: d.day, value: d.tokens }))} />
      </div>

      <SectionCard title="Free-tier headroom (rolling 24h)" subtitle="Requests and tokens in the last 24 hours, and the busiest single minute, against each provider's published free limits. Groq first. Limits are approximate; check the provider console.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr><Th>Model</Th><Th>Requests / day</Th><Th>Tokens / day</Th><Th>Peak requests / min</Th><Th>Peak tokens / min</Th><Th>Rate limited (24h)</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {headroom.map((h) => (
                <tr key={`${h.provider}:${h.model}`}>
                  <td className="px-4 py-2"><div className="font-medium text-slate-800">{h.model}</div><div className="text-xs text-slate-400">{h.provider}{h.lim?.note ? ` · ${h.lim.note}` : ""}</div></td>
                  <td className="px-4 py-2"><Meter used={h.calls24} limit={h.lim?.rpd} label="req" /></td>
                  <td className="px-4 py-2"><Meter used={h.tokens24} limit={h.lim?.tpd} label="tok" /></td>
                  <td className="px-4 py-2"><Meter used={h.peakRpm} limit={h.lim?.rpm} label="rpm" /></td>
                  <td className="px-4 py-2"><Meter used={h.peakTpm} limit={h.lim?.tpm} label="tpm" /></td>
                  <td className="px-4 py-2 tabular-nums">{h.rl24 ? <span className="font-medium text-amber-700">{fmt(h.rl24)}</span> : <span className="text-slate-400">0</span>}</td>
                </tr>
              ))}
              {!headroom.length && <tr><td colSpan={6}><EmptyState title="No models configured" /></td></tr>}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Usage by provider and model" subtitle={`All time. Fallback order: ${chain.map((c) => c.model).join(" → ") || "none"} → template`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr><Th>Model</Th><Th>Calls</Th><Th>Success</Th><Th>Prompt tokens</Th><Th>Output tokens</Th><Th>Avg latency</Th><Th>Est. cost</Th><Th>Last used</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {models.map((m) => (
                <tr key={`${m.provider}:${m.model}`}>
                  <td className="px-4 py-2"><div className="font-medium text-slate-800">{m.model}</div><div className="text-xs text-slate-400">{m.provider}</div></td>
                  <td className="px-4 py-2 tabular-nums">{fmt(m.calls)}</td>
                  <td className="px-4 py-2 tabular-nums">{pct(m.ok, m.calls)}</td>
                  <td className="px-4 py-2 tabular-nums">{fmt(m.prompt_tokens)}</td>
                  <td className="px-4 py-2 tabular-nums">{fmt(m.completion_tokens)}</td>
                  <td className="px-4 py-2 tabular-nums">{duration(m.avg_latency_ms)}</td>
                  <td className="px-4 py-2 tabular-nums">${num(m.cost_usd).toFixed(4)}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{timeAgo(m.last_used)}</td>
                </tr>
              ))}
              {!models.length && <tr><td colSpan={8}><EmptyState title="No AI calls yet" hint="Usage appears here after the first research run." /></td></tr>}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Runs by status and outcome">
          <div className="grid grid-cols-2 gap-4 p-4 text-sm">
            <ul className="space-y-1.5">
              {Object.entries(o.runs_by_status ?? {}).sort((a, b) => num(b[1]) - num(a[1])).map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-2"><StatusBadge status={k === "completed" ? "researched" : k === "running" ? "researching" : k} /><span className="tabular-nums">{fmt(v)}</span></li>
              ))}
              {!Object.keys(o.runs_by_status ?? {}).length && <li className="text-xs text-slate-400">No runs yet</li>}
            </ul>
            <ul className="space-y-1.5">
              {Object.entries(o.runs_by_outcome ?? {}).sort((a, b) => num(b[1]) - num(a[1])).map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-2"><span className="text-slate-600">{OUTCOME_LABEL[k] ?? k}</span><span className="tabular-nums">{fmt(v)}</span></li>
              ))}
            </ul>
          </div>
        </SectionCard>

        <SectionCard title="Latest AI errors" action={<Link href="/admin/calls?failed=1" className="text-xs font-medium text-indigo-600 hover:underline">All failed calls</Link>}>
          {errors.length ? (
            <ul className="max-h-72 divide-y divide-slate-100 overflow-auto text-xs">
              {errors.map((e) => (
                <li key={e.id} className="px-4 py-2">
                  <div className="flex justify-between gap-2 text-slate-500"><span>{e.model} · {e.email ?? "deleted user"}</span><span className="whitespace-nowrap">{timeAgo(e.created_at)}</span></div>
                  <div className="mt-0.5 break-words text-red-700">{e.error ?? "failed"}</div>
                  {e.run_id && <Link href={`/admin/runs/${e.run_id}`} className="text-indigo-600 hover:underline">Open run</Link>}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No AI errors recorded" />
          )}
        </SectionCard>
      </div>

      <SectionCard title="Daily breakdown" subtitle="The numbers behind the charts above">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500">
              <tr><Th>Day (UTC)</Th><Th>Sign-ups</Th><Th>Runs</Th><Th>Failed runs</Th><Th>AI calls</Th><Th>Failed calls</Th><Th>Tokens</Th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {[...daily].reverse().map((d) => (
                <tr key={d.day}>
                  <td className="px-4 py-1.5">{d.day}</td>
                  <td className="px-4 py-1.5">{fmt(d.signups)}</td>
                  <td className="px-4 py-1.5">{fmt(d.runs)}</td>
                  <td className="px-4 py-1.5">{fmt(d.runs_failed)}</td>
                  <td className="px-4 py-1.5">{fmt(d.ai_calls)}</td>
                  <td className="px-4 py-1.5">{fmt(d.ai_failed)}</td>
                  <td className="px-4 py-1.5">{fmt(d.tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
