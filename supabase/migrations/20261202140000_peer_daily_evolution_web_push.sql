-- Daily Evolution Web Push: private subscription vault, idempotent delivery queue and cron worker.
-- No production secrets are embedded here. VAPID and cron credentials are configured out-of-band.

create schema if not exists peer_private;
revoke all on schema peer_private from public, anon, authenticated, service_role;

create table peer_private.peer_evolution_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (endpoint ~ '^https://[^[:space:]]+$' and length(endpoint) <= 2048),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth_key text not null check (length(auth_key) between 16 and 100),
  expiration_time timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(team_id, user_id)
);
create index peer_evolution_push_subscriptions_user_team_idx
  on peer_private.peer_evolution_push_subscriptions(user_id,team_id);
alter table peer_private.peer_evolution_push_subscriptions enable row level security;
revoke all on peer_private.peer_evolution_push_subscriptions from public,anon,authenticated,service_role;

alter table public.peer_evolution_reminder_deliveries
  add column push_status text not null default 'not_queued'
    check(push_status in ('not_queued','pending','sending','retry','sent','fallback','cancelled')),
  add column push_attempts integer not null default 0 check(push_attempts between 0 and 10),
  add column push_next_attempt_at timestamptz,
  add column push_claimed_at timestamptz,
  add column push_last_error text,
  add column push_sent_at timestamptz;

create index peer_evolution_push_due_idx
  on public.peer_evolution_reminder_deliveries(push_status,push_next_attempt_at,created_at);

create or replace function public.peer_evolution_register_push_subscription(
  p_team_id uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth_key text,
  p_expiration_time timestamptz default null
)
returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  v_user_id uuid := auth.uid();
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://[^[:space:]]+$'
     or length(p_endpoint)>2048
     or p_p256dh is null or length(p_p256dh) not between 40 and 200
     or p_auth_key is null or length(p_auth_key) not between 16 and 100 then
    raise exception 'invalid_web_push_subscription' using errcode='22023';
  end if;
  if not exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=v_user_id
      and tm.status='active' and tm.player_number is not null
  ) then
    raise exception 'active_player_membership_required' using errcode='42501';
  end if;
  if exists(
    select 1 from peer_private.peer_evolution_push_subscriptions ps
    where ps.endpoint=p_endpoint and ps.user_id<>v_user_id
  ) then
    raise exception 'push_endpoint_owned_by_another_user' using errcode='42501';
  end if;

  insert into peer_private.peer_evolution_push_subscriptions(
    team_id,user_id,endpoint,p256dh,auth_key,expiration_time,updated_at
  ) values(
    p_team_id,v_user_id,p_endpoint,p_p256dh,p_auth_key,p_expiration_time,now()
  )
  on conflict(team_id,user_id) do update set
    endpoint=excluded.endpoint,
    p256dh=excluded.p256dh,
    auth_key=excluded.auth_key,
    expiration_time=excluded.expiration_time,
    updated_at=now()
  where peer_private.peer_evolution_push_subscriptions.user_id=v_user_id
  returning id into v_id;

  if v_id is null then
    raise exception 'push_subscription_ownership_conflict' using errcode='42501';
  end if;
  return true;
end;
$$;

create or replace function public.peer_evolution_unregister_push_subscription(
  p_team_id uuid,
  p_endpoint text
)
returns boolean
language plpgsql security definer set search_path=''
as $$
declare v_deleted integer;
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode='28000';
  end if;
  delete from peer_private.peer_evolution_push_subscriptions
  where team_id=p_team_id and endpoint=p_endpoint and user_id=auth.uid();
  get diagnostics v_deleted=row_count;
  return v_deleted=1;
end;
$$;

