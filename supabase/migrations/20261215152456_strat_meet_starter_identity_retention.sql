-- Preserve the creator UUID as an audit identity even if the Auth account is later removed.
-- A SET NULL foreign key conflicts with the NOT NULL invariant on started_by.
alter table public.strat_meet_sessions
  drop constraint if exists strat_meet_sessions_started_by_fkey;
