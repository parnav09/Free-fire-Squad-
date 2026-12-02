-- Part 10: IST reminders, idempotent in-app delivery and privacy-safe completion activity.
-- Push delivery is not enabled in this project (pg_net/web-push endpoint is absent);
-- this migration implements the required in-app fallback without inventing credentials.

create table public.peer_evolution_reminder_settings (
  team_id uuid primary key references public.teams(id) on delete cascade,
  timezone text not null default 'Asia/Kolkata' check(timezone='Asia/Kolkata'),
  slot_1_time time not null default time '12:00',
  slot_1_enabled boolean not null default true,
  slot_2_time time not null default time '15:00',
  slot_2_enabled boolean not null default true,
  slot_3_time time not null default time '21:00',
  slot_3_enabled boolean not null default true,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  check(slot_1_time<>slot_2_time and slot_1_time<>slot_3_time and slot_2_time<>slot_3_time)
);

create table public.peer_evolution_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null,
  team_id uuid not null,
  evaluator_user_id uuid not null,
  slot_key text not null check(slot_key in ('slot_1','slot_2','slot_3')),
  scheduled_local_time time not null,
  created_at timestamptz not null default now(),
  unique(day_id,evaluator_user_id,slot_key),
  foreign key(day_id,team_id) references public.peer_evolution_days(id,team_id) on delete cascade
);

create table public.peer_evolution_in_app_notifications (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null unique references public.peer_evolution_reminder_deliveries(id) on delete cascade,
  day_id uuid not null,
  team_id uuid not null,
  user_id uuid not null,
  title text not null,
  message text not null,
  action_key text not null default 'rate_teammates',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key(day_id,team_id) references public.peer_evolution_days(id,team_id) on delete cascade
);

create index peer_evolution_notifications_user_idx
  on public.peer_evolution_in_app_notifications(user_id,created_at desc);

alter table public.peer_evolution_reminder_settings enable row level security;
alter table public.peer_evolution_reminder_deliveries enable row level security;
alter table public.peer_evolution_in_app_notifications enable row level security;
revoke all on public.peer_evolution_reminder_settings,public.peer_evolution_reminder_deliveries,public.peer_evolution_in_app_notifications from public,anon,authenticated;

create or replace function public.peer_evolution_seed_reminder_settings()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare v_owner uuid;
begin
  select t.owner_id into v_owner from public.teams t where t.id=new.team_id;
  insert into public.peer_evolution_reminder_settings(team_id,updated_by)
  values(new.team_id,v_owner)
  on conflict(team_id) do nothing;
  return new;
end;
$$;
create trigger peer_evolution_day_seed_reminder_settings
after insert on public.peer_evolution_days
for each row execute function public.peer_evolution_seed_reminder_settings();

