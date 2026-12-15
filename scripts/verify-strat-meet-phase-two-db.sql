\set ON_ERROR_STOP on

INSERT INTO auth.users(id) VALUES
 ('10000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002'),
 ('10000000-0000-0000-0000-000000000003'),
 ('10000000-0000-0000-0000-000000000004'),
 ('10000000-0000-0000-0000-000000000005'),
 ('10000000-0000-0000-0000-000000000006'),
 ('10000000-0000-0000-0000-000000000007');
INSERT INTO public.teams(id,owner_id)
VALUES ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
INSERT INTO public.team_members(team_id,user_id,status,display_name,player_number)
VALUES
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','active','Assigned IGL',4),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','active','Viewer',2),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004','active','Player Four',3),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','active','Player Five',1);
UPDATE public.team_members
SET display_name='Collision Player'
WHERE team_id='20000000-0000-0000-0000-000000000001'
  AND user_id IN ('10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004');
DO $duplicate_display_identity$
DECLARE v_count integer; v_distinct_ids integer;
BEGIN
 SELECT count(*),count(DISTINCT user_id) INTO v_count,v_distinct_ids
 FROM public.team_members
 WHERE team_id='20000000-0000-0000-0000-000000000001' AND display_name='Collision Player';
 IF v_count<>2 OR v_distinct_ids<>2 THEN
  RAISE EXCEPTION 'duplicate display names must remain distinct member identities';
 END IF;
 IF '10000000-0000-0000-0000-000000000001'::uuid='10000000-0000-0000-0000-000000000002'::uuid THEN
  RAISE EXCEPTION 'Owner and assigned IGL must retain distinct user identities';
 END IF;
END $duplicate_display_identity$;

INSERT INTO public.team_settings(team_id,setting_key,setting_value)
VALUES ('20000000-0000-0000-0000-000000000001','igl_user_id',to_jsonb('10000000-0000-0000-0000-000000000002'::text));

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session('20000000-0000-0000-0000-000000000001','bermuda')).id AS session_id \gset
SELECT set_config('test.session_id', :'session_id', false);
SELECT 'strat-meet/'||current_setting('test.session_id')||'/'||auth.uid()::text||'/scope-test.webp' AS asset_path \gset
-- Diagnose each INSERT-policy predicate under the same authenticated role before attempting the write.
SELECT jsonb_build_object(
 'role',current_user,
 'auth_uid',auth.uid(),
 'bucket_matches','strat-meet-assets'='strat-meet-assets',
 'path_matches',(:'asset_path' ~* '^strat-meet/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9._-]{1,120}$'),
 'path_user_matches',split_part(:'asset_path','/',3)=auth.uid()::text,
 'session_exists',exists(select 1 from public.strat_meet_sessions s where s.id=current_setting('test.session_id')::uuid),
 'session_active',exists(select 1 from public.strat_meet_sessions s where s.id=current_setting('test.session_id')::uuid and s.status='active'),
 'session_unexpired',exists(select 1 from public.strat_meet_sessions s where s.id=current_setting('test.session_id')::uuid and s.expires_at>now()),
 'can_edit_board',public.strat_meet_can_edit_board(current_setting('test.session_id')::uuid)
) AS storage_insert_policy_diagnostics;
SELECT policyname,permissive,roles,cmd,qual,with_check
FROM pg_policies WHERE schemaname='storage' AND tablename='objects' ORDER BY policyname;
INSERT INTO storage.objects(bucket_id,name,owner_id)
VALUES('strat-meet-assets',:'asset_path',auth.uid());
SELECT set_config('test.asset_path', :'asset_path', false);
-- Team ownership can change while a meeting row still records its original session owner.
-- The current team Owner must retain access to private board assets via team ownership.
RESET ROLE;
UPDATE public.teams SET owner_id='10000000-0000-0000-0000-000000000007'
WHERE id='20000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000007',false);
SELECT set_config('test.new_owner_asset_path','strat-meet/'||current_setting('test.session_id')||'/'||auth.uid()::text||'/new-team-owner.webp',false);
DO $team_owner_asset_read$
DECLARE v_count integer;
BEGIN
 SELECT count(*) INTO v_count FROM storage.objects
 WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.asset_path');
 IF v_count<>1 THEN RAISE EXCEPTION 'current team Owner cannot read assets when session owner identity differs'; END IF;
END $team_owner_asset_read$;
INSERT INTO storage.objects(bucket_id,name,owner_id)
VALUES('strat-meet-assets',current_setting('test.new_owner_asset_path'),auth.uid());
DELETE FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.new_owner_asset_path');
DO $team_owner_asset_cleanup$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.new_owner_asset_path')) THEN
  RAISE EXCEPTION 'current team Owner could not clean its own scoped asset';
 END IF;
END $team_owner_asset_cleanup$;
RESET ROLE;
UPDATE public.teams SET owner_id='10000000-0000-0000-0000-000000000001'
WHERE id='20000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $asset_access$
DECLARE v_count integer; v_deleted integer;
BEGIN
 SELECT count(*) INTO v_count FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.asset_path');
 IF v_count<>1 THEN RAISE EXCEPTION 'active team member could not read shared private asset'; END IF;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name,owner_id)
  VALUES('strat-meet-assets','strat-meet/'||current_setting('test.session_id')||'/'||auth.uid()::text||'/forbidden.webp',auth.uid());
  RAISE EXCEPTION 'viewer unexpectedly uploaded a shared asset';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 DELETE FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.asset_path');
 GET DIAGNOSTICS v_deleted = ROW_COUNT;
 IF v_deleted<>0 THEN RAISE EXCEPTION 'viewer unexpectedly deleted a shared asset'; END IF;
END $asset_access$;
-- The uploader (Owner) can clean up its own scoped asset.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DELETE FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.asset_path');
DO $asset_cleanup$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.asset_path')) THEN
  RAISE EXCEPTION 'authorized Owner cleanup did not remove its scoped asset';
 END IF;
END $asset_cleanup$;
-- The active assigned IGL also has permanent edit authority and may upload/clean up its own asset.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT 'strat-meet/'||current_setting('test.session_id')||'/'||auth.uid()::text||'/igl-scope-test.webp' AS editor_asset_path \gset
SELECT set_config('test.editor_asset_path', :'editor_asset_path', false);
INSERT INTO storage.objects(bucket_id,name,owner_id)
VALUES('strat-meet-assets',:'editor_asset_path',auth.uid());
DELETE FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=:'editor_asset_path';
DO $asset_cleanup$
BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.editor_asset_path')) THEN
  RAISE EXCEPTION 'authorized IGL cleanup did not remove its scoped asset';
 END IF;
END $asset_cleanup$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_commit_focus(
 current_setting('test.session_id')::uuid,
 jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.1,'y',0.2,'width',0.5,'height',0.4),'sent_at',now()),
 1
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_commit_focus(
 current_setting('test.session_id')::uuid,
 jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.2,'y',0.1,'width',0.4,'height',0.6),'sent_at',now()),
 2
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $verify$
BEGIN
 PERFORM public.strat_meet_commit_focus(
  current_setting('test.session_id')::uuid,
  jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.1,'y',0.1,'width',0.5,'height',0.5),'sent_at',now()),
  3
 );
 RAISE EXCEPTION 'viewer unexpectedly published shared focus';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $verify$
DECLARE v_state public.strat_meet_live_state;
BEGIN
 SELECT * INTO v_state FROM public.strat_meet_live_state WHERE session_id=current_setting('test.session_id')::uuid;
 IF v_state.focus_sequence_number<>2 OR v_state.focus_state->'region'->>'x'<>'0.2'
   OR v_state.operation_sequence_number<>0 THEN
  RAISE EXCEPTION 'normalized focus sequence/state was not isolated from board operation sequence';
 END IF;
 BEGIN
  PERFORM public.strat_meet_commit_focus(
   current_setting('test.session_id')::uuid,
   jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.8,'y',0.1,'width',0.4,'height',0.5),'sent_at',now()),
   3
  );
  RAISE EXCEPTION 'out-of-bounds focus region unexpectedly accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $verify$;

-- An explicitly granted active player may publish normalized shared focus.
SELECT public.strat_meet_set_tool_access(current_setting('test.session_id')::uuid,'10000000-0000-0000-0000-000000000004'::uuid,true);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT set_config('test.focus_sent_at',now()::text,false);
SELECT public.strat_meet_commit_focus(
 current_setting('test.session_id')::uuid,
 jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.3,'y',0.2,'width',0.35,'height',0.4),'sent_at',current_setting('test.focus_sent_at')),
 3
);
DO $focus_retry$
DECLARE v_state public.strat_meet_live_state;
BEGIN
 v_state:=public.strat_meet_commit_focus(
  current_setting('test.session_id')::uuid,
  jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.3,'y',0.2,'width',0.35,'height',0.4),'sent_at',current_setting('test.focus_sent_at')),
  3
 );
 IF v_state.focus_sequence_number<>3 OR v_state.focus_state->>'actor_id'<>'10000000-0000-0000-0000-000000000004' THEN
  RAISE EXCEPTION 'exact shared-focus retry was not idempotent';
 END IF;
END $focus_retry$;
DO $focus_stale_cursor$
DECLARE v_state public.strat_meet_live_state;
BEGIN
 v_state:=public.strat_meet_commit_focus(
  current_setting('test.session_id')::uuid,
  jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera','region',jsonb_build_object('x',0.1,'y',0.1,'width',0.2,'height',0.2),'sent_at',current_setting('test.focus_sent_at')),
  3
 );
 IF v_state.focus_sequence_number<>4 OR v_state.focus_state->>'actor_id'<>'10000000-0000-0000-0000-000000000004'
   OR v_state.focus_state->'region'->>'x'<>'0.1' THEN
  RAISE EXCEPTION 'stale client cursor did not receive the next server focus sequence';
 END IF;
END $focus_stale_cursor$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $verify$
DECLARE v_state public.strat_meet_live_state;
BEGIN
 SELECT * INTO v_state FROM public.strat_meet_live_state WHERE session_id=current_setting('test.session_id')::uuid;
 IF v_state.focus_sequence_number<>4 OR v_state.focus_state->>'actor_id'<>'10000000-0000-0000-0000-000000000004'
   OR v_state.focus_state->'region'->>'x'<>'0.1' THEN
  RAISE EXCEPTION 'server-allocated shared focus sequence was not persisted';
 END IF;
END $verify$;

-- Unsupported maps and malformed snapshots must be rejected.
DO $$
BEGIN
  PERFORM public.strat_meet_create_session('20000000-0000-0000-0000-000000000001','not-a-map');
  RAISE EXCEPTION 'unsupported map unexpectedly accepted';
EXCEPTION WHEN invalid_parameter_value THEN NULL;
END $$;
DO $$
BEGIN
  PERFORM public.strat_meet_commit_board(current_setting('test.session_id')::uuid,'[{"id":"bad","kind":"pin","x":2,"y":0.5,"label":"PLAN","pinType":"PLAN"}]'::jsonb,1);
  RAISE EXCEPTION 'invalid snapshot unexpectedly accepted';