create or replace function public.peer_evolution_claim_push_deliveries(p_limit integer default 25)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
  -- Schedule edits and slot cancellations must invalidate queued, not-yet-sent pushes.
  -- This is checked again at claim time so an already queued delivery cannot outlive
  -- the owner's latest saved settings.
  update public.peer_evolution_reminder_deliveries rd
  set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null
  where (rd.push_status in ('pending','retry')
       or (rd.push_status='sending' and rd.push_claimed_at<now()-interval '5 minutes'))
    and not exists(
      select 1
      from public.peer_evolution_reminder_settings rs
      where rs.team_id=rd.team_id
        and case rd.slot_key
          when 'slot_1' then rs.slot_1_enabled and rs.slot_1_time=rd.scheduled_local_time
          when 'slot_2' then rs.slot_2_enabled and rs.slot_2_time=rd.scheduled_local_time
          when 'slot_3' then rs.slot_3_enabled and rs.slot_3_time=rd.scheduled_local_time
          else false
        end
    );

  -- A completed evaluator must never receive a delayed retry from an earlier slot.
  update public.peer_evolution_reminder_deliveries rd
  set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null
  where rd.push_status in ('pending','retry','sending')
    and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
      and (select count(*) from public.peer_evolution_assignments a
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          = jsonb_array_length(d.roster_snapshot)-1
      and (select count(*) from public.peer_evolution_assignments a
           join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          >= jsonb_array_length(d.roster_snapshot)-1);

  with candidates as (
    select rd.id
    from public.peer_evolution_reminder_deliveries rd
    join peer_private.peer_evolution_push_subscriptions ps
      on ps.team_id=rd.team_id and ps.user_id=rd.evaluator_user_id
      and (ps.expiration_time is null or ps.expiration_time>now())
    where ((rd.push_status in ('pending','retry') and coalesce(rd.push_next_attempt_at,rd.created_at)<=now())
       or (rd.push_status='sending' and rd.push_claimed_at<now()-interval '5 minutes'))
      and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
        and (select count(*) from public.peer_evolution_assignments a
             where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
            = jsonb_array_length(d.roster_snapshot)-1
        and (select count(*) from public.peer_evolution_assignments a
             join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
             where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
            < jsonb_array_length(d.roster_snapshot)-1)
    order by rd.created_at
    for update of rd skip locked
    limit greatest(1,least(coalesce(p_limit,25),100))
  ), claimed as (
    update public.peer_evolution_reminder_deliveries rd
    set push_status='sending',
        push_attempts=rd.push_attempts+1,
        push_claimed_at=now(),
        push_next_attempt_at=null
    from candidates c
    where rd.id=c.id
    returning rd.id,rd.team_id,rd.evaluator_user_id,rd.day_id,rd.push_attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'delivery_id',c.id,
    'team_id',c.team_id,
    'user_id',c.evaluator_user_id,
    'endpoint',ps.endpoint,
    'p256dh',ps.p256dh,
    'auth_key',ps.auth_key,
    'attempt',c.push_attempts,
    'title','Daily Evaluation reminder',
    'body','You still have teammate ratings to complete today.',
    'tag','peer-evolution-'||c.id::text
  )),'[]'::jsonb)
  into v_result
  from claimed c
  join peer_private.peer_evolution_push_subscriptions ps
    on ps.team_id=c.team_id and ps.user_id=c.evaluator_user_id
    and (ps.expiration_time is null or ps.expiration_time>now());

  return v_result;
end;
$$;

create or replace function public.peer_evolution_record_push_result(
  p_delivery_id uuid,
  p_success boolean,
  p_error text default null,
  p_permanent_failure boolean default false
)
returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  v_delivery public.peer_evolution_reminder_deliveries;
begin
  select * into v_delivery
  from public.peer_evolution_reminder_deliveries
  where id=p_delivery_id
  for update;
  if not found or v_delivery.push_status<>'sending' then
    return false;
  end if;

  if p_success then
    update public.peer_evolution_reminder_deliveries
    set push_status='sent',push_sent_at=now(),push_claimed_at=null,
        push_next_attempt_at=null,push_last_error=null
    where id=p_delivery_id;
    return true;
  end if;

  if p_permanent_failure then
    delete from peer_private.peer_evolution_push_subscriptions
    where team_id=v_delivery.team_id and user_id=v_delivery.evaluator_user_id;
  end if;

  if p_permanent_failure or v_delivery.push_attempts>=4 then
    update public.peer_evolution_reminder_deliveries
    set push_status='fallback',push_claimed_at=null,push_next_attempt_at=null,
        push_last_error=left(coalesce(p_error,'push_delivery_failed'),500)
    where id=p_delivery_id;
    insert into public.peer_evolution_in_app_notifications(
      delivery_id,day_id,team_id,user_id,title,message,action_key
    ) values(
      v_delivery.id,v_delivery.day_id,v_delivery.team_id,v_delivery.evaluator_user_id,
      'Daily Evaluation reminder',
      'You still have teammate ratings to complete today.',
      'rate_teammates'
    ) on conflict(delivery_id) do nothing;
    return true;
  end if;

  update public.peer_evolution_reminder_deliveries
  set push_status='retry',
      push_claimed_at=null,
      push_next_attempt_at=now()+case v_delivery.push_attempts
        when 1 then interval '1 minute'
        when 2 then interval '5 minutes'
        else interval '15 minutes'
      end,
      push_last_error=left(coalesce(p_error,'push_delivery_failed'),500)
  where id=p_delivery_id;
  return true;
