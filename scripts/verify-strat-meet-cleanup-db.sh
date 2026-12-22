#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point to a disposable PostgreSQL database}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATION="$ROOT/supabase/migrations/20261222040000_remove_strat_meet_v2_database.sql"

# Build only the retired Strat Meet catalog surface required by the migration.
# The realtime schema/table and publication are disposable test stand-ins.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS private;
CREATE SCHEMA IF NOT EXISTS realtime;

CREATE TABLE public.teams (id uuid PRIMARY KEY);
CREATE TABLE public.scrim_records (id uuid PRIMARY KEY);
CREATE TABLE public.tournament_cycles (id uuid PRIMARY KEY);
CREATE TABLE public.training_sessions (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_sessions_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_participants_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_operations_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_board_state_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_end_proposals_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_end_votes_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_live_sync_consents_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_object_leases_v2 (id uuid PRIMARY KEY);
CREATE TABLE public.strat_meet_drafts (id uuid PRIMARY KEY);
CREATE TABLE realtime.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic text NOT NULL,
  extension text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.strat_meet_sessions_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_participants_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_operations_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_board_state_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_end_proposals_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_end_votes_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_live_sync_consents_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_object_leases_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strat_meet_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "strat meet v2 members read board state" ON public.strat_meet_board_state_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet personal drafts insert own team member" ON public.strat_meet_drafts FOR INSERT WITH CHECK (true);
CREATE POLICY "strat meet personal drafts select own team member" ON public.strat_meet_drafts FOR SELECT USING (true);
CREATE POLICY "strat meet personal drafts update own team member" ON public.strat_meet_drafts FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "strat meet v2 proposals read team members" ON public.strat_meet_end_proposals_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 votes read team members" ON public.strat_meet_end_votes_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 members read own sync consent" ON public.strat_meet_live_sync_consents_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 members read leases" ON public.strat_meet_object_leases_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 members read operations" ON public.strat_meet_operations_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 participants read team members" ON public.strat_meet_participants_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 members read sessions" ON public.strat_meet_sessions_v2 FOR SELECT USING (true);
CREATE POLICY "strat meet v2 team members receive ownerless board broadcasts" ON realtime.messages FOR SELECT USING (true);
CREATE POLICY "strat meet v2 team members send ownerless board broadcasts" ON realtime.messages FOR INSERT WITH CHECK (true);

-- Create all 19 exact live signatures before running the migration.
CREATE FUNCTION public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,text,text,jsonb) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_cast_end_vote_v2(uuid,text) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_claim_object_v2(uuid,text,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_end_v2(uuid) RETURNS public.strat_meet_sessions_v2 LANGUAGE sql AS 'SELECT NULL::public.strat_meet_sessions_v2';
CREATE FUNCTION public.strat_meet_join_v2(uuid) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_presence_v2(uuid,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_propose_end_v2(uuid) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_set_live_sync_consent_v2(uuid,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION public.strat_meet_start_v2(uuid,text) RETURNS public.strat_meet_sessions_v2 LANGUAGE sql AS 'SELECT NULL::public.strat_meet_sessions_v2';

CREATE FUNCTION private.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,text,text,jsonb) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_cast_end_vote_v2(uuid,text) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_claim_object_v2(uuid,text,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_end_v2(uuid) RETURNS public.strat_meet_sessions_v2 LANGUAGE sql AS 'SELECT NULL::public.strat_meet_sessions_v2';
CREATE FUNCTION private.strat_meet_is_team_member(uuid,uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
CREATE FUNCTION private.strat_meet_join_v2(uuid) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_presence_v2(uuid,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_propose_end_v2(uuid) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_set_live_sync_consent_v2(uuid,boolean) RETURNS jsonb LANGUAGE sql AS 'SELECT NULL::jsonb';
CREATE FUNCTION private.strat_meet_start_v2(uuid,text) RETURNS public.strat_meet_sessions_v2 LANGUAGE sql AS 'SELECT NULL::public.strat_meet_sessions_v2';

CREATE PUBLICATION supabase_realtime FOR TABLE
  public.strat_meet_sessions_v2,
  public.strat_meet_participants_v2,
  public.strat_meet_operations_v2,
  public.strat_meet_board_state_v2,
  public.strat_meet_end_proposals_v2,
  public.strat_meet_end_votes_v2,
  public.strat_meet_object_leases_v2;

-- Representative unrelated module function must survive alongside its tables.
CREATE FUNCTION public.other_module_probe() RETURNS text LANGUAGE sql AS 'SELECT ''still-here''';
SQL

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$MIGRATION"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE
  missing_count integer;
  remaining_count integer;
BEGIN
  SELECT count(*) INTO remaining_count
  FROM (VALUES
    ('public.strat_meet_sessions_v2'),
    ('public.strat_meet_participants_v2'),
    ('public.strat_meet_operations_v2'),
    ('public.strat_meet_board_state_v2'),
    ('public.strat_meet_end_proposals_v2'),
    ('public.strat_meet_end_votes_v2'),
    ('public.strat_meet_live_sync_consents_v2'),
    ('public.strat_meet_object_leases_v2'),
    ('public.strat_meet_drafts')
  ) AS expected(name)
  WHERE to_regclass(name) IS NOT NULL;
  IF remaining_count <> 0 THEN
    RAISE EXCEPTION 'Expected 9 retired tables gone; % remain', remaining_count;
  END IF;

  SELECT count(*) INTO remaining_count
  FROM (VALUES
    ('public.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,text,text,jsonb)'),
    ('public.strat_meet_cast_end_vote_v2(uuid,text)'),
    ('public.strat_meet_claim_object_v2(uuid,text,boolean)'),
    ('public.strat_meet_end_v2(uuid)'),
    ('public.strat_meet_join_v2(uuid)'),
    ('public.strat_meet_presence_v2(uuid,boolean)'),
    ('public.strat_meet_propose_end_v2(uuid)'),
    ('public.strat_meet_set_live_sync_consent_v2(uuid,boolean)'),
    ('public.strat_meet_start_v2(uuid,text)'),
    ('private.strat_meet_append_operation_v2(uuid,uuid,uuid,bigint,text,text,jsonb)'),
    ('private.strat_meet_cast_end_vote_v2(uuid,text)'),
    ('private.strat_meet_claim_object_v2(uuid,text,boolean)'),
    ('private.strat_meet_end_v2(uuid)'),
    ('private.strat_meet_is_team_member(uuid,uuid)'),
    ('private.strat_meet_join_v2(uuid)'),
    ('private.strat_meet_presence_v2(uuid,boolean)'),
    ('private.strat_meet_propose_end_v2(uuid)'),
    ('private.strat_meet_set_live_sync_consent_v2(uuid,boolean)'),
    ('private.strat_meet_start_v2(uuid,text)')
  ) AS expected(signature)
  WHERE to_regprocedure(signature) IS NOT NULL;
  IF remaining_count <> 0 THEN
    RAISE EXCEPTION 'Expected 19 retired functions gone; % remain', remaining_count;
  END IF;

  SELECT count(*) INTO remaining_count
  FROM pg_policies
  WHERE policyname IN (
    'strat meet v2 members read board state',
    'strat meet personal drafts insert own team member',
    'strat meet personal drafts select own team member',
    'strat meet personal drafts update own team member',
    'strat meet v2 proposals read team members',
    'strat meet v2 votes read team members',
    'strat meet v2 members read own sync consent',
    'strat meet v2 members read leases',
    'strat meet v2 members read operations',
    'strat meet v2 participants read team members',
    'strat meet v2 members read sessions',
    'strat meet v2 team members receive ownerless board broadcasts',
    'strat meet v2 team members send ownerless board broadcasts'
  );
  IF remaining_count <> 0 THEN
    RAISE EXCEPTION 'Expected 13 retired policies gone; % remain', remaining_count;
  END IF;

  SELECT count(*) INTO remaining_count
  FROM pg_publication_tables
  WHERE pubname = 'supabase_realtime'
    AND schemaname = 'public'
    AND tablename IN (
      'strat_meet_sessions_v2','strat_meet_participants_v2',
      'strat_meet_operations_v2','strat_meet_board_state_v2',
      'strat_meet_end_proposals_v2','strat_meet_end_votes_v2',
      'strat_meet_object_leases_v2'
    );
  IF remaining_count <> 0 THEN
    RAISE EXCEPTION 'Expected 7 Strat Meet publication members gone; % remain', remaining_count;
  END IF;

  IF to_regclass('public.teams') IS NULL
     OR to_regclass('public.scrim_records') IS NULL
     OR to_regclass('public.tournament_cycles') IS NULL
     OR to_regclass('public.training_sessions') IS NULL
     OR to_regprocedure('public.other_module_probe()') IS NULL THEN
    RAISE EXCEPTION 'An unrelated module table or function was removed';
  END IF;

  IF to_regclass('realtime.messages') IS NULL THEN
    RAISE EXCEPTION 'Realtime stand-in table was unexpectedly removed';
  END IF;
END
$$;

SELECT 'PASS: 9 tables, 19 functions, 13 policies and 7 publication members removed; unrelated module probes preserved' AS result;
SQL