EXCEPTION WHEN invalid_parameter_value THEN NULL;
END $$;

SELECT public.strat_meet_heartbeat(current_setting('test.session_id')::uuid);
SELECT public.strat_meet_commit_board(
  current_setting('test.session_id')::uuid,
  '[{"id":"pin-1","kind":"pin","x":0.25,"y":0.4,"label":"PLAN","pinType":"PLAN"}]'::jsonb,
  1
);

-- One active meeting per team is enforced atomically.
DO $$
BEGIN
  PERFORM public.strat_meet_create_session('20000000-0000-0000-0000-000000000001','bermuda');
  RAISE EXCEPTION 'duplicate active meeting unexpectedly accepted';
EXCEPTION WHEN unique_violation THEN NULL;
END $$;

SELECT set_config('realtime.topic','strat-meet:' || current_setting('test.session_id')::uuid,false);
INSERT INTO realtime.messages(extension,topic)
VALUES ('broadcast','strat-meet:' || current_setting('test.session_id')::uuid);

-- The assigned active IGL can request handover; only the current Presenter can accept.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT (public.strat_meet_request_handover(current_setting('test.session_id')::uuid)).id AS handover_id \gset
SELECT set_config('test.handover_id', :'handover_id', false);

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
RESET ROLE;
UPDATE public.strat_meet_sessions SET expires_at=now()+interval '1 minute'
WHERE id=current_setting('test.session_id')::uuid;
SET ROLE authenticated;
SELECT public.strat_meet_respond_handover(current_setting('test.handover_id')::uuid,true);
DO $handover_refresh$
BEGIN
 IF (SELECT expires_at<=now()+interval '1 hour' FROM public.strat_meet_sessions
     WHERE id=current_setting('test.session_id')::uuid) THEN
  RAISE EXCEPTION 'accepted Presenter handover did not refresh the meeting expiry';
 END IF;
END $handover_refresh$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_heartbeat(current_setting('test.session_id')::uuid);
SELECT public.strat_meet_commit_board(
  current_setting('test.session_id')::uuid,
  '[{"id":"pin-2","kind":"pin","x":0.7,"y":0.3,"label":"HOLD","pinType":"HOLD"}]'::jsonb,
  2
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $legacy_journal_gate$
BEGIN
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.session_id')::uuid,
      '30000000-0000-0000-0000-000000000095'::uuid,
      '40000000-0000-0000-0000-000000000095'::uuid,
      1, 1, 0, 'create', 'before-legacy-checkpoint',
      '{"id":"before-legacy-checkpoint","kind":"pin","x":0.2,"y":0.2,"label":"blocked"}'::jsonb
    );
    RAISE EXCEPTION 'journal append bypassed pending legacy snapshot adoption';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM NOT LIKE '%legacy_checkpoint_required%' THEN RAISE; END IF;
  END;
END $legacy_journal_gate$;
SELECT public.strat_meet_checkpoint_board(
  current_setting('test.session_id')::uuid,
  '[{"id":"pin-2","kind":"pin","x":0.7,"y":0.3,"label":"HOLD","pinType":"HOLD"}]'::jsonb,
  0, 1, '{"pin-2":0}'::jsonb
);
DO $legacy_checkpoint_adoption$
DECLARE v_checkpoint jsonb; v_version bigint; v_revisions jsonb;
BEGIN
  SELECT operation_checkpoint_snapshot,checkpoint_snapshot_sequence_number,object_revisions
    INTO v_checkpoint,v_version,v_revisions
  FROM public.strat_meet_live_state
  WHERE session_id=current_setting('test.session_id')::uuid;
  IF v_checkpoint<>'[{"id":"pin-2","kind":"pin","x":0.7,"y":0.3,"label":"HOLD","pinType":"HOLD"}]'::jsonb
     OR v_version<>2 OR v_revisions->>'pin-2'<>'0' THEN
    RAISE EXCEPTION 'legacy snapshot was not safely adopted as the initial journal checkpoint';
  END IF;
END $legacy_checkpoint_adoption$;
INSERT INTO realtime.messages(extension,topic)
VALUES ('broadcast','strat-meet:' || current_setting('test.session_id')::uuid);

-- An ordinary member may publish presence and read the live board, but cannot broadcast or mutate it.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
INSERT INTO realtime.messages(extension,topic)
VALUES ('presence','strat-meet:' || current_setting('test.session_id')::uuid);
DO $$
BEGIN
  INSERT INTO realtime.messages(extension,topic)
  VALUES ('broadcast','strat-meet:' || current_setting('test.session_id')::uuid);
  RAISE EXCEPTION 'viewer broadcast unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.strat_meet_sessions WHERE id=current_setting('test.session_id')::uuid;
  IF n <> 1 THEN RAISE EXCEPTION 'active team member cannot read meeting session'; END IF;
  SELECT count(*) INTO n FROM public.strat_meet_live_state WHERE session_id=current_setting('test.session_id')::uuid;
  IF n <> 1 THEN RAISE EXCEPTION 'active team member cannot read live board'; END IF;
END $$;
DO $$
BEGIN
  PERFORM public.strat_meet_commit_board(current_setting('test.session_id')::uuid,'[]'::jsonb,3);
  RAISE EXCEPTION 'viewer board write unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
DO $$
BEGIN
  UPDATE public.strat_meet_sessions SET map_id='alpine' WHERE id=current_setting('test.session_id')::uuid;
  RAISE EXCEPTION 'direct table write unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- Player Four and Player Five are active team members; use a dedicated sixth identity for the non-member RLS check.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',false);
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.strat_meet_sessions;
  IF n <> 0 THEN RAISE EXCEPTION 'non-member can read team meeting'; END IF;
END $$;

-- Owner takeover must refresh the meeting lifetime as well as the Presenter lease.
RESET ROLE;
UPDATE public.strat_meet_sessions SET expires_at=now()+interval '1 minute'
WHERE id=current_setting('test.session_id')::uuid;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_takeover(current_setting('test.session_id')::uuid);
DO $takeover_refresh$
BEGIN
 IF (SELECT expires_at<=now()+interval '1 hour' FROM public.strat_meet_sessions
     WHERE id=current_setting('test.session_id')::uuid) THEN
  RAISE EXCEPTION 'Owner takeover did not refresh the meeting expiry';
 END IF;
END $takeover_refresh$;
SELECT public.strat_meet_end_session(current_setting('test.session_id')::uuid);
DO $$
DECLARE current_status text;
BEGIN
  SELECT status INTO current_status FROM public.strat_meet_sessions WHERE id=current_setting('test.session_id')::uuid;
  IF current_status <> 'ended' THEN RAISE EXCEPTION 'Owner could not end the meeting'; END IF;
END $$;


-- QA follow-up: Owner can choose the assigned IGL as the single active presenter.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session_selected(
  '20000000-0000-0000-0000-000000000001','bermuda','10000000-0000-0000-0000-000000000002'
)).id AS selected_session_id \gset
SELECT set_config('test.selected_session_id', :'selected_session_id', false);

-- The selected IGL can persist a shared camera transform.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_heartbeat(current_setting('test.selected_session_id')::uuid);
SELECT public.strat_meet_commit_camera(
  current_setting('test.selected_session_id')::uuid,
  '{"zoom":2.25,"x":-140,"y":90}'::jsonb,
  1
);

-- The legacy append RPC must not be callable directly by authenticated clients.
DO $legacy_append_privilege$
BEGIN
  IF has_function_privilege('authenticated','public.strat_meet_append_operation(uuid,uuid,uuid,bigint,bigint,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'legacy append RPC still bypasses server object revision validation';
  END IF;
END $legacy_append_privilege$;

-- Durable operation journal is independent of the legacy snapshot and camera sequences.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000001'::uuid,
  '40000000-0000-0000-0000-000000000001'::uuid,
  1, 1, 0, 'create', 'op-pin-1',
  '{"id":"op-pin-1","kind":"pin","x":0.4,"y":0.6,"label":"PLAN","pinType":"PLAN"}'::jsonb
);
-- Replaying the same operation ID and client sequence is idempotent.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000001'::uuid,
  '40000000-0000-0000-0000-000000000001'::uuid,
  1, 1, 0, 'create', 'op-pin-1',
  '{"id":"op-pin-1","kind":"pin","x":0.4,"y":0.6,"label":"PLAN","pinType":"PLAN"}'::jsonb
);

-- Reusing the same operation ID with changed content must fail closed.
DO $operation_id_reuse$
BEGIN
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.selected_session_id')::uuid,
      '30000000-0000-0000-0000-000000000001'::uuid,
      '40000000-0000-0000-0000-000000000001'::uuid,
      1, 1, 0, 'create', 'op-pin-1',
      '{"id":"op-pin-1","kind":"pin","x":0.4,"y":0.6,"label":"CHANGED","pinType":"PLAN"}'::jsonb
    );
    RAISE EXCEPTION 'operation ID reuse with changed payload was unexpectedly accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM NOT LIKE '%operation_id_reuse%' THEN RAISE; END IF;
  END;
END $operation_id_reuse$;
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000002'::uuid,
  '40000000-0000-0000-0000-000000000001'::uuid,
  2, 1, 1, 'move', 'op-pin-1', '{"x":0.45,"y":0.65}'::jsonb
);
DO $verify$
DECLARE v_ops bigint; v_op_seq bigint; v_checkpoint bigint; v_snapshot jsonb;
BEGIN
  SELECT count(*) INTO v_ops FROM public.strat_meet_operations
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  SELECT operation_sequence_number,checkpoint_operation_sequence,snapshot
    INTO v_op_seq,v_checkpoint,v_snapshot FROM public.strat_meet_live_state
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF v_ops <> 2 OR v_op_seq <> 2 OR v_checkpoint <> 0 THEN
    RAISE EXCEPTION 'operation idempotency or independent sequencing failed';
  END IF;
  IF v_snapshot <> '[]'::jsonb THEN
    RAISE EXCEPTION 'operation append unexpectedly overwrote the legacy snapshot';
  END IF;
END $verify$;
DO $client_sequence_unique$
BEGIN
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.selected_session_id')::uuid,
      '30000000-0000-0000-0000-000000000098'::uuid,
      '40000000-0000-0000-0000-000000000001'::uuid,
      1, 1, 0, 'create', 'duplicate-client-sequence',
      '{"id":"duplicate-client-sequence","kind":"pin","x":0.2,"y":0.2,"label":"duplicate"}'::jsonb
    );
    RAISE EXCEPTION 'duplicate client sequence was unexpectedly accepted under a new operation ID';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $client_sequence_unique$;