end;
$$;

-- Replace the existing reminder worker so push-capable devices use Web Push first;
-- devices without a subscription continue to receive the existing in-app fallback.
create or replace function public.peer_evolution_run_reminders(p_now_local time default null)
returns integer
language plpgsql security definer set search_path=''
as $$
declare
  v_day record;
  v_settings public.peer_evolution_reminder_settings;
  v_slot record;
  v_evaluator record;
  v_expected integer;
  v_assigned integer;
  v_completed integer;
  v_delivery_id uuid;
  v_created integer := 0;
  v_now_local time := coalesce(p_now_local,date_trunc('minute',now() at time zone 'Asia/Kolkata')::time);
begin
  for v_day in
    select d.* from public.peer_evolution_days d
    where d.evaluation_date=(now() at time zone 'Asia/Kolkata')::date
  loop
    select * into v_settings from public.peer_evolution_reminder_settings where team_id=v_day.team_id;
    if not found then continue; end if;

    for v_slot in
      select 'slot_1'::text as slot_key,v_settings.slot_1_time as slot_time,v_settings.slot_1_enabled as enabled
      union all select 'slot_2',v_settings.slot_2_time,v_settings.slot_2_enabled
      union all select 'slot_3',v_settings.slot_3_time,v_settings.slot_3_enabled
    loop
      if not v_slot.enabled or v_slot.slot_time<>v_now_local then continue; end if;

      for v_evaluator in
        select distinct a.evaluator_user_id
        from public.peer_evolution_assignments a where a.day_id=v_day.id
      loop
        v_expected:=jsonb_array_length(v_day.roster_snapshot)-1;
        select count(a.id)::integer,
          count(a.id) filter(where s.status='submitted')::integer
        into v_assigned,v_completed
        from public.peer_evolution_assignments a
        left join public.peer_evolution_submissions s on s.assignment_id=a.id
        where a.day_id=v_day.id and a.evaluator_user_id=v_evaluator.evaluator_user_id;

        -- Require the full N-1 assignment set; never stop on a partial seed.
        if v_assigned<>v_expected or v_expected=0 or v_completed>=v_expected then continue; end if;

        insert into public.peer_evolution_reminder_deliveries(
          day_id,team_id,evaluator_user_id,slot_key,scheduled_local_time
        ) values(v_day.id,v_day.team_id,v_evaluator.evaluator_user_id,v_slot.slot_key,v_slot.slot_time)
        on conflict(day_id,evaluator_user_id,slot_key) do nothing
        returning id into v_delivery_id;

        if v_delivery_id is not null then
          if exists(
            select 1 from peer_private.peer_evolution_push_subscriptions ps
            where ps.team_id=v_day.team_id and ps.user_id=v_evaluator.evaluator_user_id
              and (ps.expiration_time is null or ps.expiration_time>now())
          ) then
            update public.peer_evolution_reminder_deliveries
            set push_status='pending',push_next_attempt_at=now()
            where id=v_delivery_id;
          else
            insert into public.peer_evolution_in_app_notifications(
              delivery_id,day_id,team_id,user_id,title,message,action_key
            ) values(
              v_delivery_id,v_day.id,v_day.team_id,v_evaluator.evaluator_user_id,
              'Daily Evaluation reminder',
              'You still have teammate ratings to complete today.',
              'rate_teammates'
            ) on conflict(delivery_id) do nothing;
          end if;
          v_created:=v_created+1;
        end if;
        v_delivery_id:=null;
      end loop;
    end loop;
  end loop;
  return v_created;
end;
$$;

-- Supabase hosted projects expose pg_net as an optional extension. CI may not have
-- the extension package; the cron function safely no-ops until it is enabled.
do $$
begin
  if exists(select 1 from pg_available_extensions where name='pg_net') then
    execute 'create extension if not exists pg_net';
  end if;
end;
$$;