create or replace function public.peer_evolution_get_reminder_settings(p_team_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_settings public.peer_evolution_reminder_settings;
begin
  if not exists(select 1 from public.team_members tm where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'active_team_membership_required' using errcode='42501';
  end if;
  select * into v_settings from public.peer_evolution_reminder_settings where team_id=p_team_id;
  if not found then
    return jsonb_build_object(
      'timezone','Asia/Kolkata',
      'can_edit',exists(select 1 from public.teams t where t.id=p_team_id and t.owner_id=auth.uid()),
      'slots',jsonb_build_array(
        jsonb_build_object('key','slot_1','time','12:00','enabled',true),
        jsonb_build_object('key','slot_2','time','15:00','enabled',true),
        jsonb_build_object('key','slot_3','time','21:00','enabled',true)
      )
    );
  end if;
  return jsonb_build_object(
    'timezone',v_settings.timezone,
    'can_edit',exists(select 1 from public.teams t where t.id=p_team_id and t.owner_id=auth.uid()),
    'slots',jsonb_build_array(
      jsonb_build_object('key','slot_1','time',to_char(v_settings.slot_1_time,'HH24:MI'),'enabled',v_settings.slot_1_enabled),
      jsonb_build_object('key','slot_2','time',to_char(v_settings.slot_2_time,'HH24:MI'),'enabled',v_settings.slot_2_enabled),
      jsonb_build_object('key','slot_3','time',to_char(v_settings.slot_3_time,'HH24:MI'),'enabled',v_settings.slot_3_enabled)
    )
  );
end;
$$;

create or replace function public.peer_evolution_update_reminder_settings(
  p_team_id uuid,
  p_slot_1_time time,
  p_slot_1_enabled boolean,
  p_slot_2_time time,
  p_slot_2_enabled boolean,
  p_slot_3_time time,
  p_slot_3_enabled boolean
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
begin
  if not exists(select 1 from public.teams t where t.id=p_team_id and t.owner_id=auth.uid()) then
    raise exception 'team_owner_only' using errcode='42501';
  end if;
  if p_slot_1_time is null or p_slot_2_time is null or p_slot_3_time is null
     or p_slot_1_time=p_slot_2_time or p_slot_1_time=p_slot_3_time or p_slot_2_time=p_slot_3_time then
    raise exception 'reminder_times_must_be_distinct' using errcode='22023';
  end if;
  insert into public.peer_evolution_reminder_settings(
    team_id,timezone,slot_1_time,slot_1_enabled,slot_2_time,slot_2_enabled,slot_3_time,slot_3_enabled,updated_by,updated_at
  ) values (
    p_team_id,'Asia/Kolkata',p_slot_1_time,p_slot_1_enabled,p_slot_2_time,p_slot_2_enabled,p_slot_3_time,p_slot_3_enabled,auth.uid(),now()
  )
  on conflict(team_id) do update set
    timezone='Asia/Kolkata',
    slot_1_time=excluded.slot_1_time,slot_1_enabled=excluded.slot_1_enabled,
    slot_2_time=excluded.slot_2_time,slot_2_enabled=excluded.slot_2_enabled,
    slot_3_time=excluded.slot_3_time,slot_3_enabled=excluded.slot_3_enabled,
    updated_by=auth.uid(),updated_at=now();
  return public.peer_evolution_get_reminder_settings(p_team_id);
end;
$$;

create or replace function public.peer_evolution_activity_status(
  p_completed integer,
  p_expected integer,
  p_evaluation_date date,
  p_as_of timestamptz default now()
)
returns text
language sql stable
set search_path=''
as $$
  select case
    when coalesce(p_expected,0)>0 and coalesce(p_completed,0)>=p_expected then 'Completed Today'
    when p_as_of >= ((p_evaluation_date + 1)::timestamp at time zone 'Asia/Kolkata') then 'Not Completed Today'
    when coalesce(p_completed,0)>0 then 'In Progress'
    else 'Not Started Today'
  end;
$$;

-- Activity is deliberately aggregate-only. No evaluator, target, player-slot,
-- pair, submission, rating, feedback, or response-level data leaves this RPC.
-- The private core accepts an explicit instant so the disposable DB suite can
-- exercise the exact RPC aggregation path at IST midnight without changing
-- the public RPC's authoritative server clock.
create or replace function public.peer_evolution_get_activity_at(p_team_id uuid,p_as_of timestamptz)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_day_id uuid;
  v_result jsonb;
  v_evaluation_date date := (p_as_of at time zone 'Asia/Kolkata')::date;
begin
  if not exists(
    select 1 from public.team_members tm
    where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active'
  ) then
    raise exception 'active_team_membership_required' using errcode='42501';
  end if;

  -- Prefer today's frozen cohort. Immediately after midnight, before the
  -- scheduled seed job creates today's cohort, retain yesterday's closed
  -- activity so its Not Completed Today statuses are not lost.
  select d.id into v_day_id
  from public.peer_evolution_days d
  where d.team_id=p_team_id and d.evaluation_date=v_evaluation_date;

  if v_day_id is null then
    select d.id into v_day_id
    from public.peer_evolution_days d
    where d.team_id=p_team_id and d.evaluation_date=v_evaluation_date-1
    order by d.created_at desc limit 1;
    if v_day_id is not null then
      select d.evaluation_date into v_evaluation_date
      from public.peer_evolution_days d where d.id=v_day_id;
    end if;
  end if;

  if v_day_id is null then
    return jsonb_build_object(
      'evaluation_date',v_evaluation_date,
      'total_evaluators',0,
      'completed_evaluators',0,
      'in_progress_evaluators',0,
      'not_started_evaluators',0,
      'not_completed_evaluators',0,
      'total_required_ratings',0,
      'completed_ratings',0,
      'pending_ratings',0,
      'status','Not Started Today'
    );
  end if;

  with roster_members as (
    select
      (member.value->>'user_id')::uuid as evaluator_user_id,
      jsonb_array_length(d.roster_snapshot)::integer as evaluator_count
    from public.peer_evolution_days d
    cross join lateral jsonb_array_elements(d.roster_snapshot) member(value)
    where d.id=v_day_id
  ), roster as (
    select max(evaluator_count)::integer as evaluator_count from roster_members
  ), progress as (
    select
      r.evaluator_user_id,
      greatest(0,r.evaluator_count-1)::integer as expected,
      count(a.id) filter(where s.status='submitted')::integer as completed,
      public.peer_evolution_activity_status(
        count(a.id) filter(where s.status='submitted')::integer,
        greatest(0,r.evaluator_count-1)::integer,
        v_evaluation_date,
        p_as_of
      ) as evaluator_status
    from roster_members r
    left join public.peer_evolution_assignments a
      on a.day_id=v_day_id and a.evaluator_user_id=r.evaluator_user_id
    left join public.peer_evolution_submissions s on s.assignment_id=a.id
    group by r.evaluator_user_id,r.evaluator_count
  ), totals as (
    select
      count(*)::integer as evaluator_rows,
      count(*) filter(where evaluator_status='Completed Today')::integer as completed_evaluators,
      count(*) filter(where evaluator_status='In Progress')::integer as in_progress_evaluators,
      count(*) filter(where evaluator_status='Not Started Today')::integer as not_started_evaluators,
      count(*) filter(where evaluator_status='Not Completed Today')::integer as not_completed_evaluators,
      coalesce(sum(expected),0)::integer as total_required_ratings,
      coalesce(sum(completed),0)::integer as completed_ratings
    from progress
  )
  select jsonb_build_object(
    'evaluation_date',v_evaluation_date,
    'total_evaluators',roster.evaluator_count,
    'completed_evaluators',totals.completed_evaluators,
    'in_progress_evaluators',totals.in_progress_evaluators,
    'not_started_evaluators',totals.not_started_evaluators,
    'not_completed_evaluators',totals.not_completed_evaluators,
    'total_required_ratings',totals.total_required_ratings,
    'completed_ratings',totals.completed_ratings,
    'pending_ratings',greatest(0,totals.total_required_ratings-totals.completed_ratings),
    'status',public.peer_evolution_activity_status(
      totals.completed_ratings,totals.total_required_ratings,v_evaluation_date,p_as_of
    )
  ) into v_result
  from roster cross join totals;

  return v_result;
end;
$$;

create or replace function public.peer_evolution_get_activity(p_team_id uuid)
returns jsonb
language sql security definer set search_path=''
as $$
  select public.peer_evolution_get_activity_at(p_team_id,now());
$$;

create or replace function public.peer_evolution_get_my_notifications(p_limit integer default 20)
returns jsonb
language sql security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',n.id,'title',n.title,'message',n.message,'action_key',n.action_key,
    'created_at',n.created_at,'read_at',n.read_at
  ) order by n.created_at desc),'[]'::jsonb)
  from (
    select n.* from public.peer_evolution_in_app_notifications n
    where n.user_id=auth.uid()
    order by n.created_at desc
    limit greatest(1,least(coalesce(p_limit,20),50))
  ) n;
