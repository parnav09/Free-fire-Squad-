#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"

OWNER="11000000-0000-0000-0000-000000000001"
IGL="11000000-0000-0000-0000-000000000002"
PLAYER="11000000-0000-0000-0000-000000000003"
TEAM="21000000-0000-0000-0000-000000000001"
SESSION=""

psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users(id) VALUES ('$OWNER'),('$IGL'),('$PLAYER') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.teams(id,owner_id) VALUES ('$TEAM','$OWNER')
  ON CONFLICT (id) DO UPDATE SET owner_id=excluded.owner_id;
INSERT INTO public.team_members(team_id,user_id,status,display_name,player_number)
VALUES ('$TEAM','$IGL','active','Concurrent IGL',4),('$TEAM','$PLAYER','active','Concurrent Player',3);
INSERT INTO public.team_settings(team_id,setting_key,setting_value)
VALUES ('$TEAM','igl_user_id',to_jsonb('$IGL'::text));
SQL

SESSION="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$OWNER',false); SELECT (public.strat_meet_create_session('$TEAM','bermuda')).id; " | tail -n 1)"
if [[ ! "$SESSION" =~ ^[0-9a-f-]{36}$ ]]; then
  echo "Could not create an isolated server-backed collaboration session: $SESSION" >&2
  exit 1
fi

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
OP_A="31000000-0000-0000-0000-000000000001"
OP_B="31000000-0000-0000-0000-000000000002"
CLIENT_A="41000000-0000-0000-0000-000000000001"
CLIENT_B="41000000-0000-0000-0000-000000000002"

append_race() {
  local actor="$1" op="$2" client="$3" output="$4"
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 >"$output" 2>&1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$actor',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','$op','$client',1,1,0,'create','race-object',
 jsonb_build_object('id','race-object','kind','pin','x',0.25,'y',0.25,'label','concurrent')
);
SQL
}

set +e
append_race "$OWNER" "$OP_A" "$CLIENT_A" "$tmpdir/a.out" & pid_a=$!
append_race "$IGL" "$OP_B" "$CLIENT_B" "$tmpdir/b.out" & pid_b=$!
wait "$pid_a"; status_a=$?
wait "$pid_b"; status_b=$?
set -e

if [[ "$status_a" -eq 0 && "$status_b" -ne 0 ]]; then
  WIN_ACTOR="$OWNER"; WIN_OP="$OP_A"; WIN_CLIENT="$CLIENT_A"; WIN_OUTPUT="$tmpdir/a.out"; LOSER_OUTPUT="$tmpdir/b.out"
elif [[ "$status_b" -eq 0 && "$status_a" -ne 0 ]]; then
  WIN_ACTOR="$IGL"; WIN_OP="$OP_B"; WIN_CLIENT="$CLIENT_B"; WIN_OUTPUT="$tmpdir/b.out"; LOSER_OUTPUT="$tmpdir/a.out"
else
  cat "$tmpdir/a.out" "$tmpdir/b.out" >&2
  echo "Expected exactly one same-object concurrent append to win." >&2
  exit 1
fi

if ! grep -q "object_revision_conflict" "$LOSER_OUTPUT"; then
  cat "$tmpdir/a.out" "$tmpdir/b.out" >&2
  echo "The losing concurrent append did not fail with the authoritative revision conflict." >&2
  exit 1
fi

# A retry by the original actor with the same operation identity must return the
# original server sequence, not create a second journal row.
DUPLICATE_OUTPUT="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$WIN_ACTOR',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','$WIN_OP','$WIN_CLIENT',1,1,0,'create','race-object',
 jsonb_build_object('id','race-object','kind','pin','x',0.25,'y',0.25,'label','concurrent')
);
SQL
)"
if ! grep -q '"duplicate": true' <<<"$DUPLICATE_OUTPUT"; then
  echo "Idempotent retry did not return the original accepted operation." >&2
  echo "$DUPLICATE_OUTPUT" >&2
  exit 1
fi

# Independent objects from two editors may both commit. The database assigns
# distinct monotonically increasing operation sequences under concurrent load.
append_independent() {
  local actor="$1" op="$2" client="$3" object="$4" output="$5"
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 >"$output" 2>&1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$actor',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','$op','$client',2,1,0,'create','$object',
 jsonb_build_object('id','$object','kind','pin','x',0.5,'y',0.5,'label','$object')
);
SQL
}
append_independent "$OWNER" "31000000-0000-0000-0000-000000000003" "41000000-0000-0000-0000-000000000001" "independent-a" "$tmpdir/ind-a.out" & pid_a=$!
append_independent "$IGL" "31000000-0000-0000-0000-000000000004" "41000000-0000-0000-0000-000000000002" "independent-b" "$tmpdir/ind-b.out" & pid_b=$!
wait "$pid_a"
wait "$pid_b"

