-- Admin roles and the admin dashboard's read functions.
--
-- Security model
--  * public.admins holds who is an admin. Clients cannot write it: RLS has no
--    insert/update/delete policy, so changes only happen through the
--    admin_add / admin_remove functions below, which check the caller first.
--  * Every admin_* function is SECURITY DEFINER (so it can read across users and
--    auth.users) and starts by calling private_assert_admin(), which raises
--    42501 unless auth.uid() is in public.admins. The app never needs the
--    service-role key.
--  * The last admin can never be removed (table lock + count check).

-- ------------------------------------------------------------------ admins
create table if not exists public.admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  granted_by  uuid references auth.users(id) on delete set null,
  note        text check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);
create index if not exists admins_granted_by_idx on public.admins (granted_by);
alter table public.admins enable row level security;
revoke all on public.admins from anon;
revoke insert, update, delete, truncate on public.admins from authenticated;

create or replace function public.is_admin(p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select p_uid is not null and exists (select 1 from public.admins a where a.user_id = p_uid);
$$;

drop policy if exists admins_select_admin on public.admins;
create policy admins_select_admin on public.admins for select to authenticated
  using ((select public.is_admin()));

create or replace function public.private_assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Admins only' using errcode = '42501';
  end if;
end; $$;

-- Indexes for cross-user admin listings.
create index if not exists research_runs_started_idx on public.research_runs (started_at desc);
create index if not exists ai_usage_created_idx on public.ai_usage_logs (created_at desc);
create index if not exists audit_created_idx on public.audit_logs (created_at desc);

-- ------------------------------------------------------------- overview
create or replace function public.admin_overview(p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d int := greatest(1, least(coalesce(p_days, 14), 90));
  since timestamptz := date_trunc('day', now()) - make_interval(days => d - 1);
  res jsonb;
begin
  perform public.private_assert_admin();
  select jsonb_build_object(
    'generated_at', now(),
    'days', d,
    'totals', jsonb_build_object(
      'users',            (select count(*) from auth.users),
      'users_new_7d',     (select count(*) from auth.users where created_at >= now() - interval '7 days'),
      'users_active_7d',  (select count(distinct owner_id) from public.research_runs where started_at >= now() - interval '7 days'),
      'admins',           (select count(*) from public.admins),
      'companies',        (select count(*) from public.companies),
      'runs',             (select count(*) from public.research_runs),
      'runs_24h',         (select count(*) from public.research_runs where started_at >= now() - interval '24 hours'),
      'runs_running',     (select count(*) from public.research_runs where status = 'running'),
      'emails',           (select count(*) from public.outreach_emails),
      'emails_sent',      (select count(*) from public.outreach_emails where status in ('sent','replied','bounced')),
      'emails_replied',   (select count(*) from public.outreach_emails where status = 'replied'),
      'ai_calls',         (select count(*) from public.ai_usage_logs where provider <> 'template'),
      'ai_failed',        (select count(*) from public.ai_usage_logs where provider <> 'template' and not success),
      'generations',      (select count(*) from public.ai_usage_logs where attempt = 1),
      'first_try_failed', (select count(*) from public.ai_usage_logs where attempt = 1 and not success),
      'template_used',    (select count(*) from public.ai_usage_logs where provider = 'template'),
      'tokens',           (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs),
      'tokens_24h',       (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs where created_at >= now() - interval '24 hours'),
      'cost_usd',         (select coalesce(sum(cost_usd), 0) from public.ai_usage_logs)
    ),
    'runs_by_status', coalesce((
      select jsonb_object_agg(status, n) from (select status, count(*) n from public.research_runs group by status) s), '{}'::jsonb),
    'runs_by_outcome', coalesce((
      select jsonb_object_agg(coalesce(outcome, 'unknown'), n) from (select outcome, count(*) n from public.research_runs where status <> 'running' group by outcome) s), '{}'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', to_char(g.day, 'YYYY-MM-DD'),
        'runs', (select count(*) from public.research_runs r where r.started_at >= g.day and r.started_at < g.day + interval '1 day'),
        'runs_failed', (select count(*) from public.research_runs r where r.status = 'failed' and r.started_at >= g.day and r.started_at < g.day + interval '1 day'),
        'signups', (select count(*) from auth.users u where u.created_at >= g.day and u.created_at < g.day + interval '1 day'),
        'ai_calls', (select count(*) from public.ai_usage_logs l where l.provider <> 'template' and l.created_at >= g.day and l.created_at < g.day + interval '1 day'),
        'ai_failed', (select count(*) from public.ai_usage_logs l where l.provider <> 'template' and not l.success and l.created_at >= g.day and l.created_at < g.day + interval '1 day'),
        'tokens', (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs l where l.created_at >= g.day and l.created_at < g.day + interval '1 day')
      ) order by g.day)
      from generate_series(since, date_trunc('day', now()), interval '1 day') g(day)), '[]'::jsonb),
    'models', coalesce((
      select jsonb_agg(m order by (m->>'calls')::int desc) from (
        select jsonb_build_object(
          'provider', provider, 'model', model,
          'calls', count(*),
          'ok', count(*) filter (where success),
          'prompt_tokens', coalesce(sum(prompt_tokens), 0),
          'completion_tokens', coalesce(sum(completion_tokens), 0),
          'tokens', coalesce(sum(total_tokens), 0),
          'avg_latency_ms', coalesce(round(avg(latency_ms) filter (where success)), 0),
          'cost_usd', coalesce(sum(cost_usd), 0),
          'calls_24h', count(*) filter (where created_at >= now() - interval '24 hours'),
          'tokens_24h', coalesce(sum(total_tokens) filter (where created_at >= now() - interval '24 hours'), 0),
          'rate_limited_24h', count(*) filter (where not success and created_at >= now() - interval '24 hours' and error ilike '%rate_limit%'),
          'last_used', max(created_at)
        ) m
        from public.ai_usage_logs group by provider, model
      ) x), '[]'::jsonb),
    -- Busiest minute in the last 24h per model, for RPM / TPM headroom.
    'peaks_24h', coalesce((
      select jsonb_agg(jsonb_build_object('provider', provider, 'model', model, 'peak_rpm', peak_rpm, 'peak_tpm', peak_tpm))
      from (
        select provider, model, max(n) peak_rpm, max(t) peak_tpm from (
          select provider, model, date_trunc('minute', created_at) mi, count(*) n, coalesce(sum(total_tokens), 0) t
          from public.ai_usage_logs where created_at >= now() - interval '24 hours' and provider <> 'template'
          group by 1, 2, 3
        ) per_minute group by 1, 2
      ) p), '[]'::jsonb),
    'recent_errors', coalesce((
      select jsonb_agg(e) from (
        select jsonb_build_object('id', l.id, 'created_at', l.created_at, 'provider', l.provider, 'model', l.model,
               'error', left(l.error, 300), 'email', u.email, 'user_id', l.owner_id, 'run_id', l.run_id) e
        from public.ai_usage_logs l left join auth.users u on u.id = l.owner_id
        where not l.success order by l.created_at desc limit 10
      ) z), '[]'::jsonb)
  ) into res;
  return res;
