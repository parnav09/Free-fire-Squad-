-- Meeting participation and majority-based end proposals.
create table public.strat_meet_participants_v2 (
  session_id uuid not null references public.strat_meet_sessions_v2(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (session_id, user_id)
);
create index strat_meet_v2_participants_presence
  on public.strat_meet_participants_v2(session_id, last_seen_at desc)
  where left_at is null;

create table public.strat_meet_end_proposals_v2 (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.strat_meet_sessions_v2(id) on delete cascade,
  proposed_by uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending','passed','cancelled')),
  electorate_size integer not null check (electorate_size >= 1),
  yes_votes integer not null default 0 check (yes_votes >= 0),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index strat_meet_v2_one_pending_end_proposal
  on public.strat_meet_end_proposals_v2(session_id) where status='pending';

create table public.strat_meet_end_votes_v2 (
  proposal_id uuid not null references public.strat_meet_end_proposals_v2(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  vote text not null check (vote in ('end','cancel')),
  voted_at timestamptz not null default now(),
  primary key (proposal_id,user_id)
);

alter table public.strat_meet_participants_v2 enable row level security;
alter table public.strat_meet_end_proposals_v2 enable row level security;
alter table public.strat_meet_end_votes_v2 enable row level security;
create policy "strat meet v2 participants read team members"
 on public.strat_meet_participants_v2 for select to authenticated
 using (exists(select 1 from public.strat_meet_sessions_v2 s where s.id=session_id and private.strat_meet_is_team_member(s.team_id)));
create policy "strat meet v2 proposals read team members"
 on public.strat_meet_end_proposals_v2 for select to authenticated
 using (exists(select 1 from public.strat_meet_sessions_v2 s where s.id=session_id and private.strat_meet_is_team_member(s.team_id)));
create policy "strat meet v2 votes read team members"
 on public.strat_meet_end_votes_v2 for select to authenticated
 using (exists(select 1 from public.strat_meet_end_proposals_v2 p join public.strat_meet_sessions_v2 s on s.id=p.session_id where p.id=proposal_id and private.strat_meet_is_team_member(s.team_id)));
revoke all on public.strat_meet_participants_v2,public.strat_meet_end_proposals_v2,public.strat_meet_end_votes_v2 from anon,authenticated;
grant select on public.strat_meet_participants_v2,public.strat_meet_end_proposals_v2,public.strat_meet_end_votes_v2 to authenticated;

create or replace function private.strat_meet_join_v2(p_session_id uuid)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,private as $$
declare v_user uuid:=auth.uid(); v_team uuid; v_status text;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 select team_id,status into v_team,v_status from public.strat_meet_sessions_v2 where id=p_session_id for update;
 if not found then raise exception 'meeting_not_found'; end if;
 if v_status<>'active' then raise exception 'meeting_ended'; end if;
 if not private.strat_meet_is_team_member(v_team,v_user) then raise exception 'team_membership_required'; end if;
 insert into public.strat_meet_participants_v2(session_id,user_id,joined_at,last_seen_at,left_at)
 values(p_session_id,v_user,now(),now(),null)
 on conflict(session_id,user_id) do update set last_seen_at=now(),left_at=null;
 return jsonb_build_object('joined',true,'session_id',p_session_id);
end $$;

create or replace function private.strat_meet_presence_v2(p_session_id uuid,p_leave boolean default false)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,private as $$
declare v_user uuid:=auth.uid(); v_team uuid; v_status text;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 select team_id,status into v_team,v_status from public.strat_meet_sessions_v2 where id=p_session_id;
 if not found then raise exception 'meeting_not_found'; end if;
 if not private.strat_meet_is_team_member(v_team,v_user) then raise exception 'team_membership_required'; end if;
 if p_leave then
   update public.strat_meet_participants_v2 set left_at=now(),last_seen_at=now()
   where session_id=p_session_id and user_id=v_user and left_at is null;
 else
   if v_status<>'active' then raise exception 'meeting_ended'; end if;
   insert into public.strat_meet_participants_v2(session_id,user_id,last_seen_at,left_at)
   values(p_session_id,v_user,now(),null)
   on conflict(session_id,user_id) do update set last_seen_at=now(),left_at=null;
 end if;
 return jsonb_build_object('present',not p_leave);
end $$;

create or replace function private.strat_meet_propose_end_v2(p_session_id uuid)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,private as $$
declare v_user uuid:=auth.uid(); v_team uuid; v_status text; v_count integer; v_proposal public.strat_meet_end_proposals_v2;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 select team_id,status into v_team,v_status from public.strat_meet_sessions_v2 where id=p_session_id for update;
 if not found then raise exception 'meeting_not_found'; end if;
 if v_status<>'active' then raise exception 'meeting_ended'; end if;
 if not private.strat_meet_is_team_member(v_team,v_user) then raise exception 'team_membership_required'; end if;
 update public.strat_meet_participants_v2 set last_seen_at=now()
 where session_id=p_session_id and user_id=v_user and left_at is null;
 select count(*) into v_count from public.strat_meet_participants_v2
 where session_id=p_session_id and left_at is null and last_seen_at>now()-interval '45 seconds';
 if v_count<1 then raise exception 'no_active_participants'; end if;
 select * into v_proposal from public.strat_meet_end_proposals_v2
 where session_id=p_session_id and status='pending' for update;
 if found then
   return jsonb_build_object('proposal_id',v_proposal.id,'status',v_proposal.status,'yes_votes',v_proposal.yes_votes,'required_votes',floor(v_proposal.electorate_size/2.0)+1,'electorate_size',v_proposal.electorate_size);
 end if;
 insert into public.strat_meet_end_proposals_v2(session_id,proposed_by,electorate_size)
 values(p_session_id,v_user,v_count) returning * into v_proposal;
 insert into public.strat_meet_end_votes_v2(proposal_id,user_id,vote)
 values(v_proposal.id,v_user,'end');
 update public.strat_meet_end_proposals_v2 set yes_votes=1 where id=v_proposal.id returning * into v_proposal;
 if v_proposal.yes_votes>=floor(v_proposal.electorate_size/2.0)+1 then
   update public.strat_meet_end_proposals_v2 set status='passed',resolved_at=now() where id=v_proposal.id;
   update public.strat_meet_sessions_v2 set status='ended',ended_by=v_user,ended_at=now() where id=p_session_id;
   delete from public.strat_meet_object_leases_v2 where session_id=p_session_id;
   return jsonb_build_object('proposal_id',v_proposal.id,'status','passed','yes_votes',1,'required_votes',1,'electorate_size',v_count);
 end if;
 return jsonb_build_object('proposal_id',v_proposal.id,'status','pending','yes_votes',1,'required_votes',floor(v_count/2.0)+1,'electorate_size',v_count);
end $$;

create or replace function private.strat_meet_cast_end_vote_v2(p_proposal_id uuid,p_vote text)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,auth,private as $$
declare v_user uuid:=auth.uid(); v_proposal public.strat_meet_end_proposals_v2; v_team uuid; v_yes integer; v_required integer;
begin
 if v_user is null then raise exception 'authentication_required'; end if;
 if p_vote not in ('end','cancel') then raise exception 'invalid_vote'; end if;
 select p.* into v_proposal from public.strat_meet_end_proposals_v2 p where p.id=p_proposal_id for update;
 if not found then raise exception 'proposal_not_found'; end if;
 select team_id into v_team from public.strat_meet_sessions_v2 where id=v_proposal.session_id;
 if not private.strat_meet_is_team_member(v_team,v_user) then raise exception 'team_membership_required'; end if;
 if v_proposal.status<>'pending' then
   return jsonb_build_object('status',v_proposal.status,'yes_votes',v_proposal.yes_votes,'required_votes',floor(v_proposal.electorate_size/2.0)+1);
 end if;
 if not exists(select 1 from public.strat_meet_participants_v2 where session_id=v_proposal.session_id and user_id=v_user and left_at is null and last_seen_at>now()-interval '45 seconds') then
   raise exception 'active_participant_required';
 end if;
 insert into public.strat_meet_end_votes_v2(proposal_id,user_id,vote) values(p_proposal_id,v_user,p_vote)
 on conflict(proposal_id,user_id) do update set vote=excluded.vote,voted_at=now();
 if p_vote='cancel' then
   update public.strat_meet_end_proposals_v2 set status='cancelled',resolved_at=now() where id=p_proposal_id;
   return jsonb_build_object('status','cancelled','yes_votes',v_proposal.yes_votes,'required_votes',floor(v_proposal.electorate_size/2.0)+1);
 end if;
 select count(*) into v_yes from public.strat_meet_end_votes_v2 where proposal_id=p_proposal_id and vote='end';
 v_required:=floor(v_proposal.electorate_size/2.0)+1;
 if v_yes>=v_required then
   update public.strat_meet_end_proposals_v2 set status='passed',yes_votes=v_yes,resolved_at=now() where id=p_proposal_id;
   update public.strat_meet_sessions_v2 set status='ended',ended_by=v_user,ended_at=now() where id=v_proposal.session_id and status='active';
   delete from public.strat_meet_object_leases_v2 where session_id=v_proposal.session_id;
   return jsonb_build_object('status','passed','yes_votes',v_yes,'required_votes',v_required);
 end if;
 update public.strat_meet_end_proposals_v2 set yes_votes=v_yes where id=p_proposal_id;
 return jsonb_build_object('status','pending','yes_votes',v_yes,'required_votes',v_required);
end $$;

create or replace function public.strat_meet_join_v2(p_session_id uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,public,private
as $$ select private.strat_meet_join_v2(p_session_id); $$;
create or replace function public.strat_meet_presence_v2(p_session_id uuid,p_leave boolean default false)
returns jsonb language sql security invoker set search_path=pg_catalog,public,private
as $$ select private.strat_meet_presence_v2(p_session_id,p_leave); $$;
create or replace function public.strat_meet_propose_end_v2(p_session_id uuid)
returns jsonb language sql security invoker set search_path=pg_catalog,public,private
as $$ select private.strat_meet_propose_end_v2(p_session_id); $$;
create or replace function public.strat_meet_cast_end_vote_v2(p_proposal_id uuid,p_vote text)
returns jsonb language sql security invoker set search_path=pg_catalog,public,private
as $$ select private.strat_meet_cast_end_vote_v2(p_proposal_id,p_vote); $$;

revoke all on function private.strat_meet_join_v2(uuid),private.strat_meet_presence_v2(uuid,boolean),private.strat_meet_propose_end_v2(uuid),private.strat_meet_cast_end_vote_v2(uuid,text) from public,anon,authenticated;
grant execute on function private.strat_meet_join_v2(uuid),private.strat_meet_presence_v2(uuid,boolean),private.strat_meet_propose_end_v2(uuid),private.strat_meet_cast_end_vote_v2(uuid,text) to authenticated;
revoke all on function public.strat_meet_join_v2(uuid),public.strat_meet_presence_v2(uuid,boolean),public.strat_meet_propose_end_v2(uuid),public.strat_meet_cast_end_vote_v2(uuid,text) from public,anon;
grant execute on function public.strat_meet_join_v2(uuid),public.strat_meet_presence_v2(uuid,boolean),public.strat_meet_propose_end_v2(uuid),public.strat_meet_cast_end_vote_v2(uuid,text) to authenticated;

do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.strat_meet_participants_v2;
  alter publication supabase_realtime add table public.strat_meet_end_proposals_v2;
  alter publication supabase_realtime add table public.strat_meet_end_votes_v2;
 end if;
exception when duplicate_object then null; end $$;
