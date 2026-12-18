-- Require explicit per-member consent before any durable live operation.
create table public.strat_meet_live_sync_consents_v2 (
  session_id uuid not null references public.strat_meet_sessions_v2(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.strat_meet_live_sync_consents_v2 enable row level security;
create policy "strat meet v2 members read own sync consent"
  on public.strat_meet_live_sync_consents_v2 for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.strat_meet_live_sync_consents_v2 from anon, authenticated;
grant select on public.strat_meet_live_sync_consents_v2 to authenticated;

create or replace function private.strat_meet_set_live_sync_consent_v2(
  p_session_id uuid, p_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_status text;
begin
  if v_user_id is null then raise exception 'authentication_required'; end if;
  select team_id, status into v_team_id, v_status
  from public.strat_meet_sessions_v2 where id = p_session_id;
  if not found then raise exception 'meeting_not_found'; end if;
  if not private.strat_meet_is_team_member(v_team_id, v_user_id) then
    raise exception 'team_membership_required';
  end if;
  if v_status <> 'active' then raise exception 'meeting_ended'; end if;

  if p_confirmed then
    insert into public.strat_meet_live_sync_consents_v2(session_id, user_id, confirmed_at)
    values (p_session_id, v_user_id, now())
    on conflict (session_id, user_id) do update set confirmed_at = excluded.confirmed_at;
  else
    delete from public.strat_meet_live_sync_consents_v2
    where session_id = p_session_id and user_id = v_user_id;
  end if;
  return jsonb_build_object('confirmed', p_confirmed, 'session_id', p_session_id);
end;
$$;
revoke all on function private.strat_meet_set_live_sync_consent_v2(uuid, boolean) from public, anon, authenticated;
grant execute on function private.strat_meet_set_live_sync_consent_v2(uuid, boolean) to authenticated;

create or replace function public.strat_meet_set_live_sync_consent_v2(
  p_session_id uuid, p_confirmed boolean
)
returns jsonb
language sql
security invoker
set search_path = pg_catalog, public, private
as $$ select private.strat_meet_set_live_sync_consent_v2(p_session_id, p_confirmed); $$;
revoke all on function public.strat_meet_set_live_sync_consent_v2(uuid, boolean) from public, anon;
grant execute on function public.strat_meet_set_live_sync_consent_v2(uuid, boolean) to authenticated;

create or replace function private.strat_meet_require_live_sync_consent_v2()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if not exists (
    select 1 from public.strat_meet_live_sync_consents_v2 c
    where c.session_id = new.session_id and c.user_id = new.actor_id
  ) then
    raise exception 'live_sync_consent_required';
  end if;
  return new;
end;
$$;
revoke all on function private.strat_meet_require_live_sync_consent_v2() from public, anon, authenticated;
create trigger strat_meet_v2_require_live_sync_consent
  before insert on public.strat_meet_operations_v2
  for each row execute function private.strat_meet_require_live_sync_consent_v2();

comment on table public.strat_meet_live_sync_consents_v2 is
  'Per-member, per-meeting explicit consent to transmit every tactical edit live. Revocable at any time.';