end; $$;

-- ---------------------------------------------------------------- users
create or replace function public.admin_list_users(p_search text default null, p_limit int default 25, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim int := greatest(1, least(coalesce(p_limit, 25), 100));
  off int := greatest(0, coalesce(p_offset, 0));
  q text := nullif(trim(coalesce(p_search, '')), '');
  total int;
  rows jsonb;
begin
  perform public.private_assert_admin();
  select count(*) into total from auth.users u where q is null or u.email ilike '%' || q || '%' or u.id::text = q;
  select coalesce(jsonb_agg(r order by r_created desc), '[]'::jsonb) into rows from (
    select u.created_at r_created, jsonb_build_object(
      'id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
      'confirmed', u.email_confirmed_at is not null,
      'is_admin', exists (select 1 from public.admins a where a.user_id = u.id),
      'companies', (select count(*) from public.companies c where c.owner_id = u.id),
      'runs', (select count(*) from public.research_runs r where r.owner_id = u.id),
      'runs_failed', (select count(*) from public.research_runs r where r.owner_id = u.id and r.status = 'failed'),
      'last_run_at', (select max(started_at) from public.research_runs r where r.owner_id = u.id),
      'emails', (select count(*) from public.outreach_emails o where o.owner_id = u.id),
      'tokens', (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs l where l.owner_id = u.id)
    ) r
    from auth.users u
    where q is null or u.email ilike '%' || q || '%' or u.id::text = q
    order by u.created_at desc limit lim offset off
  ) s;
  return jsonb_build_object('total', total, 'limit', lim, 'offset', off, 'rows', rows);
end; $$;

create or replace function public.admin_user_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  perform public.private_assert_admin();
  select jsonb_build_object(
    'id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
    'confirmed', u.email_confirmed_at is not null,
    'provider', u.raw_app_meta_data->>'provider',
    'full_name', u.raw_user_meta_data->>'full_name',
    'sender', u.raw_user_meta_data->'sender',
    'is_admin', exists (select 1 from public.admins a where a.user_id = u.id),
    'stats', jsonb_build_object(
      'companies', (select count(*) from public.companies c where c.owner_id = u.id),
      'runs', (select count(*) from public.research_runs r where r.owner_id = u.id),
      'runs_by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from public.research_runs r where r.owner_id = u.id group by status) s), '{}'::jsonb),
      'contacts', (select count(*) from public.contacts c where c.owner_id = u.id),
      'founder_emails', (select count(*) from public.contacts c where c.owner_id = u.id and c.tier = 'founder_email'),
      'emails', (select count(*) from public.outreach_emails o where o.owner_id = u.id),
      'emails_sent', (select count(*) from public.outreach_emails o where o.owner_id = u.id and o.status in ('sent','replied','bounced')),
      'ai_calls', (select count(*) from public.ai_usage_logs l where l.owner_id = u.id and l.provider <> 'template'),
      'ai_failed', (select count(*) from public.ai_usage_logs l where l.owner_id = u.id and l.provider <> 'template' and not l.success),
      'tokens', (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs l where l.owner_id = u.id),
      'cost_usd', (select coalesce(sum(cost_usd), 0) from public.ai_usage_logs l where l.owner_id = u.id)
    ),
    'recent_activity', coalesce((select jsonb_agg(a) from (
      select jsonb_build_object('action', action, 'entity', entity, 'entity_id', entity_id, 'meta', meta, 'created_at', created_at) a
      from public.audit_logs where owner_id = u.id order by created_at desc limit 15) z), '[]'::jsonb)
  ) into res
  from auth.users u where u.id = p_user;
  return res; -- null when the user does not exist
end; $$;

-- ----------------------------------------------------------------- runs
create or replace function public.admin_list_runs(p_user uuid default null, p_status text default null, p_search text default null, p_limit int default 25, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim int := greatest(1, least(coalesce(p_limit, 25), 100));
  off int := greatest(0, coalesce(p_offset, 0));
  st text := nullif(trim(coalesce(p_status, '')), '');
  q text := nullif(trim(coalesce(p_search, '')), '');
  total int;
  rows jsonb;
begin
  perform public.private_assert_admin();
  select count(*) into total
  from public.research_runs r join public.companies c on c.id = r.company_id
  where (p_user is null or r.owner_id = p_user) and (st is null or r.status = st)
    and (q is null or c.domain ilike '%' || q || '%' or c.name ilike '%' || q || '%');
  select coalesce(jsonb_agg(x order by x_started desc), '[]'::jsonb) into rows from (
    select r.started_at x_started, jsonb_build_object(
      'id', r.id, 'status', r.status, 'outcome', r.outcome, 'started_at', r.started_at, 'finished_at', r.finished_at,
      'duration_ms', r.duration_ms, 'pages_crawled', r.pages_crawled, 'pages_failed', r.pages_failed,
      'errors', jsonb_array_length(case when jsonb_typeof(r.errors) = 'array' then r.errors else '[]'::jsonb end),
      'ai_profile', r.ai_profile,
      'company_id', c.id, 'domain', c.domain, 'company_name', c.name,
      'user_id', r.owner_id, 'email', u.email,
      'tokens', (select coalesce(sum(total_tokens), 0) from public.ai_usage_logs l where l.run_id = r.id)
    ) x
    from public.research_runs r
    join public.companies c on c.id = r.company_id
    left join auth.users u on u.id = r.owner_id
    where (p_user is null or r.owner_id = p_user) and (st is null or r.status = st)
      and (q is null or c.domain ilike '%' || q || '%' or c.name ilike '%' || q || '%')
    order by r.started_at desc limit lim offset off
  ) s;
  return jsonb_build_object('total', total, 'limit', lim, 'offset', off, 'rows', rows);
end; $$;

create or replace function public.admin_run_detail(p_run uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  perform public.private_assert_admin();
  select jsonb_build_object(
    'run', to_jsonb(r) - 'sources',
    'company', jsonb_build_object('id', c.id, 'domain', c.domain, 'url', c.url, 'name', c.name, 'industry', c.industry, 'status', c.status, 'description', c.description),
    'user', jsonb_build_object('id', u.id, 'email', u.email),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('url', p.url, 'status_code', p.status_code, 'title', p.title, 'word_count', p.word_count, 'error', p.error) order by p.fetched_at)
                       from public.crawled_pages p where p.run_id = r.id), '[]'::jsonb),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'value', k.value, 'tier', k.tier, 'confidence', k.confidence, 'is_valid', k.is_valid) order by k.rank)
                          from public.contacts k where k.company_id = c.id), '[]'::jsonb),
    'founders', coalesce((select jsonb_agg(jsonb_build_object('name', f.name, 'title', f.title)) from public.founders f where f.company_id = c.id), '[]'::jsonb),
    'emails', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'subject', o.subject, 'body', o.body, 'to_email', o.to_email, 'provider', o.provider, 'model', o.model, 'is_fallback_template', o.is_fallback_template, 'spam_score', o.spam_score, 'status', o.status, 'created_at', o.created_at) order by o.created_at desc)
                        from public.outreach_emails o where o.run_id = r.id), '[]'::jsonb),
    'ai_calls', coalesce((select jsonb_agg(jsonb_build_object('provider', l.provider, 'model', l.model, 'attempt', l.attempt, 'success', l.success, 'error', left(l.error, 400), 'prompt_tokens', l.prompt_tokens, 'completion_tokens', l.completion_tokens, 'latency_ms', l.latency_ms, 'cost_usd', l.cost_usd, 'created_at', l.created_at) order by l.created_at, l.attempt)
                          from public.ai_usage_logs l where l.run_id = r.id), '[]'::jsonb)
  ) into res
  from public.research_runs r
  join public.companies c on c.id = r.company_id
  left join auth.users u on u.id = r.owner_id
  where r.id = p_run;
  return res;