-- Per-object optimistic revisions: create, update, and stale concurrent update conflict.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000010'::uuid,
  '40000000-0000-0000-0000-000000000010'::uuid,
  1, 1, 0, 'create', 'revision-pin',
  '{"id":"revision-pin","kind":"pin","x":0.1,"y":0.2,"label":"START","groupId":"group-1"}'::jsonb
);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000011'::uuid,
  '40000000-0000-0000-0000-000000000010'::uuid,
  2, 1, 1, 'update', 'revision-pin', '{"label":"UPDATED","__unset":["groupId"]}'::jsonb
);
DO $verify$
BEGIN
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000012'::uuid,
    '40000000-0000-0000-0000-000000000010'::uuid,
    3, 1, 1, 'update', 'revision-pin', '{"label":"STALE"}'::jsonb
  );
  RAISE EXCEPTION 'stale object revision was unexpectedly accepted';
EXCEPTION WHEN serialization_failure THEN NULL;
END $verify$;
DO $verify$
DECLARE v_revision bigint; v_base_revision bigint; v_label text;
BEGIN
  SELECT o.object_revision,o.base_revision,o.payload->>'label' INTO v_revision,v_base_revision,v_label
  FROM public.strat_meet_operations o
  WHERE o.session_id=current_setting('test.selected_session_id')::uuid
    AND o.object_id='revision-pin'
  ORDER BY o.operation_sequence DESC LIMIT 1;
  IF v_revision<>2 OR v_base_revision<>1 OR v_label<>'UPDATED' THEN
    RAISE EXCEPTION 'per-object revision did not advance deterministically';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.strat_meet_operations WHERE session_id=current_setting('test.selected_session_id')::uuid AND object_id='revision-pin' AND operation_type='update' AND payload->'__unset'='["groupId"]'::jsonb) THEN
    RAISE EXCEPTION 'server rejected or failed to journal a reversible property-unset patch';
  END IF;
END $verify$;
DO $invalid_geometry$
BEGIN
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.selected_session_id')::uuid,
      '30000000-0000-0000-0000-000000000099'::uuid,
      '40000000-0000-0000-0000-000000000010'::uuid,
      4, 1, 2, 'update', 'revision-pin', '{"points":[{"x":1.5,"y":0.5}]}'::jsonb
    );
    RAISE EXCEPTION 'out-of-bounds geometry was accepted into the operation journal';
  EXCEPTION WHEN invalid_parameter_value THEN
    IF SQLERRM NOT LIKE '%board_operation_patch_invalid%' THEN RAISE; END IF;
  END;
END $invalid_geometry$;


-- The server rejects operations that target objects outside the current projection.
DO $object_lifecycle$
BEGIN
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.selected_session_id')::uuid,
      '30000000-0000-0000-0000-000000000097'::uuid,
      '40000000-0000-0000-0000-000000000097'::uuid,
      1, 1, 0, 'update', 'never-created',
      '{"label":"must not exist"}'::jsonb
    );
    RAISE EXCEPTION 'update of a missing board object was unexpectedly accepted';
  EXCEPTION WHEN serialization_failure THEN
    IF SQLERRM NOT LIKE '%object_missing_conflict%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.strat_meet_append_operation_v2(
      current_setting('test.selected_session_id')::uuid,
      '30000000-0000-0000-0000-000000000096'::uuid,
      '40000000-0000-0000-0000-000000000096'::uuid,
      1, 1, 0, 'delete', 'never-created',
      '{}'::jsonb
    );
    RAISE EXCEPTION 'delete of a missing board object was unexpectedly accepted';
  EXCEPTION WHEN serialization_failure THEN
    IF SQLERRM NOT LIKE '%object_missing_conflict%' THEN RAISE; END IF;
  END;
END $object_lifecycle$;

-- Distinct users can append edits to different objects; same-object stale edits conflict.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000020'::uuid,
  '40000000-0000-0000-0000-000000000020'::uuid,
  1, 1, 2, 'update', 'revision-pin', '{"label":"OWNER EDIT"}'::jsonb
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $verify$
BEGIN
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000021'::uuid,
    '40000000-0000-0000-0000-000000000021'::uuid,
    1, 1, 2, 'update', 'revision-pin', '{"label":"STALE IGL EDIT"}'::jsonb
  );
  RAISE EXCEPTION 'same-object stale edit from second user was unexpectedly accepted';
EXCEPTION WHEN serialization_failure THEN NULL;
END $verify$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000022'::uuid,
  '40000000-0000-0000-0000-000000000022'::uuid,
  1, 1, 0, 'create', 'owner-object',
  '{"id":"owner-object","kind":"pin","label":"OWNER"}'::jsonb
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000023'::uuid,
  '40000000-0000-0000-0000-000000000023'::uuid,
  1, 1, 0, 'create', 'igl-object',
  '{"id":"igl-object","kind":"pin","label":"IGL"}'::jsonb
);
DO $verify$
BEGIN
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000024'::uuid,
    '40000000-0000-0000-0000-000000000024'::uuid,
    1, 2, 0, 'create', 'wrong-generation',
    '{"id":"wrong-generation","kind":"pin"}'::jsonb
  );
  RAISE EXCEPTION 'old-generation operation was unexpectedly accepted';
EXCEPTION WHEN serialization_failure THEN NULL;
END $verify$;

-- Owner retains permanent operation authority even while the assigned IGL is Presenter.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000003'::uuid,
  '40000000-0000-0000-0000-000000000002'::uuid,
  1, 1, 0, 'create', 'owner-pin',
  '{"id":"owner-pin","kind":"pin","x":0.2,"y":0.3,"label":"HOLD","pinType":"HOLD"}'::jsonb
);
DO $verify$
DECLARE v_count bigint; v_seq bigint;
BEGIN
  SELECT count(*),max(operation_sequence) INTO v_count,v_seq
    FROM public.strat_meet_operations
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF v_count <> 8 OR v_seq <> 8 THEN RAISE EXCEPTION 'Owner permanent edit permission failed'; END IF;
END $verify$;

-- A Tool Access editor cannot promote a forged client snapshot into a checkpoint.
DO $checkpoint_forgery$
BEGIN
  PERFORM public.strat_meet_checkpoint_board(
    current_setting('test.selected_session_id')::uuid,
    '[{"id":"forged-object","kind":"pin","x":0.9,"y":0.9,"label":"FORGED"}]'::jsonb,
    8, 1,
    '{"op-pin-1":2,"revision-pin":3,"owner-object":1,"igl-object":1,"owner-pin":1}'::jsonb
  );
  RAISE EXCEPTION 'arbitrary checkpoint snapshot unexpectedly accepted';
EXCEPTION WHEN serialization_failure THEN
  IF SQLERRM NOT LIKE '%checkpoint_snapshot_mismatch%' THEN RAISE; END IF;
END $checkpoint_forgery$;

-- Atomic checkpoint stores the snapshot and matching object revisions together.
SELECT public.strat_meet_checkpoint_board(
  current_setting('test.selected_session_id')::uuid,
  '[{"id":"op-pin-1","kind":"pin","x":0.45,"y":0.65,"label":"PLAN","pinType":"PLAN"},{"id":"revision-pin","kind":"pin","x":0.1,"y":0.2,"label":"OWNER EDIT"},{"id":"owner-object","kind":"pin","label":"OWNER"},{"id":"igl-object","kind":"pin","label":"IGL"},{"id":"owner-pin","kind":"pin","x":0.2,"y":0.3,"label":"HOLD","pinType":"HOLD"}]'::jsonb,
  8, 1,
  '{"op-pin-1":2,"revision-pin":3,"owner-object":1,"igl-object":1,"owner-pin":1}'::jsonb
);
DO $verify$
DECLARE v_checkpoint bigint; v_revisions jsonb; v_snapshot jsonb;
BEGIN
  SELECT checkpoint_operation_sequence,object_revisions,snapshot
    INTO v_checkpoint,v_revisions,v_snapshot
    FROM public.strat_meet_live_state
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF v_checkpoint<>8 OR v_revisions->>'revision-pin'<>'3' OR jsonb_array_length(v_snapshot)<>5 THEN
    RAISE EXCEPTION 'atomic operation checkpoint failed';
  END IF;
END $verify$;

-- Repeating the exact checkpoint is idempotent; stale and ahead sequences fail closed.
SELECT public.strat_meet_checkpoint_board(
  current_setting('test.selected_session_id')::uuid,
  '[{"id":"op-pin-1","kind":"pin","x":0.45,"y":0.65,"label":"PLAN","pinType":"PLAN"},{"id":"revision-pin","kind":"pin","x":0.1,"y":0.2,"label":"OWNER EDIT"},{"id":"owner-object","kind":"pin","label":"OWNER"},{"id":"igl-object","kind":"pin","label":"IGL"},{"id":"owner-pin","kind":"pin","x":0.2,"y":0.3,"label":"HOLD","pinType":"HOLD"}]'::jsonb,
  8, 1,
  '{"op-pin-1":2,"revision-pin":3,"owner-object":1,"igl-object":1,"owner-pin":1}'::jsonb
);
DO $checkpoint_bounds$
BEGIN
  BEGIN
    PERFORM public.strat_meet_checkpoint_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,7,1,'{}'::jsonb);
    RAISE EXCEPTION 'stale checkpoint unexpectedly accepted';
  EXCEPTION WHEN serialization_failure THEN
    IF SQLERRM NOT LIKE '%checkpoint_sequence_conflict%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.strat_meet_checkpoint_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,9,1,'{}'::jsonb);
    RAISE EXCEPTION 'checkpoint ahead of journal unexpectedly accepted';
  EXCEPTION WHEN serialization_failure THEN
    IF SQLERRM NOT LIKE '%checkpoint_sequence_conflict%' THEN RAISE; END IF;
  END;
END $checkpoint_bounds$;

-- Client-created and server-accepted timestamps remain distinct and retries retain
-- the original client timestamp rather than replacing it with retry metadata.
SELECT public.strat_meet_append_operations_batch(
  current_setting('test.selected_session_id')::uuid,
  jsonb_build_array(jsonb_build_object(
    'session_id',current_setting('test.selected_session_id'),
    'op_id','30000000-0000-0000-0000-000000000090'::uuid,
    'client_id','40000000-0000-0000-0000-000000000090'::uuid,
    'client_sequence',1,'board_generation',1,'base_revision',0,
    'operation_type','create','object_id','timestamp-pin',
    'payload',jsonb_build_object('id','timestamp-pin','kind','pin','x',0.2,'y',0.3,'label','Timestamp'),
    'created_at','2026-01-02T03:04:05Z'
  ))
);
SELECT public.strat_meet_append_operations_batch(
  current_setting('test.selected_session_id')::uuid,
  jsonb_build_array(jsonb_build_object(
    'session_id',current_setting('test.selected_session_id'),
    'op_id','30000000-0000-0000-0000-000000000090'::uuid,
    'client_id','40000000-0000-0000-0000-000000000090'::uuid,
    'client_sequence',1,'board_generation',1,'base_revision',0,
    'operation_type','create','object_id','timestamp-pin',
    'payload',jsonb_build_object('id','timestamp-pin','kind','pin','x',0.2,'y',0.3,'label','Timestamp'),
    'created_at','2026-01-03T03:04:05Z'
  ))
);
DO $operation_timestamps$
DECLARE v_created timestamptz; v_accepted timestamptz;
BEGIN
  SELECT client_created_at,accepted_at INTO v_created,v_accepted
  FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid
    AND op_id='30000000-0000-0000-0000-000000000090'::uuid;
  IF v_created<>'2026-01-02T03:04:05Z'::timestamptz OR v_accepted IS NULL OR v_created=v_accepted THEN
    RAISE EXCEPTION 'client-created timestamp was not preserved separately from server acceptance';
  END IF;