create or replace function public.peer_evolution_fallback_unconfigured_push(p_reason text)
returns integer
language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
  update public.peer_evolution_reminder_deliveries rd
  set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null
  where rd.push_status in ('pending','retry','sending')
    and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
      and (select count(*) from public.peer_evolution_assignments a
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          = jsonb_array_length(d.roster_snapshot)-1
      and (select count(*) from public.peer_evolution_assignments a
           join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          >= jsonb_array_length(d.roster_snapshot)-1);

  with fallback as (
    update public.peer_evolution_reminder_deliveries rd
    set push_status='fallback',
        push_next_attempt_at=null,
        push_claimed_at=null,
        push_last_error=left(coalesce(p_reason,'push_transport_not_configured'),500)
    where (rd.push_status in ('pending','retry')
       or (rd.push_status='sending' and rd.push_claimed_at<now()-interval '5 minutes'))
    and exists(select 1 from public.peer_evolution_days d where d.id=rd.day_id
      and (select count(*) from public.peer_evolution_assignments a
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          = jsonb_array_length(d.roster_snapshot)-1
      and (select count(*) from public.peer_evolution_assignments a
           join public.peer_evolution_submissions s on s.assignment_id=a.id and s.status='submitted'
           where a.day_id=rd.day_id and a.evaluator_user_id=rd.evaluator_user_id)
          < jsonb_array_length(d.roster_snapshot)-1)
    returning rd.id,rd.day_id,rd.team_id,rd.evaluator_user_id
  )
  insert into public.peer_evolution_in_app_notifications(
    delivery_id,day_id,team_id,user_id,title,message,action_key
  )
  select f.id,f.day_id,f.team_id,f.evaluator_user_id,
    'Daily Evaluation reminder',
    'You still have teammate ratings to complete today.',
    'rate_teammates'
  from fallback f
  on conflict(delivery_id) do nothing;
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;

create or replace function public.peer_evolution_invoke_push_worker()
returns void
language plpgsql security definer set search_path=''
as $$
declare
  v_url text;
  v_secret text;
begin
  if to_regnamespace('net') is null or to_regnamespace('vault') is null then
    perform public.peer_evolution_fallback_unconfigured_push('push_transport_not_configured');
    return;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1'
    into v_url using 'peer_evolution_push_function_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1'
    into v_secret using 'peer_evolution_push_cron_secret';
  if coalesce(v_url,'')='' or coalesce(v_secret,'')='' then
    perform public.peer_evolution_fallback_unconfigured_push('push_scheduler_credentials_missing');
    return;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using v_url,
      jsonb_build_object('Content-Type','application/json','x-peer-evolution-push-cron-secret',v_secret),
      '{"action":"scheduled_delivery"}'::jsonb;
end;
$$;

revoke all on function public.peer_evolution_register_push_subscription(uuid,text,text,text,timestamptz) from public,anon;
revoke all on function public.peer_evolution_unregister_push_subscription(uuid,text) from public,anon;
revoke all on function public.peer_evolution_claim_push_deliveries(integer) from public,anon,authenticated;
revoke all on function public.peer_evolution_record_push_result(uuid,boolean,text,boolean) from public,anon,authenticated;
revoke all on function public.peer_evolution_invoke_push_worker() from public,anon,authenticated;
revoke all on function public.peer_evolution_fallback_unconfigured_push(text) from public,anon,authenticated,service_role;
grant execute on function public.peer_evolution_register_push_subscription(uuid,text,text,text,timestamptz) to authenticated;
grant execute on function public.peer_evolution_unregister_push_subscription(uuid,text) to authenticated;
grant execute on function public.peer_evolution_claim_push_deliveries(integer) to service_role;
grant execute on function public.peer_evolution_record_push_result(uuid,boolean,text,boolean) to service_role;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null
     and not exists(select 1 from cron.job where jobname='peer-evolution-push-delivery') then
    perform cron.schedule(
      'peer-evolution-push-delivery',
      '* * * * *',
      'select public.peer_evolution_invoke_push_worker();'
    );
  end if;
end;
$$;

comment on table peer_private.peer_evolution_push_subscriptions is
  'Private Web Push endpoint and encryption keys. Access only through ownership-checked RPCs and the server-side push worker.';
comment on function public.peer_evolution_claim_push_deliveries(integer) is
  'Service-role-only queue claim with SKIP LOCKED, N-1 completion gate and retry-safe state transitions.';
comment on function public.peer_evolution_record_push_result(uuid,boolean,text,boolean) is
  'Service-role-only push result recorder; retries transient failures and creates the in-app fallback after permanent or exhausted failures.';