end; $$;

-- ----------------------------------------------------------- AI calls log
create or replace function public.admin_list_ai_calls(p_user uuid default null, p_provider text default null, p_failed_only boolean default false, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim int := greatest(1, least(coalesce(p_limit, 50), 100));
  off int := greatest(0, coalesce(p_offset, 0));
  pv text := nullif(trim(coalesce(p_provider, '')), '');
  total int;
  rows jsonb;
begin
  perform public.private_assert_admin();
  select count(*) into total from public.ai_usage_logs l
  where (p_user is null or l.owner_id = p_user) and (pv is null or l.provider = pv) and (not coalesce(p_failed_only, false) or not l.success);
  select coalesce(jsonb_agg(x order by x_at desc), '[]'::jsonb) into rows from (
    select l.created_at x_at, jsonb_build_object(
      'id', l.id, 'created_at', l.created_at, 'provider', l.provider, 'model', l.model, 'attempt', l.attempt,
      'success', l.success, 'error', left(l.error, 300), 'prompt_tokens', l.prompt_tokens, 'completion_tokens', l.completion_tokens,
      'latency_ms', l.latency_ms, 'cost_usd', l.cost_usd, 'run_id', l.run_id, 'user_id', l.owner_id, 'email', u.email
    ) x
    from public.ai_usage_logs l left join auth.users u on u.id = l.owner_id
    where (p_user is null or l.owner_id = p_user) and (pv is null or l.provider = pv) and (not coalesce(p_failed_only, false) or not l.success)
    order by l.created_at desc limit lim offset off
  ) s;
  return jsonb_build_object('total', total, 'limit', lim, 'offset', off, 'rows', rows);
end; $$;

-- ------------------------------------------------------- admin management
create or replace function public.admin_list_admins()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.private_assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'user_id', a.user_id, 'email', u.email, 'created_at', a.created_at, 'note', a.note,
      'granted_by', a.granted_by, 'granted_by_email', g.email, 'last_sign_in_at', u.last_sign_in_at
    ) order by a.created_at)
    from public.admins a join auth.users u on u.id = a.user_id left join auth.users g on g.id = a.granted_by), '[]'::jsonb);