END $operation_timestamps$;


-- Presenter remains a controller, but a journal-backed board cannot accept
-- legacy full-snapshot replacement after operation mode has started.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_assign_presenter(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000002'::uuid);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_heartbeat(current_setting('test.selected_session_id')::uuid);
DO $legacy_writer_guard$
BEGIN
  BEGIN
    PERFORM public.strat_meet_commit_board(
      current_setting('test.selected_session_id')::uuid,
      '[{"id":"legacy-pin","kind":"pin","x":0.3,"y":0.4,"label":"LEGACY","pinType":"PLAN"}]'::jsonb,
      2
    );
    RAISE EXCEPTION 'legacy snapshot writer unexpectedly replaced journal-backed state';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM NOT LIKE '%legacy_snapshot_writer_disabled%' THEN RAISE; END IF;
  END;
END $legacy_writer_guard$;
DO $verify$
DECLARE v_checkpoint_snapshot jsonb; v_snapshot jsonb; v_checkpoint_version bigint; v_snapshot_version bigint;
BEGIN
  SELECT operation_checkpoint_snapshot,snapshot,checkpoint_snapshot_sequence_number,sequence_number
    INTO v_checkpoint_snapshot,v_snapshot,v_checkpoint_version,v_snapshot_version
    FROM public.strat_meet_live_state
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF jsonb_array_length(v_checkpoint_snapshot)<>5 OR jsonb_array_length(v_snapshot)<>5
     OR v_checkpoint_version<>1 OR v_snapshot_version<>1 THEN
    RAISE EXCEPTION 'legacy snapshot writer altered journal-backed checkpoint state';
  END IF;
END $verify$;

DO $verify$
DECLARE v_camera jsonb;
BEGIN
  SELECT camera INTO v_camera FROM public.strat_meet_live_state
  WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF v_camera <> '{"zoom":2.25,"x":-140,"y":90}'::jsonb THEN
    RAISE EXCEPTION 'shared camera state was not persisted';
  END IF;
END $verify$;


-- Compressed image payloads must fit the live operation transport budget.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000030'::uuid,
  '40000000-0000-0000-0000-000000000030'::uuid,
  1, 1, 0, 'create', 'image-object',
  jsonb_build_object('id','image-object','kind','image','x',0.5,'y',0.5,'label','Image','imageData','data:image/webp;base64,'||repeat('A',40000),'imageAlt','Test image')
);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000030'::uuid,
  '40000000-0000-0000-0000-000000000030'::uuid,
  1, 1, 0, 'create', 'image-object',
  jsonb_build_object('id','image-object','kind','image','x',0.5,'y',0.5,'label','Image','imageData','data:image/webp;base64,'||repeat('A',40000),'imageAlt','Test image')
);
DO $verify$
DECLARE v_sequence bigint; v_revision bigint;
BEGIN
  SELECT operation_sequence,object_revision INTO v_sequence,v_revision
  FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000030'::uuid;
  IF v_sequence<>10 OR v_revision<>1 THEN RAISE EXCEPTION 'image create acknowledgement metadata invalid'; END IF;
END $verify$;
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000030'::uuid,
  '40000000-0000-0000-0000-000000000030'::uuid,
  1, 1, 0, 'create', 'image-object',
  jsonb_build_object('id','image-object','kind','image','x',0.5,'y',0.5,'label','Image','imageData','data:image/webp;base64,'||repeat('A',40000),'imageAlt','Test image')
);
DO $verify$
DECLARE n bigint; image_length integer;
BEGIN
  SELECT pg_column_size(payload),length(payload->>'imageData') INTO n,image_length
  FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid AND object_id='image-object';
  IF image_length<=40000 OR image_length>480000 OR n>500000 THEN
    RAISE EXCEPTION 'compressed image operation payload was not persisted within limits';
  END IF;
END $verify$;
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000031'::uuid,
  '40000000-0000-0000-0000-000000000030'::uuid,
  2, 1, 1, 'reorder', 'image-object', '{"index":0}'::jsonb
);
DO $verify$
DECLARE v_revision bigint; v_index integer;
BEGIN
  SELECT object_revision INTO v_revision FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid AND object_id='image-object'
  ORDER BY operation_sequence DESC LIMIT 1;
  IF v_revision<>2 THEN RAISE EXCEPTION 'object reorder revision was not persisted'; END IF;
END $verify$;

-- Locked state is reconstructed from the immutable checkpoint plus post-checkpoint journal changes.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000050'::uuid,
  '40000000-0000-0000-0000-000000000050'::uuid,
  1,1,0,'create','lock-object',
  '{"id":"lock-object","kind":"pin","x":0.3,"y":0.4,"label":"LOCK TEST"}'::jsonb
);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000051'::uuid,
  '40000000-0000-0000-0000-000000000050'::uuid,
  2,1,1,'update','lock-object','{"locked":true}'::jsonb
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $queued_lock_edit$
BEGIN
  -- This represents Editor B's operation queued before the lock and replayed after it.
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000057'::uuid,
    '40000000-0000-0000-0000-000000000057'::uuid,
    1,1,2,'update','lock-object','{"label":"STALE OFFLINE EDIT"}'::jsonb
  );
  RAISE EXCEPTION 'stale queued editor update was accepted after object lock';
EXCEPTION WHEN insufficient_privilege THEN
  IF SQLERRM NOT LIKE '%board_object_locked%' THEN RAISE; END IF;
END $queued_lock_edit$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $verify$
BEGIN
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000052'::uuid,
    '40000000-0000-0000-0000-000000000052'::uuid,
    1,1,2,'update','lock-object','{"label":"OWNER MUST NOT BYPASS LOCK"}'::jsonb
  );
  RAISE EXCEPTION 'locked object update was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000053'::uuid,
  '40000000-0000-0000-0000-000000000053'::uuid,
  1,1,2,'update','lock-object','{"locked":false}'::jsonb
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000054'::uuid,
  '40000000-0000-0000-0000-000000000054'::uuid,
  1,1,3,'update','lock-object','{"label":"UNLOCKED EDIT ACCEPTED"}'::jsonb
);
DO $verify$
DECLARE v_revision bigint; v_label text; v_locked boolean;
BEGIN
  SELECT object_revision INTO v_revision FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid AND object_id='lock-object'
  ORDER BY operation_sequence DESC LIMIT 1;
  SELECT coalesce((o.payload->>'locked')::boolean,false) INTO v_locked
  FROM public.strat_meet_operations o
  WHERE o.session_id=current_setting('test.selected_session_id')::uuid
    AND o.object_id='lock-object' AND o.payload ? 'locked'
  ORDER BY o.operation_sequence DESC LIMIT 1;
  SELECT payload->>'label' INTO v_label FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid AND object_id='lock-object'
  ORDER BY operation_sequence DESC LIMIT 1;
  IF v_revision<>4 OR v_locked OR v_label<>'UNLOCKED EDIT ACCEPTED' THEN
    RAISE EXCEPTION 'locked-object state did not persist or unlock did not restore editing';
  END IF;
END $verify$;

-- Anonymous callers cannot invoke the board authorization RPC or gain editor access.
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claim.sub','',false);
DO $unauthenticated_editor$
BEGIN
 PERFORM public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid);
 RAISE EXCEPTION 'Unauthenticated caller unexpectedly executed board authorization';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $unauthenticated_editor$;
RESET ROLE;
SET ROLE authenticated;

-- Authenticated sessions without a user identity must not enumerate Tool Access.
SELECT set_config('request.jwt.claim.sub','',false);
DO $missing_identity_tool_access_list$
BEGIN
 PERFORM public.strat_meet_list_tool_access(current_setting('test.selected_session_id')::uuid);
 RAISE EXCEPTION 'Authenticated caller without auth.uid unexpectedly listed Tool Access';
EXCEPTION WHEN SQLSTATE '28000' THEN NULL;
END $missing_identity_tool_access_list$;

-- A normal active member cannot grant or revoke another member's Tool Access.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
DO $unauthorized_tool_access_grant$
BEGIN
 PERFORM public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,true);
 RAISE EXCEPTION 'Non-controller unexpectedly granted Tool Access';
EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
END $unauthorized_tool_access_grant$;
DO $unauthorized_tool_access_revoke$
BEGIN
 PERFORM public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,false);
 RAISE EXCEPTION 'Non-controller unexpectedly revoked Tool Access';
EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
END $unauthorized_tool_access_revoke$;

-- Permanent Owner/IGL identities cannot be duplicated as grant-only player rows.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $owner_not_grant_target$
BEGIN
 PERFORM public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000001'::uuid,true);
 RAISE EXCEPTION 'Owner identity was incorrectly duplicated as a player grant';
EXCEPTION WHEN invalid_parameter_value THEN
 IF SQLERRM NOT LIKE '%controller_already_has_tool_access%' THEN RAISE; END IF;
END $owner_not_grant_target$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $igl_not_grant_target$
BEGIN
 PERFORM public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000002'::uuid,true);
 RAISE EXCEPTION 'Assigned IGL identity was incorrectly duplicated as a player grant';
EXCEPTION WHEN invalid_parameter_value THEN
 IF SQLERRM NOT LIKE '%controller_already_has_tool_access%' THEN RAISE; END IF;
END $igl_not_grant_target$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);

-- Tool Access is independent of the single Presenter lease and supports multiple editors.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,true);
-- Repeated grants do not create duplicate permission rows.
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,true);
-- A second active player is granted independently; both grants coexist.
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000004'::uuid,true);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',false);
SELECT public.strat_meet_append_operation_v2(
 current_setting('test.selected_session_id')::uuid,
 '30000000-0000-0000-0000-000000000065'::uuid,
 '40000000-0000-0000-0000-000000000065'::uuid,
 1,1,0,'create','tool-access-pin-b',
 '{"id":"tool-access-pin-b","kind":"pin","x":0.6,"y":0.6,"label":"SECOND GRANTED EDITOR"}'::jsonb
);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_assign_presenter(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid);
-- Snapshot writes are board edits, not Presenter-only meeting controls; journal-backed boards use durable operations only.
-- Owner, assigned IGL and granted editors retain durable edit authority.
-- Once a board has entered journal mode, none may bypass its accepted journal
-- with a full-snapshot replacement.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $owner_legacy_guard$
BEGIN
  BEGIN
    PERFORM public.strat_meet_commit_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,99);
    RAISE EXCEPTION 'Owner unexpectedly bypassed the operation journal with a snapshot';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM NOT LIKE '%legacy_snapshot_writer_disabled%' THEN RAISE; END IF;
  END;