$$;

create or replace function public.peer_evolution_mark_notification_read(p_notification_id uuid)
returns boolean
language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
  update public.peer_evolution_in_app_notifications
  set read_at=coalesce(read_at,now())
  where id=p_notification_id and user_id=auth.uid();
  get diagnostics v_count=row_count;
  return v_count=1;
end;
$$;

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
        select count(*)::integer,
          count(*) filter(where s.status='submitted')::integer
        into v_expected,v_completed
        from public.peer_evolution_assignments a
        left join public.peer_evolution_submissions s on s.assignment_id=a.id
        where a.day_id=v_day.id and a.evaluator_user_id=v_evaluator.evaluator_user_id;

        -- No early-stop threshold: reminders continue until every N-1 assignment is submitted.
        if v_expected=0 or v_completed>=v_expected then continue; end if;

        insert into public.peer_evolution_reminder_deliveries(
          day_id,team_id,evaluator_user_id,slot_key,scheduled_local_time
        ) values(v_day.id,v_day.team_id,v_evaluator.evaluator_user_id,v_slot.slot_key,v_slot.slot_time)
        on conflict(day_id,evaluator_user_id,slot_key) do nothing
        returning id into v_delivery_id;

        if v_delivery_id is not null then
          insert into public.peer_evolution_in_app_notifications(
            delivery_id,day_id,team_id,user_id,title,message,action_key
          ) values(
            v_delivery_id,v_day.id,v_day.team_id,v_evaluator.evaluator_user_id,
            'Daily Evaluation reminder',
            'You still have teammate ratings to complete today.',
            'rate_teammates'
          )
          on conflict(delivery_id) do nothing;
          v_created:=v_created+1;
        end if;
        v_delivery_id:=null;
      end loop;
    end loop;
  end loop;
  return v_created;