end; $$;

create or replace function public.admin_add(p_email text, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  target uuid;
  e text := lower(trim(coalesce(p_email, '')));
begin
  perform public.private_assert_admin();
  if e = '' or char_length(e) > 320 or position('@' in e) = 0 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  select id into target from auth.users where lower(email) = e limit 1;
  if target is null then
    raise exception 'No registered user has that email. They need to sign up first.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.admins where user_id = target) then
    return jsonb_build_object('user_id', target, 'email', e, 'already_admin', true);
  end if;
  insert into public.admins (user_id, granted_by, note) values (target, auth.uid(), left(nullif(trim(coalesce(p_note, '')), ''), 200));
  insert into public.audit_logs (owner_id, action, entity, entity_id, meta)
  values (auth.uid(), 'admin.grant', 'user', target::text, jsonb_build_object('email', e));
  return jsonb_build_object('user_id', target, 'email', e, 'already_admin', false);
end; $$;

create or replace function public.admin_remove(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare remaining int; e text;
begin
  perform public.private_assert_admin();
  -- Serialise admin removals so two admins removing each other cannot leave zero.
  lock table public.admins in share row exclusive mode;
  if not exists (select 1 from public.admins where user_id = p_user) then
    return jsonb_build_object('user_id', p_user, 'removed', false);
  end if;
  select count(*) into remaining from public.admins where user_id <> p_user;
  if remaining < 1 then
    raise exception 'You cannot remove the last admin. Add another admin first.' using errcode = '23514';
  end if;
  select email into e from auth.users where id = p_user;
  delete from public.admins where user_id = p_user;
  insert into public.audit_logs (owner_id, action, entity, entity_id, meta)
  values (auth.uid(), 'admin.revoke', 'user', p_user::text, jsonb_build_object('email', e));
  return jsonb_build_object('user_id', p_user, 'removed', true);
end; $$;

-- Recent audit events across all users.
create or replace function public.admin_list_audit(p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  lim int := greatest(1, least(coalesce(p_limit, 50), 100));
  off int := greatest(0, coalesce(p_offset, 0));
begin
  perform public.private_assert_admin();
  return jsonb_build_object('total', (select count(*) from public.audit_logs), 'limit', lim, 'offset', off,
    'rows', coalesce((select jsonb_agg(x order by x_at desc) from (
      select a.created_at x_at, jsonb_build_object('id', a.id, 'created_at', a.created_at, 'action', a.action, 'entity', a.entity,
             'entity_id', a.entity_id, 'meta', a.meta, 'user_id', a.owner_id, 'email', u.email) x
      from public.audit_logs a left join auth.users u on u.id = a.owner_id
      order by a.created_at desc limit lim offset off) s), '[]'::jsonb));
end; $$;

-- ---------------------------------------------------------------- grants
do $$
declare f text;
begin
  foreach f in array array[
    'is_admin(uuid)', 'private_assert_admin()', 'admin_overview(int)', 'admin_list_users(text,int,int)',
    'admin_user_detail(uuid)', 'admin_list_runs(uuid,text,text,int,int)', 'admin_run_detail(uuid)',
    'admin_list_ai_calls(uuid,text,boolean,int,int)', 'admin_list_admins()', 'admin_add(text,text)',
    'admin_remove(uuid)', 'admin_list_audit(int,int)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ------------------------------------------------------------------ seed
-- Bootstrap the first admin once, by hand, in the Supabase SQL editor
-- (kept out of the repo so no personal email is committed):
--   insert into public.admins (user_id, note)
--   select id, 'First admin' from auth.users where lower(email) = 'you@example.com';
-- After that, admins add and remove each other from /admin/admins.