END $owner_legacy_guard$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $igl_legacy_guard$
BEGIN
  BEGIN
    PERFORM public.strat_meet_commit_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,99);
    RAISE EXCEPTION 'assigned IGL unexpectedly bypassed the operation journal with a snapshot';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM NOT LIKE '%legacy_snapshot_writer_disabled%' THEN RAISE; END IF;
  END;
END $igl_legacy_guard$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,true);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $editor_legacy_guard$
BEGIN
  BEGIN
    PERFORM public.strat_meet_commit_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,99);
    RAISE EXCEPTION 'granted editor unexpectedly bypassed the operation journal with a snapshot';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    IF SQLERRM NOT LIKE '%legacy_snapshot_writer_disabled%' THEN RAISE; END IF;
  END;
END $editor_legacy_guard$;
SELECT public.strat_meet_append_operation_v2(
 current_setting('test.selected_session_id')::uuid,
 '30000000-0000-0000-0000-000000000060'::uuid,
 '40000000-0000-0000-0000-000000000060'::uuid,
 1,1,0,'create','tool-access-pin',
 '{"id":"tool-access-pin","kind":"pin","x":0.4,"y":0.4,"label":"GRANTED EDITOR"}'::jsonb
);
SELECT set_config('realtime.topic','strat-meet:' || current_setting('test.selected_session_id')::uuid,false);
INSERT INTO realtime.messages(extension,topic,payload)
VALUES('broadcast',current_setting('realtime.topic'),'{"event":"board_cursor"}'::jsonb);
INSERT INTO realtime.messages(extension,topic,payload)
VALUES('broadcast',current_setting('realtime.topic'),'{"event":"board_object_preview"}'::jsonb);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $owner_and_roster$
DECLARE v_count integer;
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Owner lost permanent board edit access after granting a player';
 END IF;
 SELECT count(*) INTO v_count FROM public.strat_meet_list_tool_access(current_setting('test.selected_session_id')::uuid);
 IF v_count<>2 THEN RAISE EXCEPTION 'multiple independent grants or idempotent duplicate grant handling failed'; END IF;
END $owner_and_roster$;

-- Owner revocation blocks future operations, realtime edits and stale snapshot commits.
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,false);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $revoked_snapshot$
DECLARE v_next_sequence bigint;
BEGIN
 SELECT sequence_number+1 INTO v_next_sequence
 FROM public.strat_meet_live_state
 WHERE session_id=current_setting('test.selected_session_id')::uuid;
 PERFORM public.strat_meet_commit_board(current_setting('test.selected_session_id')::uuid,'[]'::jsonb,v_next_sequence);
 RAISE EXCEPTION 'revoked Presenter unexpectedly committed a stale legacy snapshot';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_snapshot$;
DO $revoked_realtime$
BEGIN
 INSERT INTO realtime.messages(extension,topic,payload)
 VALUES('broadcast','strat-meet:' || current_setting('test.selected_session_id')::uuid,'{"event":"board_focus"}'::jsonb);
 RAISE EXCEPTION 'revoked editor focus broadcast was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_realtime$;
DO $revoked_preview$
BEGIN
 INSERT INTO realtime.messages(extension,topic,payload)
 VALUES('broadcast','strat-meet:' || current_setting('test.selected_session_id')::uuid,'{"event":"board_object_preview"}'::jsonb);
 RAISE EXCEPTION 'revoked editor object preview broadcast was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_preview$;
DO $revoked_operation$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Revoked member retained board edit access';
 END IF;
 PERFORM public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000061'::uuid,
  '40000000-0000-0000-0000-000000000061'::uuid,
  2,1,1,'update','tool-access-pin','{"label":"REVOKED WRITE"}'::jsonb
 );
 RAISE EXCEPTION 'Revoked member operation replay was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_operation$;
DO $revoked_checkpoint$
BEGIN
 PERFORM public.strat_meet_checkpoint_board(
  current_setting('test.selected_session_id')::uuid,'[]'::jsonb,1,1,'{}'::jsonb
 );
 RAISE EXCEPTION 'revoked editor unexpectedly committed an operation checkpoint';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_checkpoint$;
DO $revoked_history$
BEGIN
 PERFORM public.strat_meet_history_action(
  current_setting('test.selected_session_id')::uuid,'undo',
  '30000000-0000-0000-0000-000000000063'::uuid,
  '30000000-0000-0000-0000-000000000064'::uuid,
  '40000000-0000-0000-0000-000000000063'::uuid,1,1
 );
 RAISE EXCEPTION 'revoked editor unexpectedly invoked collaborative undo';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_history$;
DO $revoked_focus_commit$
BEGIN
 PERFORM public.strat_meet_commit_focus(
  current_setting('test.selected_session_id')::uuid,
  jsonb_build_object('actor_id',auth.uid()::text,'intent','settled-camera',
   'region',jsonb_build_object('x',0.2,'y',0.2,'width',0.3,'height',0.3),'sent_at',now()),99
 );
 RAISE EXCEPTION 'revoked editor unexpectedly committed shared focus';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $revoked_focus_commit$;

-- Return Presenter to the IGL; Presenter status does not replace the editor grant.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_assign_presenter(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000002'::uuid);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $igl_permanent$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Assigned IGL lost permanent board edit access after Owner revocation';
 END IF;
END $igl_permanent$;

-- Assigned IGL can independently grant and revoke an active player's Tool Access.
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,true);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $igl_grant$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Assigned IGL grant did not authorize the player';
 END IF;
END $igl_grant$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000003'::uuid,false);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $igl_revoke$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Assigned IGL revocation did not remove player edit access';
 END IF;
END $igl_revoke$;

-- No Access removes all extra editor grants while preserving permanent Owner/IGL edit rights.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000004'::uuid,false);
DO $no_access$
DECLARE v_count integer;
BEGIN
 SELECT count(*) INTO v_count FROM public.strat_meet_list_tool_access(current_setting('test.selected_session_id')::uuid);
 IF v_count<>0 THEN RAISE EXCEPTION 'No Access did not remove all additional editor grants'; END IF;
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Owner lost permanent edit access after No Access';
 END IF;
END $no_access$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $igl_after_no_access$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Assigned IGL lost permanent edit access after No Access';
 END IF;
END $igl_after_no_access$;

-- Team IGL reassignment changes the active meeting authority without removing Owner access.
RESET ROLE;
UPDATE public.team_settings
SET setting_value=to_jsonb('10000000-0000-0000-0000-000000000005'::text)
WHERE team_id='20000000-0000-0000-0000-000000000001' AND setting_key='igl_user_id';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $previous_igl$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Previous IGL retained authority after reassignment without a player grant';
 END IF;
END $previous_igl$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000002'::uuid,true);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $previous_igl_independent_grant$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Previous IGL lost an independent valid Tool Access grant after reassignment';
 END IF;
END $previous_igl_independent_grant$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000002'::uuid,false);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
DO $new_igl$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'New active IGL did not receive permanent board edit authority';
 END IF;
END $new_igl$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $owner_after_igl_change$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Owner lost board edit authority after IGL reassignment';
 END IF;
END $owner_after_igl_change$;
RESET ROLE;
UPDATE public.team_settings
SET setting_value=to_jsonb('10000000-0000-0000-0000-000000000002'::text)
WHERE team_id='20000000-0000-0000-0000-000000000001' AND setting_key='igl_user_id';
SET ROLE authenticated;
-- The assigned IGL loses authority while inactive and regains it only after active membership returns.
RESET ROLE;
UPDATE public.team_members SET status='inactive'
WHERE team_id='20000000-0000-0000-0000-000000000001' AND user_id='10000000-0000-0000-0000-000000000002';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $inactive_igl$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Inactive assigned IGL retained permanent edit authority';
 END IF;
END $inactive_igl$;
RESET ROLE;
UPDATE public.team_members SET status='active'
WHERE team_id='20000000-0000-0000-0000-000000000001' AND user_id='10000000-0000-0000-0000-000000000002';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $reactivated_igl$
BEGIN
 IF NOT public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Reactivated configured IGL did not regain assigned IGL authority';
 END IF;
END $reactivated_igl$;

-- An explicit grant cannot outlive active membership, even if its row still exists.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000005'::uuid,true);
RESET ROLE;
UPDATE public.team_members SET status='inactive'
WHERE team_id='20000000-0000-0000-0000-000000000001' AND user_id='10000000-0000-0000-0000-000000000005';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
DO $inactive_member$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Inactive team member retained Tool Access';
 END IF;
 PERFORM public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000062'::uuid,
  '40000000-0000-0000-0000-000000000062'::uuid,
  1,1,0,'create','inactive-member-object','{"id":"inactive-member-object","kind":"pin"}'::jsonb
 );
 RAISE EXCEPTION 'Inactive member operation replay was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $inactive_member$;
RESET ROLE;
UPDATE public.team_members SET status='active'
WHERE team_id='20000000-0000-0000-0000-000000000001' AND user_id='10000000-0000-0000-0000-000000000005';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
DO $reactivated_member$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Reactivated member silently regained a revoked Tool Access grant';
 END IF;
END $reactivated_member$;

-- A departed member loses both effective authority and the durable explicit grant row.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_set_tool_access(current_setting('test.selected_session_id')::uuid,'10000000-0000-0000-0000-000000000005'::uuid,true);
RESET ROLE;
DELETE FROM public.team_members
WHERE team_id='20000000-0000-0000-0000-000000000001' AND user_id='10000000-0000-0000-0000-000000000005';
DO $departed_grant_removed$
BEGIN
 IF EXISTS(SELECT 1 FROM public.strat_meet_tool_access
   WHERE session_id=current_setting('test.selected_session_id')::uuid
     AND user_id='10000000-0000-0000-0000-000000000005') THEN
  RAISE EXCEPTION 'Departed member retained a Tool Access grant row';
 END IF;
END $departed_grant_removed$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',false);
DO $departed_member$
BEGIN
 IF public.strat_meet_can_edit_board(current_setting('test.selected_session_id')::uuid) THEN
  RAISE EXCEPTION 'Departed member retained board edit authority';
 END IF;
 PERFORM public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000063'::uuid,
  '40000000-0000-0000-0000-000000000063'::uuid,
  1,1,0,'create','departed-member-object','{"id":"departed-member-object","kind":"pin"}'::jsonb
 );
 RAISE EXCEPTION 'Departed member operation replay was unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $departed_member$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);

