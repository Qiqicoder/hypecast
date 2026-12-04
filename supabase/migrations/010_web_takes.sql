-- Web takes (/make): anonymous submissions need abuse limits without accounts.
-- Apply in the Supabase SQL editor before setting WEB_TAKES_ENABLED=true.
-- Numbered 010 because 009_flash_stack.sql (branch builder/at-interaction) lands first.
-- The two migrations touch different tables, so either order is safe if that changes.
-- Do not schedule pg_cron from this file.
--
-- Buckets are already anonymised by the app (HMAC of the IP with a daily salt), so no
-- raw IP address is ever stored. Rows expire with their window and can be swept.

create table if not exists public.web_take_quota (
  bucket text not null,
  "window" text not null,
  hits integer not null default 0,
  expires_at timestamptz not null,
  primary key (bucket, "window")
);

create index if not exists web_take_quota_expires_idx on public.web_take_quota (expires_at);

alter table public.web_take_quota enable row level security;

-- admit_web_take(rules)
-- rules: [{ "name": "ip", "bucket": "ip:…", "window": "day:2026-12-04", "limit": 3, "expires_at": "…" }, …]
-- Returns {"ok": true} and charges every rule, or {"ok": false, "rule": <name>} and charges nothing.
--
-- Concurrency: one transaction-scoped advisory lock per (bucket, window), always taken in
-- sorted order. Two requests racing for the last slot serialise on the same lock, so only
-- one is admitted; the fixed order rules out deadlocks between requests that share buckets.
-- SECURITY DEFINER with a pinned search_path; only the service role (the app's server key)
-- may execute it. anon/authenticated cannot call it through PostgREST to burn quota.
create or replace function public.admit_web_take(rules jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rule jsonb;
  used integer;
begin
  for rule in
    select value from jsonb_array_elements(rules)
    order by value->>'bucket', value->>'window'
  loop
    perform pg_advisory_xact_lock(hashtextextended((rule->>'bucket') || '|' || (rule->>'window'), 0));
  end loop;

  delete from public.web_take_quota where expires_at < now() - interval '1 day';

  for rule in select value from jsonb_array_elements(rules) loop
    select hits into used
    from public.web_take_quota
    where bucket = rule->>'bucket' and "window" = rule->>'window';
    if coalesce(used, 0) >= (rule->>'limit')::integer then
      return jsonb_build_object('ok', false, 'rule', rule->>'name');
    end if;
  end loop;

  for rule in select value from jsonb_array_elements(rules) loop
    insert into public.web_take_quota (bucket, "window", hits, expires_at)
    values (rule->>'bucket', rule->>'window', 1, (rule->>'expires_at')::timestamptz)
    on conflict (bucket, "window") do update set hits = public.web_take_quota.hits + 1;
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admit_web_take(jsonb) from public, anon, authenticated;
grant execute on function public.admit_web_take(jsonb) to service_role;
revoke all on table public.web_take_quota from anon, authenticated;