end;
$$;

create or replace function public.peer_evolution_seed_daily_days()
returns integer
language plpgsql security definer set search_path=''
as $$
declare
  v_team record;
  v_previous_claim text;
  v_created integer := 0;
begin
  v_previous_claim:=current_setting('request.jwt.claim.sub',true);
  for v_team in
    select t.id,t.owner_id from public.teams t
    where t.owner_id is not null and t.deletion_scheduled_at is null
  loop
    begin
      perform set_config('request.jwt.claim.sub',v_team.owner_id::text,true);
      perform public.peer_evolution_ensure_day(v_team.id);
      v_created:=v_created+1;
    exception when others then
      raise warning 'Daily Evolution day seed skipped for team %: %',v_team.id,sqlerrm;
    end;
    perform set_config('request.jwt.claim.sub',coalesce(v_previous_claim,''),true);
  end loop;
  return v_created;
end;
$$;

revoke all on function public.peer_evolution_get_reminder_settings(uuid) from public,anon;
revoke all on function public.peer_evolution_update_reminder_settings(uuid,time,boolean,time,boolean,time,boolean) from public,anon;
revoke all on function public.peer_evolution_activity_status(integer,integer,date,timestamptz) from public,anon,authenticated;
revoke all on function public.peer_evolution_get_activity(uuid) from public,anon;
revoke all on function public.peer_evolution_get_activity_at(uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.peer_evolution_get_my_notifications(integer) from public,anon;
revoke all on function public.peer_evolution_mark_notification_read(uuid) from public,anon;
revoke all on function public.peer_evolution_run_reminders(time) from public,anon,authenticated;
revoke all on function public.peer_evolution_seed_daily_days() from public,anon,authenticated;
grant execute on function public.peer_evolution_get_reminder_settings(uuid) to authenticated;
grant execute on function public.peer_evolution_update_reminder_settings(uuid,time,boolean,time,boolean,time,boolean) to authenticated;
grant execute on function public.peer_evolution_get_activity(uuid) to authenticated;
grant execute on function public.peer_evolution_get_my_notifications(integer) to authenticated;
grant execute on function public.peer_evolution_mark_notification_read(uuid) to authenticated;

-- Install exactly one named daily seeding job and one named minute reminder job when pg_cron is available.
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    if not exists(select 1 from cron.job where jobname='peer-evolution-daily-seed') then
      perform cron.schedule('peer-evolution-daily-seed','30 18 * * *','select public.peer_evolution_seed_daily_days();');
    end if;
    if not exists(select 1 from cron.job where jobname='peer-evolution-reminders') then
      perform cron.schedule('peer-evolution-reminders','* * * * *','select public.peer_evolution_run_reminders();');
    end if;
  end if;
end;
$$;

comment on table public.peer_evolution_reminder_deliveries is 'Idempotency ledger keyed by evaluation day, evaluator and fixed reminder slot.';
comment on table public.peer_evolution_in_app_notifications is 'Private in-app fallback notifications; no rating content or peer identity is included.';