# A small, ordered multi-object edit is committed by one atomic server RPC.
BATCH_ARGS="jsonb_build_array(
 jsonb_build_object('session_id','$SESSION','op_id','31000000-0000-0000-0000-000000000005','client_id','41000000-0000-0000-0000-000000000001','client_sequence',3,'board_generation',1,'base_revision',0,'operation_type','create','object_id','batch-a','payload',jsonb_build_object('id','batch-a','kind','pin','x',0.3,'y',0.3,'label','batch-a'),'history_before_payload',null,'history_before_index',null),
 jsonb_build_object('session_id','$SESSION','op_id','31000000-0000-0000-0000-000000000006','client_id','41000000-0000-0000-0000-000000000001','client_sequence',4,'board_generation',1,'base_revision',0,'operation_type','create','object_id','batch-b','payload',jsonb_build_object('id','batch-b','kind','pin','x',0.7,'y',0.7,'label','batch-b'),'history_before_payload',null,'history_before_index',null)
)"
BATCH_RESULT="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_append_operations_batch('$SESSION',$BATCH_ARGS);
SQL
)"
if [[ "$(grep -o '"accepted": true' <<<"$BATCH_RESULT" | wc -l | tr -d ' ')" != "2" ]]; then
  echo "The bounded operation batch did not return two accepted acknowledgements: $BATCH_RESULT" >&2
  exit 1
fi

# Replaying the same batch is idempotent and must not add journal rows.
DUPLICATE_BATCH="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_append_operations_batch('$SESSION',$BATCH_ARGS);
SQL
)"
if [[ "$(grep -o '"duplicate": true' <<<"$DUPLICATE_BATCH" | wc -l | tr -d ' ')" != "2" ]]; then
  echo "Batch replay did not return two duplicate acknowledgements: $DUPLICATE_BATCH" >&2
  exit 1
fi

# A failure in the second operation must roll back the first operation in the same batch.
psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
DO \$verify\$
BEGIN
  PERFORM public.strat_meet_append_operations_batch('$SESSION',jsonb_build_array(
    jsonb_build_object('session_id','$SESSION','op_id','31000000-0000-0000-0000-000000000007','client_id','41000000-0000-0000-0000-000000000001','client_sequence',5,'board_generation',1,'base_revision',0,'operation_type','create','object_id','atomic-batch','payload',jsonb_build_object('id','atomic-batch','kind','pin','x',0.4,'y',0.4,'label','atomic'),'history_before_payload',null),
    jsonb_build_object('session_id','$SESSION','op_id','31000000-0000-0000-0000-000000000008','client_id','41000000-0000-0000-0000-000000000001','client_sequence',6,'board_generation',1,'base_revision',99,'operation_type','update','object_id','atomic-batch','payload',jsonb_build_object('label','must roll back'),'history_before_payload',jsonb_build_object('label','atomic'))
  ));
  RAISE EXCEPTION 'invalid second batch operation unexpectedly succeeded';
EXCEPTION WHEN serialization_failure THEN NULL;
END
\$verify\$;
SQL
ATOMIC_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_operations WHERE session_id='$SESSION' AND object_id='atomic-batch';")"
if [[ "$ATOMIC_ROWS" != "0" ]]; then
  echo "Atomic batch failure left a partial journal write: $ATOMIC_ROWS" >&2
  exit 1
fi

RESULT="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*)||':'||count(DISTINCT operation_sequence)||':'||min(operation_sequence)||':'||max(operation_sequence) FROM public.strat_meet_operations WHERE session_id='$SESSION' AND board_generation=1;")"
if [[ "$RESULT" != "5:5:1:5" ]]; then
  echo "Unexpected authoritative journal sequence/count after concurrent writes: $RESULT" >&2
  exit 1
fi

VISIBLE_TO_IGL="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','$IGL',false); SELECT count(*)||':'||count(DISTINCT actor_id) FROM public.strat_meet_operations WHERE session_id='$SESSION' AND board_generation=1;" | tail -n 1)"
if [[ "$VISIBLE_TO_IGL" != "5:2" ]]; then
  echo "The second authenticated editor did not observe the shared server journal: $VISIBLE_TO_IGL" >&2
  exit 1
