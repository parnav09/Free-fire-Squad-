-- Retire the remaining Strat Meet V2 database surface.
-- Scope is limited to the nine Strat Meet tables, their 13 live policies,
-- the seven publication members, and the 19 live V2 functions.
-- Storage buckets and unrelated objects are intentionally untouched.

-- ALTER PUBLICATION ... DROP TABLE has no IF EXISTS clause in PostgreSQL 17.
-- Guard each publication removal with an explicit membership IF EXISTS check.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_sessions_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_sessions_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_participants_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_participants_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_operations_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_operations_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_board_state_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_board_state_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_end_proposals_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_end_proposals_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_end_votes_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_end_votes_v2';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'strat_meet_object_leases_v2') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.strat_meet_object_leases_v2';
  END IF;
END
$$;

-- Remove the live RLS policies from the Strat Meet tables.
DROP POLICY IF EXISTS "strat meet v2 members read board state" ON public.strat_meet_board_state_v2;

DROP POLICY IF EXISTS "strat meet personal drafts insert own team member" ON public.strat_meet_drafts;
DROP POLICY IF EXISTS "strat meet personal drafts select own team member" ON public.strat_meet_drafts;
DROP POLICY IF EXISTS "strat meet personal drafts update own team member" ON public.strat_meet_drafts;

DROP POLICY IF EXISTS "strat meet v2 proposals read team members" ON public.strat_meet_end_proposals_v2;
DROP POLICY IF EXISTS "strat meet v2 votes read team members" ON public.strat_meet_end_votes_v2;
DROP POLICY IF EXISTS "strat meet v2 members read own sync consent" ON public.strat_meet_live_sync_consents_v2;
DROP POLICY IF EXISTS "strat meet v2 members read leases" ON public.strat_meet_object_leases_v2;
DROP POLICY IF EXISTS "strat meet v2 members read operations" ON public.strat_meet_operations_v2;
DROP POLICY IF EXISTS "strat meet v2 participants read team members" ON public.strat_meet_participants_v2;
DROP POLICY IF EXISTS "strat meet v2 members read sessions" ON public.strat_meet_sessions_v2;

-- Remove only the two Strat Meet broadcast policies on realtime.messages.
DROP POLICY IF EXISTS "strat meet v2 team members receive ownerless board broadcasts" ON realtime.messages;
DROP POLICY IF EXISTS "strat meet v2 team members send ownerless board broadcasts" ON realtime.messages;

-- Drop public RPC wrappers before their private implementations.
DROP FUNCTION IF EXISTS public.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb);
DROP FUNCTION IF EXISTS public.strat_meet_cast_end_vote_v2(uuid, text);
DROP FUNCTION IF EXISTS public.strat_meet_claim_object_v2(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.strat_meet_end_v2(uuid);
DROP FUNCTION IF EXISTS public.strat_meet_join_v2(uuid);
DROP FUNCTION IF EXISTS public.strat_meet_presence_v2(uuid, boolean);
DROP FUNCTION IF EXISTS public.strat_meet_propose_end_v2(uuid);
DROP FUNCTION IF EXISTS public.strat_meet_set_live_sync_consent_v2(uuid, boolean);
DROP FUNCTION IF EXISTS public.strat_meet_start_v2(uuid, text);

-- Drop private implementations after the public wrappers.
DROP FUNCTION IF EXISTS private.strat_meet_append_operation_v2(uuid, uuid, uuid, bigint, text, text, jsonb);
DROP FUNCTION IF EXISTS private.strat_meet_cast_end_vote_v2(uuid, text);
DROP FUNCTION IF EXISTS private.strat_meet_claim_object_v2(uuid, text, boolean);
DROP FUNCTION IF EXISTS private.strat_meet_end_v2(uuid);
DROP FUNCTION IF EXISTS private.strat_meet_is_team_member(uuid, uuid);
DROP FUNCTION IF EXISTS private.strat_meet_join_v2(uuid);
DROP FUNCTION IF EXISTS private.strat_meet_presence_v2(uuid, boolean);
DROP FUNCTION IF EXISTS private.strat_meet_propose_end_v2(uuid);
DROP FUNCTION IF EXISTS private.strat_meet_set_live_sync_consent_v2(uuid, boolean);
DROP FUNCTION IF EXISTS private.strat_meet_start_v2(uuid, text);

-- Drop only the nine retired Strat Meet tables.
-- CASCADE is confined to these table drops so their own constraints/indexes
-- and internal dependencies are removed with the tables.
DROP TABLE IF EXISTS public.strat_meet_board_state_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_drafts CASCADE;
DROP TABLE IF EXISTS public.strat_meet_end_proposals_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_end_votes_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_live_sync_consents_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_object_leases_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_operations_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_participants_v2 CASCADE;
DROP TABLE IF EXISTS public.strat_meet_sessions_v2 CASCADE;