-- Shared focus stores normalized map-space regions with its own sequence, separate from camera and operations.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT public.strat_meet_commit_focus(
  current_setting('test.selected_session_id')::uuid,
  '{"actor_id":"10000000-0000-0000-0000-000000000002","intent":"settled-camera","region":{"x":0.2,"y":0.25,"width":0.3,"height":0.35},"sent_at":"2026-12-11T00:00:00Z"}'::jsonb,
  1
);
DO $verify$
DECLARE v_focus_seq bigint;v_camera_seq bigint;v_focus jsonb;
BEGIN
  SELECT focus_sequence_number,camera_sequence_number,focus_state
    INTO v_focus_seq,v_camera_seq,v_focus
    FROM public.strat_meet_live_state
    WHERE session_id=current_setting('test.selected_session_id')::uuid;
  IF v_focus_seq<>1 OR v_focus->'region'->>'x'<>'0.2' THEN
    RAISE EXCEPTION 'normalized shared focus did not persist';
  END IF;
  IF v_camera_seq<>1 THEN RAISE EXCEPTION 'focus write changed the independent camera sequence'; END IF;
END $verify$;
DO $verify$
DECLARE v_state public.strat_meet_live_state;
BEGIN
  v_state:=public.strat_meet_commit_focus(
    current_setting('test.selected_session_id')::uuid,
    '{"actor_id":"10000000-0000-0000-0000-000000000002","intent":"settled-camera","region":{"x":0.3,"y":0.25,"width":0.3,"height":0.35},"sent_at":"2026-12-11T00:00:01Z"}'::jsonb,
    3
  );
  IF v_state.focus_sequence_number<>2 OR v_state.focus_state->'region'->>'x'<>'0.3' THEN
    RAISE EXCEPTION 'stale focus cursor did not receive the next server sequence';
  END IF;
END $verify$;

-- Simulate the trusted server-side Clear/generation transition as the database owner.
-- Direct client writes remain denied; all following journal operations run again as authenticated.
RESET ROLE;
UPDATE public.strat_meet_live_state
  SET board_generation=2,checkpoint_operation_sequence=operation_sequence_number,snapshot='[]'::jsonb,operation_checkpoint_snapshot='[]'::jsonb,checkpoint_snapshot_sequence_number=sequence_number,object_revisions='{}'::jsonb
  WHERE session_id=current_setting('test.selected_session_id')::uuid;
SET ROLE authenticated;
-- A new board generation starts a fresh object-revision namespace.
SELECT public.strat_meet_append_operation_v2(
  current_setting('test.selected_session_id')::uuid,
  '30000000-0000-0000-0000-000000000040'::uuid,
  '40000000-0000-0000-0000-000000000040'::uuid,
  1, 2, 0, 'create', 'revision-pin',
  '{"id":"revision-pin","kind":"pin","x":0.2,"y":0.2,"label":"NEW GENERATION"}'::jsonb
);
DO $verify$
DECLARE v_revision bigint;
BEGIN
  SELECT object_revision INTO v_revision FROM public.strat_meet_operations
  WHERE session_id=current_setting('test.selected_session_id')::uuid
    AND board_generation=2 AND object_id='revision-pin';
  IF v_revision<>1 THEN RAISE EXCEPTION 'new generation did not reset object revision'; END IF;
END $verify$;

-- Viewer cannot commit shared camera state.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
DO $verify$
BEGIN
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000004'::uuid,
    '40000000-0000-0000-0000-000000000003'::uuid,
    1, 1, 0, 'create', 'viewer-pin',
    '{"id":"viewer-pin","kind":"pin","x":0.3,"y":0.3,"label":"PLAN","pinType":"PLAN"}'::jsonb
  );
  RAISE EXCEPTION 'Viewer operation append unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;
DO $verify$
BEGIN
  PERFORM public.strat_meet_commit_camera(
    current_setting('test.selected_session_id')::uuid,
    '{"zoom":3,"x":0,"y":0}'::jsonb,2
  );
  RAISE EXCEPTION 'viewer camera write unexpectedly accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;

-- Simulate an expired presenter lease, then verify the eligible Owner can fail over to self.
RESET ROLE;
UPDATE public.strat_meet_sessions
SET presenter_lease_expires_at=now()-interval '5 seconds'
WHERE id=current_setting('test.selected_session_id')::uuid;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_failover_to_self(current_setting('test.selected_session_id')::uuid);
DO $verify$
DECLARE v_presenter uuid;
BEGIN
  SELECT current_presenter_id INTO v_presenter FROM public.strat_meet_sessions
  WHERE id=current_setting('test.selected_session_id')::uuid;
  IF v_presenter <> '10000000-0000-0000-0000-000000000001'::uuid THEN
    RAISE EXCEPTION 'presenter failover did not transfer control to the eligible Owner';
  END IF;
END $verify$;
-- Atomic Owner-only shared Clear: generation, snapshot, journal and history transition together.
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $verify$
BEGIN
  PERFORM public.strat_meet_clear_board(current_setting('test.selected_session_id')::uuid,'bermuda',2);
  RAISE EXCEPTION 'assigned IGL unexpectedly cleared the shared board';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
RESET ROLE;
UPDATE public.strat_meet_live_state
SET operation_checkpoint_snapshot=jsonb_build_array(
 jsonb_build_object('id','asset-ref','kind','image','asset_path','strat-meet/'||current_setting('test.selected_session_id')||'/images/a.webp'),
 jsonb_build_object('id','outside-ref','kind','image','asset_path','other-session/images/b.webp')
)
WHERE session_id=current_setting('test.selected_session_id')::uuid;
SET ROLE authenticated;
SELECT public.strat_meet_clear_board(current_setting('test.selected_session_id')::uuid,'bermuda',2);
RESET ROLE;
DO $verify$
DECLARE v_generation bigint;v_sequence bigint;v_snapshot jsonb;v_ops integer;v_history integer;v_outbox integer;v_path text;
BEGIN
 SELECT board_generation,sequence_number,snapshot INTO v_generation,v_sequence,v_snapshot
 FROM public.strat_meet_live_state WHERE session_id=current_setting('test.selected_session_id')::uuid;
 SELECT count(*) INTO v_ops FROM public.strat_meet_operations WHERE session_id=current_setting('test.selected_session_id')::uuid;
 SELECT count(*) INTO v_history FROM public.strat_meet_operation_history WHERE session_id=current_setting('test.selected_session_id')::uuid;
 SELECT count(*),min(object_path) INTO v_outbox,v_path FROM public.strat_meet_storage_cleanup_outbox WHERE session_id=current_setting('test.selected_session_id')::uuid;
 IF v_generation<>3 OR v_snapshot<>'[]'::jsonb OR v_ops<>0 OR v_history<>0 OR v_outbox<>1 OR v_path<>'strat-meet/'||current_setting('test.selected_session_id')||'/images/a.webp' THEN
  RAISE EXCEPTION 'Atomic Clear did not advance generation and remove shared state';
 END IF;
 IF v_sequence<1 THEN RAISE EXCEPTION 'Atomic Clear did not return a server sequence checkpoint'; END IF;
END $verify$;
DO $offline_clear_replay$
BEGIN
  -- A previously queued generation-2 operation must fail after Owner Clear advanced to generation 3.
  PERFORM public.strat_meet_append_operation_v2(
    current_setting('test.selected_session_id')::uuid,
    '30000000-0000-0000-0000-000000000058'::uuid,
    '40000000-0000-0000-0000-000000000058'::uuid,
    1,2,0,'create','stale-offline-plan',
    '{"id":"stale-offline-plan","kind":"pin","label":"MUST NOT RESURRECT"}'::jsonb
  );
  RAISE EXCEPTION 'old-generation offline operation resurrected the cleared board';
EXCEPTION WHEN serialization_failure THEN
  IF SQLERRM NOT LIKE '%board_generation_conflict%' THEN RAISE; END IF;
END $offline_clear_replay$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $verify$
BEGIN
 -- Generation 2 is the immediately preceding clear and must remain idempotent.
 -- Generation 1 is genuinely stale here and must be rejected.
 PERFORM public.strat_meet_clear_board(current_setting('test.selected_session_id')::uuid,'bermuda',1);
 RAISE EXCEPTION 'stale-generation Clear unexpectedly succeeded';
EXCEPTION WHEN serialization_failure THEN NULL;
END $verify$;
SELECT public.strat_meet_end_session(current_setting('test.selected_session_id')::uuid);


-- Player Presenter requests must be visible to, and approvable by, both Owner and assigned IGL.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session_selected(
  '20000000-0000-0000-0000-000000000001','bermuda','10000000-0000-0000-0000-000000000002'
)).id AS request_session_id \gset
SELECT set_config('test.request_session_id', :'request_session_id', false);
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT (public.strat_meet_request_presenter_access(current_setting('test.request_session_id')::uuid)).id AS presenter_request_id \gset
SELECT set_config('test.presenter_request_id', :'presenter_request_id', false);

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $verify$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.strat_meet_handover_requests
  WHERE id=current_setting('test.presenter_request_id')::uuid AND status='pending';
  IF n<>1 THEN RAISE EXCEPTION 'Owner cannot see pending player Presenter request'; END IF;
END $verify$;

SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $verify$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM public.strat_meet_handover_requests
  WHERE id=current_setting('test.presenter_request_id')::uuid AND status='pending';
  IF n<>1 THEN RAISE EXCEPTION 'Assigned IGL cannot see pending player Presenter request'; END IF;
END $verify$;
SELECT public.strat_meet_resolve_presenter_request(current_setting('test.presenter_request_id')::uuid,true);
DO $verify$
DECLARE v_presenter uuid;
BEGIN
  SELECT current_presenter_id INTO v_presenter FROM public.strat_meet_sessions
  WHERE id=current_setting('test.request_session_id')::uuid;
  IF v_presenter<>'10000000-0000-0000-0000-000000000003'::uuid THEN
    RAISE EXCEPTION 'Assigned IGL could not approve the player Presenter request';
  END IF;
END $verify$;
SELECT public.strat_meet_end_session(current_setting('test.request_session_id')::uuid);
RESET ROLE;

-- Durable collaborative history: accepted operation, compensation, redo and actor isolation.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session_selected('20000000-0000-0000-0000-000000000001','bermuda','10000000-0000-0000-0000-000000000002')).id AS history_session_id \gset
SELECT set_config('test.history_session_id', :'history_session_id', false);
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000051'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,1,1,0,'create','history-pin','{"id":"history-pin","kind":"pin","x":0.2,"y":0.2,"label":"History"}'::jsonb,null,null);
DO $verify$
DECLARE v_status jsonb;
BEGIN
 v_status:=public.strat_meet_history_status(current_setting('test.history_session_id')::uuid);
 IF v_status->>'can_undo'<>'true' OR v_status->>'undo_op_id'<>'30000000-0000-0000-0000-000000000051' THEN RAISE EXCEPTION 'accepted operation was not available in actor undo history'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000052'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,2,1);
