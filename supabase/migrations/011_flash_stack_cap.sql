-- Race-safe 5-item cap for flash_stack_items (specs/04 §4.1: stack max 5).
-- Idempotent. Apply after 009_flash_stack.sql and 010_web_takes.sql. Do not schedule pg_cron from this file.
--
-- Two layers:
-- 1. A BEFORE INSERT trigger that takes a per-user advisory lock (transaction scoped) and rejects a
--    6th active item, so ANY insert path (table insert or RPC) is capped.
-- 2. save_flash_stack_item(): one atomic call that returns saved | already | full plus the count,
--    used by the app so concurrent saves get a deterministic answer.

create or replace function public.flash_stack_enforce_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  active_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('flash_stack:' || new.x_user_id)::bigint);
  -- Re-saving the same post is a no-op handled by the unique (x_user_id, post_id) constraint.
  if exists (
    select 1 from public.flash_stack_items
    where x_user_id = new.x_user_id and post_id = new.post_id
  ) then
    return new;
  end if;
  select count(*) into active_count
  from public.flash_stack_items
  where x_user_id = new.x_user_id and expires_at > now();
  if active_count >= 5 then
    raise exception 'flash_stack_full' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists flash_stack_cap on public.flash_stack_items;
create trigger flash_stack_cap
  before insert on public.flash_stack_items
  for each row execute function public.flash_stack_enforce_cap();

create or replace function public.save_flash_stack_item(
  p_id uuid,
  p_x_user_id text,
  p_handle text,
  p_post_id text,
  p_url text,
  p_author text,
  p_excerpt text,
  p_lens text,
  p_angle_text text,
  p_saved_at timestamptz,
  p_expires_at timestamptz
)
returns table (result text, item_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  active_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('flash_stack:' || p_x_user_id)::bigint);
  delete from public.flash_stack_items
    where x_user_id = p_x_user_id and expires_at <= now();

  if exists (
    select 1 from public.flash_stack_items
    where x_user_id = p_x_user_id and post_id = p_post_id
  ) then
    select count(*) into active_count from public.flash_stack_items where x_user_id = p_x_user_id;
    return query select 'already'::text, active_count;
    return;
  end if;

  select count(*) into active_count from public.flash_stack_items where x_user_id = p_x_user_id;
  if active_count >= 5 then
    return query select 'full'::text, active_count;
    return;
  end if;

  insert into public.flash_stack_items
    (id, x_user_id, handle, post_id, url, author, excerpt, lens, angle_text, saved_at, expires_at)
  values
    (p_id, p_x_user_id, coalesce(p_handle, ''), p_post_id, coalesce(p_url, ''), coalesce(p_author, ''),
     coalesce(p_excerpt, ''), p_lens, p_angle_text, coalesce(p_saved_at, now()), p_expires_at);

  return query select 'saved'::text, active_count + 1;
end;
$$;

revoke all on function public.save_flash_stack_item(uuid, text, text, text, text, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.save_flash_stack_item(uuid, text, text, text, text, text, text, text, text, timestamptz, timestamptz) to service_role;

-- Supabase default privileges grant EXECUTE on new public functions to anon/authenticated directly,
-- so revoke those too (same lockdown as admit_web_take in 010). The trigger function needs no
-- direct EXECUTE grant: triggers run it regardless of the caller's function privileges.
revoke all on function public.flash_stack_enforce_cap() from public, anon, authenticated;

-- Same lockdown for the table itself (RLS is enabled with no policies, and the app uses the service role).
revoke all on table public.flash_stack_items from anon, authenticated;