fi
# Tool Access grant/revoke races are serialized by the meeting row lock and remain idempotent.
grant_race() {
  local actor="$1" output="$2"
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 >"$output" 2>&1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$actor',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',true);
SQL
}
revoke_race() {
  local actor="$1" output="$2"
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 >"$output" 2>&1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$actor',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',false);
SQL
}
grant_race "$OWNER" "$tmpdir/grant-owner.out" & grant_owner_pid=$!
grant_race "$IGL" "$tmpdir/grant-igl.out" & grant_igl_pid=$!
wait "$grant_owner_pid"
wait "$grant_igl_pid"
GRANT_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
if [[ "$GRANT_ROWS" != "1" ]]; then
  echo "Concurrent Owner/IGL grants produced an inconsistent permission set: $GRANT_ROWS" >&2
  exit 1
fi
# A newly granted player and the Owner can commit separate board objects concurrently.
append_granted_player() {
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$PLAYER',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','31000000-0000-0000-0000-000000000009','41000000-0000-0000-0000-000000000003',
 1,1,0,'create','granted-player-object',
 jsonb_build_object('id','granted-player-object','kind','pin','x',0.2,'y',0.6,'label','granted-player')
);
SQL
}
append_owner_after_grant() {
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','31000000-0000-0000-0000-000000000010','41000000-0000-0000-0000-000000000001',
 6,1,0,'create','owner-after-grant-object',
 jsonb_build_object('id','owner-after-grant-object','kind','pin','x',0.8,'y',0.6,'label','owner-after-grant')
);
SQL
}
append_granted_player >"$tmpdir/granted-player.out" & granted_player_pid=$!
append_owner_after_grant >"$tmpdir/owner-after-grant.out" & owner_after_grant_pid=$!
wait "$granted_player_pid"
wait "$owner_after_grant_pid"
GRANTED_MULTI_EDIT="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(DISTINCT actor_id)||':'||count(*) FROM public.strat_meet_operations WHERE session_id='$SESSION' AND object_id IN ('granted-player-object','owner-after-grant-object');")"
if [[ "$GRANTED_MULTI_EDIT" != "2:2" ]]; then
  echo "Owner and granted player could not commit concurrently: $GRANTED_MULTI_EDIT" >&2
  exit 1
fi

# Checkpoint creation and a concurrent append serialize on the same meeting lock.
# The append must land after the checkpoint boundary and remain in the journal.
checkpoint_with_delay() {
  psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_checkpoint_board(
 '$SESSION',
 (SELECT jsonb_agg(payload ORDER BY operation_sequence)
  FROM public.strat_meet_operations
  WHERE session_id='$SESSION' AND board_generation=1 AND operation_sequence<=7
    AND operation_type='create'),
  7, 1,
  (SELECT jsonb_object_agg(object_id,object_revision)
   FROM (SELECT object_id,max(object_revision) AS object_revision
         FROM public.strat_meet_operations
         WHERE session_id='$SESSION' AND board_generation=1 AND operation_sequence<=7
         GROUP BY object_id) revisions)
);
SELECT pg_sleep(0.5);
COMMIT;
SQL
}
append_during_checkpoint() {
  sleep 0.1
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_append_operation_v2(
 '$SESSION','31000000-0000-0000-0000-000000000011','$CLIENT_A',
 7,1,0,'create','after-checkpoint',
 jsonb_build_object('id','after-checkpoint','kind','pin','x',0.9,'y',0.9,'label','after checkpoint')
);
SQL
}
checkpoint_with_delay >"$tmpdir/checkpoint.out" 2>&1 & checkpoint_pid=$!
append_during_checkpoint >"$tmpdir/append-after-checkpoint.out" 2>&1 & append_checkpoint_pid=$!
wait "$checkpoint_pid"
wait "$append_checkpoint_pid"
CHECKPOINT_BOUNDARY="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT checkpoint_operation_sequence||':'||operation_sequence_number||':'||jsonb_array_length(operation_checkpoint_snapshot)||':'||(SELECT count(*) FROM public.strat_meet_operations o WHERE o.session_id=l.session_id AND o.operation_sequence>l.checkpoint_operation_sequence) FROM public.strat_meet_live_state l WHERE session_id='$SESSION';")"
if [[ "$CHECKPOINT_BOUNDARY" != "7:8:7:1" ]]; then
  echo "Concurrent append was lost or incorrectly folded into the checkpoint boundary: $CHECKPOINT_BOUNDARY" >&2
  cat "$tmpdir/checkpoint.out" "$tmpdir/append-after-checkpoint.out" >&2
  exit 1