-- Retry the identical undo request: it must return the same journal row, not append twice.
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000052'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,2,1);
DO $verify$
DECLARE v_status jsonb;v_count integer;v_revision bigint;
BEGIN
 v_status:=public.strat_meet_history_status(current_setting('test.history_session_id')::uuid);
 SELECT count(*),max(object_revision) INTO v_count,v_revision FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND object_id='history-pin';
 IF v_status->>'can_redo'<>'true' OR v_count<>2 OR v_revision<>2 THEN RAISE EXCEPTION 'successful undo did not persist compensation and enable redo'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000053'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,3,1);
-- Retry the identical redo request: return the same accepted compensation.
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000053'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,3,1);
-- A stale client inverse patch must not abort a valid operation. The server stores
-- the authoritative before-state reconstructed from checkpoint + accepted journal.
SELECT public.strat_meet_append_operation_with_history(
 current_setting('test.history_session_id')::uuid,
 '30000000-0000-0000-0000-000000000058'::uuid,
 '40000000-0000-0000-0000-000000000058'::uuid,
 1,1,3,'update','history-pin','{"label":"Server Derived"}'::jsonb,'{"label":"NOT THE SERVER STATE"}'::jsonb,null
);
-- History rows are intentionally not directly readable by authenticated clients.
-- Inspect this internal test fixture with the database owner, then restore the client role.
RESET ROLE;
DO $verify$
DECLARE v_before jsonb;v_after jsonb;
BEGIN
 SELECT before_payload,after_payload INTO v_before,v_after
 FROM public.strat_meet_operation_history
 WHERE session_id=current_setting('test.history_session_id')::uuid
   AND op_id='30000000-0000-0000-0000-000000000058'::uuid;
 IF v_before->>'label'<>'History' OR v_after->>'label'<>'Server Derived' THEN
  RAISE EXCEPTION 'server did not derive authoritative inverse history for a stale client patch';
 END IF;
END $verify$;
SET ROLE authenticated;
-- Update: verify exact before/after patch compensation.
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000060'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,4,1,0,'create','history-update-pin','{"id":"history-update-pin","kind":"pin","label":"Before","groupId":"squad"}'::jsonb,null,null);
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000061'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,5,1,1,'update','history-update-pin','{"label":"After"}'::jsonb,'{"label":"Before"}'::jsonb,null);
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000061'::uuid,'30000000-0000-0000-0000-000000000062'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,6,1);
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid ORDER BY operation_sequence DESC LIMIT 1;
 IF v_payload->>'label'<>'Before' THEN RAISE EXCEPTION 'undo update did not restore prior patch'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000061'::uuid,'30000000-0000-0000-0000-000000000063'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,7,1);
-- Optional-field removal is a real unset operation; Undo restores presence and Redo removes it again.
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000074'::uuid,'40000000-0000-0000-0000-000000000074'::uuid,1,1,4,'update','history-update-pin','{"__unset":["groupId"]}'::jsonb,'{"groupId":"squad"}'::jsonb,null);
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000074'::uuid,'30000000-0000-0000-0000-000000000075'::uuid,'40000000-0000-0000-0000-000000000074'::uuid,2,1);
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000075'::uuid;
 IF v_payload->>'groupId'<>'squad' THEN RAISE EXCEPTION 'Undo did not restore removed optional field'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000074'::uuid,'30000000-0000-0000-0000-000000000076'::uuid,'40000000-0000-0000-0000-000000000074'::uuid,3,1);
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000076'::uuid;
 IF v_payload->'__unset' <> '["groupId"]'::jsonb THEN RAISE EXCEPTION 'Redo did not preserve explicit unset semantics'; END IF;
END $verify$;
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid ORDER BY operation_sequence DESC LIMIT 1;
 IF v_payload->>'label'<>'After' THEN RAISE EXCEPTION 'redo update did not restore accepted patch'; END IF;
END $verify$;
-- Delete/restore: deleted object data must be stored as the before payload.
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000064'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,8,1,7,'delete','history-update-pin','{}'::jsonb,'{"id":"history-update-pin","kind":"pin","label":"After"}'::jsonb,null);
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000064'::uuid,'30000000-0000-0000-0000-000000000065'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,9,1);
DO $verify$
DECLARE v_payload jsonb;v_type text;
BEGIN
 SELECT operation_type,payload INTO v_type,v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid ORDER BY operation_sequence DESC LIMIT 1;
 IF v_type<>'restore' OR v_payload->>'id'<>'history-update-pin' OR v_payload->>'label'<>'After' THEN RAISE EXCEPTION 'undo delete did not restore deleted object'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000064'::uuid,'30000000-0000-0000-0000-000000000066'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,10,1);
DO $verify$
DECLARE v_type text;
BEGIN
 SELECT operation_type INTO v_type FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000066'::uuid;
 IF v_type<>'delete' THEN RAISE EXCEPTION 'redo delete did not delete object again'; END IF;
END $verify$;
-- Reorder: restore and reapply the previous/current index through durable operations.
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000067'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,11,1,0,'create','history-order-a','{"id":"history-order-a","kind":"pin"}'::jsonb,null,null);
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000068'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,12,1,0,'create','history-order-b','{"id":"history-order-b","kind":"pin"}'::jsonb,null,null);
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000069'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,13,1,1,'reorder','history-order-b','{"index":0}'::jsonb,null,2);
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000069'::uuid,'30000000-0000-0000-0000-000000000070'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,14,1);
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid ORDER BY operation_sequence DESC LIMIT 1;
 IF (v_payload->>'index')::integer<>2 THEN RAISE EXCEPTION 'undo reorder did not restore authoritative previous index'; END IF;
END $verify$;
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'redo','30000000-0000-0000-0000-000000000069'::uuid,'30000000-0000-0000-0000-000000000071'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,15,1);
DO $verify$
DECLARE v_payload jsonb;
BEGIN
 SELECT payload INTO v_payload FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid ORDER BY operation_sequence DESC LIMIT 1;
 IF (v_payload->>'index')::integer<>0 THEN RAISE EXCEPTION 'redo reorder did not restore new index'; END IF;
END $verify$;
-- A fresh ordinary edit invalidates the actor's old redo stack.
SELECT public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000069'::uuid,'30000000-0000-0000-0000-000000000072'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,16,1);
SELECT public.strat_meet_append_operation_with_history(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000073'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,17,1,0,'create','history-new-edit','{"id":"history-new-edit","kind":"pin"}'::jsonb,null,null);
DO $verify$
DECLARE v_status jsonb;
BEGIN
 v_status:=public.strat_meet_history_status(current_setting('test.history_session_id')::uuid);
 IF v_status->>'can_redo'<>'false' THEN RAISE EXCEPTION 'new accepted edit did not invalidate redo stack'; END IF;
END $verify$;
RESET ROLE;
DO $verify$
DECLARE v_status jsonb;v_type text;v_state text;
BEGIN
 v_status:=public.strat_meet_history_status(current_setting('test.history_session_id')::uuid);
 SELECT operation_type INTO v_type FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000053'::uuid;
 SELECT history_state INTO v_state FROM public.strat_meet_operation_history WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000051'::uuid;
 IF v_status->>'can_undo'<>'true' OR v_type<>'restore' OR v_state<>'applied' THEN RAISE EXCEPTION 'redo did not restore the accepted create operation'; END IF;
END $verify$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $verify$
BEGIN
 PERFORM public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000054'::uuid,'40000000-0000-0000-0000-000000000002'::uuid,1,1);
 RAISE EXCEPTION 'another editor was allowed to undo the original actor operation';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $verify$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
-- A later authorized IGL edit must invalidate the Owner's stale undo for that object.
SELECT public.strat_meet_append_operation_v2(current_setting('test.history_session_id')::uuid,'30000000-0000-0000-0000-000000000055'::uuid,'40000000-0000-0000-0000-000000000002'::uuid,1,1,4,'update','history-pin','{"label":"IGL later edit"}'::jsonb);
DO $verify$
DECLARE v_status jsonb;v_label text;
BEGIN
 v_status:=public.strat_meet_history_status(current_setting('test.history_session_id')::uuid);
 SELECT payload->>'label' INTO v_label FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid AND op_id='30000000-0000-0000-0000-000000000055'::uuid;
 IF v_status->>'undo_op_id'='30000000-0000-0000-0000-000000000051' OR v_label<>'IGL later edit' THEN RAISE EXCEPTION 'stale undo remained current or overwrote another editor later edit'; END IF;
 BEGIN
  PERFORM public.strat_meet_history_action(current_setting('test.history_session_id')::uuid,'undo','30000000-0000-0000-0000-000000000051'::uuid,'30000000-0000-0000-0000-000000000056'::uuid,'40000000-0000-0000-0000-000000000051'::uuid,4,1);
  RAISE EXCEPTION 'stale collaborative undo was unexpectedly accepted';
 EXCEPTION WHEN serialization_failure THEN NULL;
 END;
END $verify$;
-- The clear generation transition purges journal and undo history atomically.
RESET ROLE;
UPDATE public.strat_meet_live_state SET board_generation=2,checkpoint_operation_sequence=operation_sequence_number,
 operation_checkpoint_snapshot='[]'::jsonb,snapshot='[]'::jsonb,object_revisions='{}'::jsonb
 WHERE session_id=current_setting('test.history_session_id')::uuid;
DO $verify$
DECLARE v_ops integer;v_history integer;
BEGIN
 SELECT count(*) INTO v_ops FROM public.strat_meet_operations WHERE session_id=current_setting('test.history_session_id')::uuid;
 SELECT count(*) INTO v_history FROM public.strat_meet_operation_history WHERE session_id=current_setting('test.history_session_id')::uuid;
 IF v_ops<>0 OR v_history<>0 THEN RAISE EXCEPTION 'clear generation retained old operation or undo history'; END IF;
END $verify$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT public.strat_meet_end_session(current_setting('test.history_session_id')::uuid);
RESET ROLE;

-- Shared image references are private, scoped, and included in the atomic Clear cleanup outbox.
-- Exercise a legacy checkpoint image that is replaced and a second image deleted before Clear.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session('20000000-0000-0000-0000-000000000001','bermuda')).id AS asset_session_id \gset
SELECT set_config('test.asset_session_id', :'asset_session_id', false);
SELECT 'strat-meet/'||current_setting('test.asset_session_id')||'/'||auth.uid()::text||'/legacy-before.webp' AS clear_asset_path \gset
SELECT 'strat-meet/'||current_setting('test.asset_session_id')||'/'||auth.uid()::text||'/replacement.webp' AS replacement_asset_path \gset
SELECT 'strat-meet/'||current_setting('test.asset_session_id')||'/'||auth.uid()::text||'/deleted-before-clear.webp' AS deleted_asset_path \gset
SELECT set_config('test.clear_asset_path', :'clear_asset_path', false);
SELECT set_config('test.replacement_asset_path', :'replacement_asset_path', false);
SELECT set_config('test.deleted_asset_path', :'deleted_asset_path', false);
INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES
 ('strat-meet-assets',current_setting('test.clear_asset_path'),auth.uid()),
 ('strat-meet-assets',current_setting('test.replacement_asset_path'),auth.uid()),
 ('strat-meet-assets',current_setting('test.deleted_asset_path'),auth.uid());
-- Seed a valid pre-operation legacy/checkpoint board; old paths disappear from the
-- latest snapshot and operation payloads after compaction.
RESET ROLE;
UPDATE public.strat_meet_live_state
SET snapshot=jsonb_build_array(
      jsonb_build_object('id','asset-image','kind','image','x',0.4,'y',0.6,'label','Legacy scope test','asset_path',current_setting('test.clear_asset_path')),
      jsonb_build_object('id','deleted-image','kind','image','x',0.7,'y',0.7,'label','Deleted scope test','asset_path',current_setting('test.deleted_asset_path'))
    ),
    operation_checkpoint_snapshot=jsonb_build_array(
      jsonb_build_object('id','asset-image','kind','image','x',0.4,'y',0.6,'label','Legacy scope test','asset_path',current_setting('test.clear_asset_path')),
      jsonb_build_object('id','deleted-image','kind','image','x',0.7,'y',0.7,'label','Deleted scope test','asset_path',current_setting('test.deleted_asset_path'))
    ),
    checkpoint_operation_sequence=0,operation_sequence_number=0,object_revisions='{}'::jsonb
WHERE session_id=current_setting('test.asset_session_id')::uuid;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $asset_path_rejection$
BEGIN
 PERFORM public.strat_meet_append_operation_v2(
  current_setting('test.asset_session_id')::uuid,
  '30000000-0000-0000-0000-000000000080',
  '40000000-0000-0000-0000-000000000080',1,1,0,'update','asset-image',
  jsonb_build_object('asset_path','strat-meet/'||current_setting('test.asset_session_id')||'/10000000-0000-0000-0000-000000000003/foreign.webp')
 );
 RAISE EXCEPTION 'cross-actor asset path replacement was unexpectedly accepted';
EXCEPTION WHEN invalid_parameter_value THEN NULL;
END $asset_path_rejection$;
SELECT public.strat_meet_append_operation_with_history(
 current_setting('test.asset_session_id')::uuid,
 '30000000-0000-0000-0000-000000000081','40000000-0000-0000-0000-000000000081',1,1,0,
 'update','asset-image',
 jsonb_build_object('asset_path',current_setting('test.replacement_asset_path')),
 jsonb_build_object('asset_path',current_setting('test.clear_asset_path')),null
);
SELECT public.strat_meet_append_operation_with_history(
 current_setting('test.asset_session_id')::uuid,
 '30000000-0000-0000-0000-000000000082','40000000-0000-0000-0000-000000000081',2,1,0,
 'delete','deleted-image','{}'::jsonb,
 jsonb_build_object('id','deleted-image','kind','image','x',0.7,'y',0.7,'label','Deleted scope test','asset_path',current_setting('test.deleted_asset_path')),null
);
SELECT public.strat_meet_checkpoint_board(
 current_setting('test.asset_session_id')::uuid,
 jsonb_build_array(jsonb_build_object('id','asset-image','kind','image','x',0.4,'y',0.6,'label','Legacy scope test','asset_path',current_setting('test.replacement_asset_path'))),
 2,1,'{"asset-image":1,"deleted-image":1}'::jsonb
);
SELECT public.strat_meet_clear_board(current_setting('test.asset_session_id')::uuid,'bermuda',1);
RESET ROLE;
DO $asset_clear$
DECLARE v_count integer;
BEGIN
 SELECT count(*) INTO v_count FROM public.strat_meet_storage_cleanup_outbox
 WHERE session_id=current_setting('test.asset_session_id')::uuid AND bucket_id='strat-meet-assets'
   AND object_path IN(current_setting('test.clear_asset_path'),current_setting('test.replacement_asset_path'),current_setting('test.deleted_asset_path'))
   AND status='pending';
 IF v_count<>3 THEN
  RAISE EXCEPTION 'atomic Clear missed replaced/deleted image assets held only in collaborative history (queued % of 3)',v_count;
 END IF;
 IF (SELECT board_generation FROM public.strat_meet_live_state WHERE session_id=current_setting('test.asset_session_id')::uuid)<>2 THEN
  RAISE EXCEPTION 'atomic clear did not advance board generation exactly once';
 END IF;
 IF EXISTS(SELECT 1 FROM public.strat_meet_operations WHERE session_id=current_setting('test.asset_session_id')::uuid)
   OR EXISTS(SELECT 1 FROM public.strat_meet_operation_history WHERE session_id=current_setting('test.asset_session_id')::uuid) THEN
  RAISE EXCEPTION 'atomic Clear retained old operation journal or history rows';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.clear_asset_path'))
   OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.replacement_asset_path'))
   OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.deleted_asset_path')) THEN
  RAISE EXCEPTION 'atomic Clear deleted storage inline instead of queuing bounded cleanup';
 END IF;
END $asset_clear$;
SET ROLE authenticated;
DO $asset_clear_retry$
DECLARE v_result jsonb;
BEGIN
 v_result:=public.strat_meet_clear_board(current_setting('test.asset_session_id')::uuid,'bermuda',1);
 IF coalesce((v_result->>'duplicate')::boolean,false) IS NOT TRUE THEN
  RAISE EXCEPTION 'repeated Clear request was not idempotent';
 END IF;
END $asset_clear_retry$;
SELECT public.strat_meet_end_session(current_setting('test.asset_session_id')::uuid);
RESET ROLE;

-- Ended boards are retained for the 24-hour export grace window, then scrubbed
-- and their exact uploaded-image references are handed to the existing outbox.
RESET ROLE;
DO $expired_deadline_fixture$
BEGIN
 IF EXISTS(
  SELECT 1 FROM information_schema.columns
  WHERE table_schema='public' AND table_name='strat_meet_sessions' AND column_name='board_export_deadline'
 ) THEN
  EXECUTE 'UPDATE public.strat_meet_sessions SET ended_at=now()-interval ''25 hours'',board_export_deadline=now()-interval ''1 hour'',board_expired_at=null WHERE id=current_setting(''test.asset_session_id'')::uuid';
 ELSE
  UPDATE public.strat_meet_sessions
  SET ended_at=now()-interval '25 hours',board_expired_at=null
  WHERE id=current_setting('test.asset_session_id')::uuid;
 END IF;
END $expired_deadline_fixture$;
SELECT 'strat-meet/'||current_setting('test.asset_session_id')||'/10000000-0000-0000-0000-000000000001/expired-after-grace.webp' AS expired_asset_path \gset
SELECT set_config('test.expired_asset_path', :'expired_asset_path', false);
INSERT INTO storage.objects(bucket_id,name,owner_id)
VALUES('strat-meet-assets',current_setting('test.expired_asset_path'),'10000000-0000-0000-0000-000000000001');
UPDATE public.strat_meet_live_state
SET snapshot=jsonb_build_array(jsonb_build_object('id','expired-image','kind','image','x',0.5,'y',0.5,'label','Expired image','asset_path',current_setting('test.expired_asset_path'))),
    operation_checkpoint_snapshot=jsonb_build_array(jsonb_build_object('id','expired-image','kind','image','x',0.5,'y',0.5,'label','Expired image','asset_path',current_setting('test.expired_asset_path')))
WHERE session_id=current_setting('test.asset_session_id')::uuid;
SET ROLE service_role;
SELECT public.strat_meet_expire_ended_boards(20);
RESET ROLE;
DO $expired_board_cleanup$
DECLARE v_state public.strat_meet_live_state;v_session public.strat_meet_sessions;v_count integer;
BEGIN
 SELECT * INTO v_state FROM public.strat_meet_live_state WHERE session_id=current_setting('test.asset_session_id')::uuid;
 SELECT * INTO v_session FROM public.strat_meet_sessions WHERE id=current_setting('test.asset_session_id')::uuid;
 SELECT count(*) INTO v_count FROM public.strat_meet_storage_cleanup_outbox
  WHERE session_id=v_session.id AND object_path=current_setting('test.expired_asset_path') AND status='pending';
 IF v_session.board_expired_at IS NULL OR v_state.board_generation<>3 OR v_state.snapshot<>'[]'::jsonb
   OR v_state.operation_checkpoint_snapshot<>'[]'::jsonb OR v_count<>1 THEN
  RAISE EXCEPTION 'ended board did not expire after grace with exact asset cleanup queued';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.expired_asset_path')) THEN
  RAISE EXCEPTION 'expired-board cleanup deleted storage inline instead of using the bounded worker';
 END IF;
END $expired_board_cleanup$;

-- A recently ended meeting must retain its board throughout the grace window.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT (public.strat_meet_create_session('20000000-0000-0000-0000-000000000001','bermuda')).id AS recent_session_id \gset
SELECT set_config('test.recent_session_id', :'recent_session_id', false);
SELECT public.strat_meet_end_session(current_setting('test.recent_session_id')::uuid);
RESET ROLE;
UPDATE public.strat_meet_sessions
SET ended_at=now()-interval '23 hours'
WHERE id=current_setting('test.recent_session_id')::uuid;
SELECT 'strat-meet/'||current_setting('test.recent_session_id')||'/10000000-0000-0000-0000-000000000001/recent-export.webp' AS recent_asset_path \gset
SELECT set_config('test.recent_asset_path', :'recent_asset_path', false);
INSERT INTO storage.objects(bucket_id,name,owner_id)
VALUES('strat-meet-assets',current_setting('test.recent_asset_path'),'10000000-0000-0000-0000-000000000001');
SET ROLE service_role;
SELECT public.strat_meet_expire_ended_boards(20);
RESET ROLE;
DO $recent_board_grace$
BEGIN
 IF (SELECT board_expired_at IS NOT NULL FROM public.strat_meet_sessions WHERE id=current_setting('test.recent_session_id')::uuid) THEN
  RAISE EXCEPTION 'recently ended board expired before the 24-hour export grace window';
 END IF;
END $recent_board_grace$;

-- Ended-board snapshot reads are restricted to the Team Owner during the grace window.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
DO $ended_board_owner_read$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.strat_meet_live_state WHERE session_id=current_setting('test.recent_session_id')::uuid) THEN
  RAISE EXCEPTION 'Owner could not read the ended board during its export grace period';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.recent_asset_path')) THEN
  RAISE EXCEPTION 'Owner could not read private board images during the ended-board export grace period';
 END IF;
END $ended_board_owner_read$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
DO $ended_board_member_denied$
BEGIN
 IF EXISTS(SELECT 1 FROM public.strat_meet_live_state WHERE session_id=current_setting('test.recent_session_id')::uuid) THEN
  RAISE EXCEPTION 'non-owner team member could read an ended board during export grace';
 END IF;
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='strat-meet-assets' AND name=current_setting('test.recent_asset_path')) THEN
  RAISE EXCEPTION 'non-owner team member could read private ended-board assets during export grace';
 END IF;
END $ended_board_member_denied$;
RESET ROLE;