fi
# Duplicate grant calls are safe and preserve the original grant metadata.
GRANT_METADATA_BEFORE="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT granted_by::text||':'||granted_at::text FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',true);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',true);
SQL
GRANT_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
GRANT_METADATA_AFTER="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT granted_by::text||':'||granted_at::text FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
if [[ "$GRANT_ROWS" != "1" || "$GRANT_METADATA_BEFORE" != "$GRANT_METADATA_AFTER" ]]; then
  echo "Repeated grants changed the original permission metadata or created duplicate rows." >&2
  exit 1
fi
revoke_race "$OWNER" "$tmpdir/revoke-owner.out" & revoke_owner_pid=$!
revoke_race "$IGL" "$tmpdir/revoke-igl.out" & revoke_igl_pid=$!
wait "$revoke_owner_pid"
wait "$revoke_igl_pid"
GRANT_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
if [[ "$GRANT_ROWS" != "0" ]]; then
  echo "Concurrent revocations left an inconsistent permission row: $GRANT_ROWS" >&2
  exit 1
fi
# Repeated revocation is idempotent.
psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',false);
SQL
GRANT_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
if [[ "$GRANT_ROWS" != "0" ]]; then
  echo "Repeated revocations restored or retained a permission row: $GRANT_ROWS" >&2
  exit 1
fi
# A normal active player cannot administer another player's Tool Access.
if psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$PLAYER',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$IGL',true);
SQL
then
  echo "Non-controller player unexpectedly administered Tool Access." >&2
  exit 1
fi

# A concurrent membership deactivation and grant must resolve to no surviving authority.
grant_during_departure() {
  psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 >"$tmpdir/grant-departure.out" 2>&1 <<SQL
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$OWNER',false);
SELECT public.strat_meet_set_tool_access('$SESSION','$PLAYER',true);
SQL
}
deactivate_player() {
  psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 >"$tmpdir/deactivate-player.out" 2>&1 <<SQL
BEGIN;
UPDATE public.team_members SET status='inactive'
WHERE team_id='$TEAM' AND user_id='$PLAYER';
SELECT pg_sleep(0.5);
COMMIT;
SQL
}
set +e
deactivate_player & deactivate_player_pid=$!
sleep 0.1
grant_during_departure & grant_departure_pid=$!
wait "$grant_departure_pid"; grant_departure_status=$?
wait "$deactivate_player_pid"; deactivate_player_status=$?
set -e
if [[ "$deactivate_player_status" -ne 0 ]]; then
  cat "$tmpdir/deactivate-player.out" >&2
  echo "Concurrent member deactivation failed." >&2
  exit 1
fi
if [[ "$grant_departure_status" -ne 0 ]] && ! grep -q "tool_access_target_not_active" "$tmpdir/grant-departure.out"; then
  cat "$tmpdir/grant-departure.out" >&2
  echo "Concurrent grant failed for an unexpected reason." >&2
  exit 1
fi
MEMBERSHIP_GRANT_STATE="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT tm.status||':'||(SELECT count(*) FROM public.strat_meet_tool_access a WHERE a.session_id='$SESSION' AND a.user_id='$PLAYER') FROM public.team_members tm WHERE tm.team_id='$TEAM' AND tm.user_id='$PLAYER';")"
if [[ "$MEMBERSHIP_GRANT_STATE" != "inactive:0" ]]; then
  echo "Concurrent membership deactivation and Tool Access grant left stale authority: $MEMBERSHIP_GRANT_STATE" >&2
  exit 1
fi
psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<SQL
UPDATE public.team_members SET status='active'
WHERE team_id='$TEAM' AND user_id='$PLAYER';
SQL
REACTIVATED_GRANT_ROWS="$(psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.strat_meet_tool_access WHERE session_id='$SESSION' AND user_id='$PLAYER';")"
if [[ "$REACTIVATED_GRANT_ROWS" != "0" ]]; then
  echo "Reactivation silently restored a grant after the membership race: $REACTIVATED_GRANT_ROWS" >&2
  exit 1
fi
echo "Server-backed PostgreSQL collaboration concurrency passed: operation conflicts, independent editors, atomic batches, duplicate replay, concurrent Owner/IGL grant/revoke serialization, idempotency and controller-only administration and membership/grant race safety."
