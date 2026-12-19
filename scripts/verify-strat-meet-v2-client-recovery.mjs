import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Strat Meet v2 persists pending operations in a committed IndexedDB outbox", async () => {
  const source = await read("../src/lib/strat-meet-v2/offline-queue.ts");
  assert.match(source, /indexedDB\.open/);
  assert.match(source, /keyPath: \["sessionId", "opId"\]/);
  assert.match(source, /transaction\.oncomplete/);
  assert.match(source, /export async function enqueueStratMeetV2Operation/);
  assert.match(source, /export async function removeStratMeetV2QueuedOperation/);
});

test("Strat Meet v2 replays queued edits for every active team participant without a consent gate", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  assert.match(panel, /appendStratMeetV2Operation\(supabase!?\, item\)/);
  assert.match(panel, /removeStratMeetV2QueuedOperation\(session\.id, item\.opId\)/);
  assert.doesNotMatch(panel, /consentOpen|live_sync_consent_required/);
  assert.match(panel, /replayQueuedOperationsRef\.current/);
  assert.match(panel, /isRetryableStratMeetV2Error/);
});

test("Strat Meet v2 paginates operation history and recovers sequence gaps", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  assert.match(panel, /gt\("operation_sequence", cursor\)/);
  assert.match(panel, /lte\("operation_sequence", highWaterSequence\)/);
  assert.match(panel, /strat_meet_board_state_v2/);
  assert.match(panel, /range\(0, 499\)/);
  assert.match(panel, /recoverMissingOperations/);
  assert.match(panel, /status===\"SUBSCRIBED\"/);
});

test("mobile touchpad is a cursor-only controller with a deliberate hold-to-draw pen gesture", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const touchpad = await read("../src/components/StratMeetMobileTouchpad.tsx");
  const touchpadCss = await read("../src/components/StratMeetMobileTouchpad.css");
  const workspaceCss = await read("../src/components/StratMeet.css");
  const mapViewport = workspace.indexOf('className="strat-map-viewport"');
  const mapStatus = workspace.indexOf('className="strat-readonly-note"');
  const touchpadIndex = workspace.indexOf("<StratMeetMobileTouchpad");
  const settingsIndex = workspace.indexOf('className={"strat-properties"');
  assert.ok(mapViewport >= 0 && mapStatus < touchpadIndex && touchpadIndex < settingsIndex, "touchpad must stay below the map viewport and before the settings panel");
  assert.doesNotMatch(workspace, /pointerType==="touch"[\s\S]{0,600}setMobileTouchpadOpen\(true\)/);
  assert.match(workspace, /className=\{"strat-camera-action strat-touchpad-toggle"/);
  assert.match(workspace, /onPenActivate=\{\(\)=>\{touchpadPenActivationRef\.current=true;setTool\("draw"\)/);
  assert.match(workspace, /onDrawStart=\{point=>/);
  assert.match(workspace, /onDrawMove=\{point=>/);
  assert.match(workspace, /onDrawEnd=\{point=>/);
  assert.match(touchpad, /const PEN_HOLD_MS = 4000/);
  assert.match(touchpad, /window\.setTimeout\(\(\) =>/);
  assert.match(touchpad, /onPenActivate\(\)/);
  assert.match(touchpad, /penArmed\.current && allowPen/);
  assert.match(touchpad, /onDrawStart\(next\)/);
  assert.match(touchpad, /onDrawMove\(next\)/);
  assert.match(touchpad, /onDrawEnd\(lastPoint\.current\)/);
  assert.doesNotMatch(touchpad, /onPlace|Place \/ Select|dispatchEvent/);
  assert.match(touchpadCss, /\.strat-touchpad-body\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
  assert.match(workspaceCss, /\.strat-touchpad-shell\{position:fixed!important;left:50%!important;/, "mobile touchpad must float above the workspace instead of taking flex layout space");
  assert.match(workspaceCss, /\.strat-touchpad-shell\.is-open\{transform:translate3d\(-50%,0,0\) scale\(1\)!important;\}/);
  assert.doesNotMatch(workspaceCss, /\.strat-touchpad-shell\{position:relative!important;/, "touchpad must not reflow the map viewport when toggled");
  assert.match(workspaceCss, /\.strat-properties\.is-collapsed\{[\s\S]{0,260}position:relative!important;/, "collapsed mobile settings must remain in the grid so the workspace height stays stable");
  assert.match(workspaceCss, /\.strat-properties\.is-collapsed\{[\s\S]{0,520}visibility:hidden;[\s\S]{0,120}pointer-events:none;/, "collapsed settings should hide visually without being removed from layout flow");
});

test("touchpad and desktop mouse share one ephemeral Realtime cursor stream with per-player identity", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const workspace = await read("../src/components/StratMeet.tsx");
  assert.match(panel, /strat-meet-v2-cursors:/);
  assert.match(panel, /\.on\("broadcast",\s*\{event:"cursor"\}/);
  assert.match(panel, /channel\.send\(\{type:"broadcast",event:"cursor"/);
  assert.match(panel, /event:"cursor_leave"/);
  assert.match(panel, /lastPoint\)sendPoint\(lastPoint\)/);
  assert.match(panel, /joinedParticipants/);
  assert.match(panel, /joined_at\.localeCompare/);
  assert.match(panel, /aria-label=\{"Show full name: "\+name\}/);
  assert.match(workspace, /cursorPublisherRef\.current\?\.\(point\)/);
  assert.match(workspace, /onMove=\{delta=>\{const current=mobileTouchpadCursorRef\.current;/);
  assert.match(workspace, /cursorPublisherRef\.current\?\.\(next\)/);
  assert.match(workspace, /strat-shared-cursor/);
  assert.doesNotMatch(panel, /strat_meet_operations_v2.*cursor/i);
});

test("shared cursor identity is stable across departures and private broadcast is participant-authorized", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const migration = await read("../supabase/migrations/20261218173000_strat_meet_v2_cursor_broadcast_actor_binding.sql");
  assert.match(panel, /participantHistoryRef\.current/);
  assert.match(panel, /select\("user_id,joined_at,left_at,last_seen_at"\)/);
  assert.match(panel, /config:\{private:true\}/);
  assert.match(panel, /channel\.subscribe\(status=>\{(?:if\(disposed\)return;)?channelReady=status==="SUBSCRIBED"/);
  assert.match(migration, /payload ->> 'actor_id' = \(select auth\.uid\(\)\)::text/);
  assert.match(migration, /p\.last_seen_at > now\(\) - interval '45 seconds'/);
  assert.match(migration, /event in \('cursor','cursor_leave'\)/);
});

test("shared cursor marker stays visually minimal and maps identity through the participant color", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const css = await read("../src/components/StratMeet.css");
  assert.match(workspace, /cursor\.color/);
  assert.match(workspace, /strat-shared-cursor/);
  const cursorMarkup = workspace.match(/className="strat-shared-cursor"[\s\S]*?<\/div>/)?.[0] ?? "";
  assert.match(cursorMarkup, /aria-label=\{cursor\.display_name\+" cursor"\}/);
  assert.doesNotMatch(cursorMarkup, /<span\b/);
  assert.doesNotMatch(css, /\.strat-shared-cursor span/);
});

test("ownerless cursor broadcast is available to active team participants and the touchpad uses the assigned player color", async () => {
  const ownerlessMigration = await read("../supabase/migrations/20261219041745_strat_meet_v2_ownerless_team_collaboration.sql");
  const workspace = await read("../src/components/StratMeet.tsx");
  const touchpad = await read("../src/components/StratMeetMobileTouchpad.tsx");
  const touchpadCss = await read("../src/components/StratMeetMobileTouchpad.css");
  assert.match(ownerlessMigration, /create policy "strat meet v2 team members receive ownerless board broadcasts"/);
  assert.doesNotMatch(ownerlessMigration, /join public\.strat_meet_live_sync_consents_v2 c/);
  assert.match(ownerlessMigration, /drop trigger if exists strat_meet_v2_require_live_sync_consent/);
  assert.match(ownerlessMigration, /comment on function public\.strat_meet_claim_object_v2/);
  assert.match(workspace, /cursorColor=\{sharedCursors\.find/);
  assert.match(touchpad, /touchpad-cursor-color/);
  assert.match(touchpadCss, /var\(--touchpad-cursor-color/);
});

test("Strat Meet opens directly on a clean map-first library with optional live sessions", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const css = await read("../src/components/StratMeet.css");
  assert.match(workspace, /useState<"gallery" \| "overview" \| "workstation">\("gallery"\)/);
  assert.doesNotMatch(workspace, /screen === "entry"|strat-mode-grid|PERSONAL MAP EDITOR/);
  assert.match(workspace, /placement="entry"/);
  assert.match(workspace, /placement="map"/);
  assert.match(workspace, /onStartMap=\{\(\) => void startMapMeeting\(map\)\}/);
  assert.match(workspace, /strat-library-copy/);
  assert.match(css, /\.strat-library-heading/);
  assert.match(css, /@media\(max-width:640px\)/);
});

test("touchpad entrance and dismissal are animated while reduced-motion preferences are respected", async () => {
  const touchpad = await read("../src/components/StratMeetMobileTouchpad.tsx");
  const css = await read("../src/components/StratMeetMobileTouchpad.css");
  assert.match(touchpad, /const \[mounted, setMounted\]/);
  assert.match(touchpad, /const \[visible, setVisible\]/);
  assert.match(touchpad, /requestAnimationFrame\(\(\) => setVisible\(true\)\)/);
  assert.match(touchpad, /setTimeout\(\(\) => setMounted\(false\), 210\)/);
  assert.match(touchpad, /strat-touchpad-shell.*is-open/);
  assert.match(css, /\.strat-touchpad-shell\.is-open/);
  assert.match(css, /\.strat-touchpad-shell\.is-closing/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("advanced controls are progressively disclosed and mode/settings affordances use consistent SVG icons", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const meetingPanel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const css = await read("../src/components/StratMeet.css");
  assert.match(workspace, /<summary>Advanced route options<\/summary>/);
  assert.match(workspace, /<summary>Per-segment styling<\/summary>/);
  assert.match(workspace, /<summary>Board management/);
  assert.match(meetingPanel, /className="strat-v2-map-entry"[\s\S]*?className="strat-v2-primary"/);
  assert.match(workspace, /className="strat-settings-edge-tab"[\s\S]*?<svg/);
  assert.match(workspace, /function StratPinGlyph/);
  assert.match(workspace, /<StratPinGlyph type=/);
  assert.match(workspace, /<summary>Crop &amp; orientation<\/summary>/);
  assert.doesNotMatch(workspace, /aria-hidden="true">[⌖◌⚙⬟⚠⚑]<\/span>/);
  assert.match(css, /\.strat-settings-advanced>summary/);
  assert.match(css, /strat-settings-reveal/);
  assert.match(css, /\.strat-mobile-tools button small\{font-size:8px/);
});

test("Strat Meet V2 streams transient tool previews without writing draft points to the operation journal", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const ephemeral = await read("../src/lib/strat-meet/ephemeral.ts");
  assert.match(workspace, /event_type:"route-preview"/);
  assert.match(workspace, /event_type:"shape-preview"/);
  assert.match(workspace, /label:"Eraser path"/);
  assert.match(workspace, /event_type:"clear-previews"/);
  assert.doesNotMatch(workspace, /appendStratMeetV2Operation/);
  assert.match(panel, /onEphemeralPublisherReady\?\.\(publishPreview\)/);
  assert.match(panel, /event:"operation"/);
  assert.match(panel, /boardGestureActive/);
  assert.match(ephemeral, /"shape-preview":"board_shape_preview"/);
  assert.match(ephemeral, /"clear-previews":"board_clear_previews"/);
});

test("redundant Share View toolbar control is removed while Follow and live board sync remain", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const css = await read("../src/components/StratMeet.css");
  assert.doesNotMatch(workspace, /Share view/i);
  assert.match(workspace, /className=\{\"strat-camera-action strat-follow-toggle\"\+/);
  assert.match(workspace, /strat-player-follow-panel/);
  assert.match(workspace, /setFollowPanelOpen\(false\)/);
  assert.match(workspace, /<StratChevronGlyph direction=\{followPanelOpen\?"up":"down"\} \/>/);
  assert.match(workspace, /<StratActionGlyph name="close" \/>/);
  assert.match(workspace, /followedPlayerIdRef\.current=member\.user_id/);
  assert.match(workspace, /followPausedRef\.current=false;setFollowPaused\(false\)/);
  assert.match(workspace, /if\(followedPlayerIdRef\.current\)return;/);
  assert.match(workspace, /if\(followedPlayerIdRef\.current\)\{if\(event\.cancelable\)event\.preventDefault\(\);return;\}/);
  assert.match(workspace, /disabled=\{!!followedPlayerId\}/);
  assert.match(workspace, /state\.actor_id!==followedPlayerIdRef\.current/);
  assert.match(workspace, /personalCameraBeforeFollowRef\.current=\{zoom:cameraStateRef\.current\.zoom,offset:\{\.\.\.cameraStateRef\.current\.offset\}\}/);
  assert.match(workspace, /followedPlayerIdRef\.current=null;setFollowedPlayerId\(null\);setFollowPaused\(true\)/);
  assert.doesNotMatch(workspace, />[×↑↓−+]<\/button>/);
  assert.match(css, /min-height:44px/);
  assert.doesNotMatch(panel, /className="strat-v2-sync-state"/);
  assert.doesNotMatch(css, /strat-v2-sync-state/);
  assert.match(panel, /strat-v2-live/);
  assert.match(panel, /appendStratMeetV2Operation/);
  assert.match(panel, /event:\"operation\"/);
  assert.match(panel, /strat_meet_end_v2/);
  assert.match(panel, /strat-meet-team-discovery/);
  assert.match(panel, /subscribe\(status => \{ if \(status === "SUBSCRIBED"\) void refresh\(\); \}\)/);
  assert.match(panel, /currentStillActive/);
  assert.doesNotMatch(panel, /claimStratMeetV2Object|releaseStratMeetV2Object|consentOpen|endOpen/);
  assert.match(workspace, /placement="map"/);
  assert.match(workspace, /onStartMap=\{\(\) => void startMapMeeting\(map\)\}/);
});

 
test("server serializes starts so one active meeting exists per team across maps", async () => {
  const migration = await read("../supabase/migrations/20261219100000_strat_meet_v2_one_active_session_per_team.sql");
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(p_team_id::text, 0\)\)/);
  assert.match(migration, /where team_id = p_team_id and status = 'active'/);
  assert.match(migration, /private\.strat_meet_is_team_member\(p_team_id, v_user_id\)/);
  assert.match(migration, /return v_session/);
});

test("map overview offers Join for the team's active meeting and Start only when none is active", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const workspace = await read("../src/components/StratMeet.tsx");
  assert.match(panel, /placement === "map"/);
  assert.match(panel, /const activeMeeting = activeMeetings\[0\] \?\? null/);
  assert.match(panel, /activeMeeting \? onOpenMap\?\.\(activeMeeting\.map_id\) : onStartMap\?\.\(\)/);
  assert.match(workspace, /\.eq\("team_id", teamId\)\.eq\("status", "active"\)/);
  assert.doesNotMatch(workspace, /className="strat-map-start-meeting"/);
  assert.match(workspace, /placement="map"/);
});

test("entry Join hands off to the workspace before making the single authoritative join request", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const workspace = await read("../src/components/StratMeet.tsx");
  const entry = panel.slice(panel.indexOf('if (placement === "entry")'), panel.indexOf('return <div className={joined'));
  assert.match(entry, /onOpenMap\?\.\(meeting\.map_id\)/);
  assert.doesNotMatch(entry, /onClick=\{\(\) => void join\(meeting\)\}/);
  assert.match(workspace, /setAutoJoinLiveMeeting\(true\);[\s\S]{0,180}setMap\(target\);[\s\S]{0,100}setScreen\("workstation"\)/);
  assert.match(panel, /if \(autoJoin && session && !joined\) void join\(session\)/);
  assert.match(panel, /rpc\("strat_meet_join_v2", \{ p_session_id: target\.id \}\)/);
});

test("ownerless shared board joins immediately and all team members can end sessions", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const realtime = await read("../src/lib/strat-meet-v2/realtime.ts");
  const migration = await read("../supabase/migrations/20261219041745_strat_meet_v2_ownerless_team_collaboration.sql");
  const workspace = await read("../src/components/StratMeet.tsx");
  const panelCss = await read("../src/components/StratMeetV2MeetingPanel.css");
  assert.match(panel, /rpc\("strat_meet_join_v2"/);
  assert.match(panel, /onOpenMap\?\.\(target\.map_id\)/);
  assert.doesNotMatch(panel, /strat_meet_live_sync_consents_v2|confirmSync|consentOpen/);
  assert.match(panel, /rpc\("strat_meet_end_v2"/);
  assert.match(workspace, /handleStratMeetBoardAccessState\(active, active, true, sessionId\)/);
  assert.doesNotMatch(workspace, /liveMeetingActive&&!isOwner|liveMeetingActive\|\|isOwner|Only the Team Owner|assigned IGL|active Presenter/);
  assert.match(workspace, /!isArchivedPreview && canEditCanvas && <button className="strat-clear-button"/);
  assert.match(workspace, /className="strat-confirm-danger" disabled=\{clearBusy\}/);
  assert.match(panelCss, /@media\(max-width:620px\)/);
  assert.match(panelCss, /width:44px;min-width:44px;height:44px;min-height:44px!important/);
  assert.match(panelCss, /overflow-wrap:anywhere/);
  assert.match(panelCss, /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(panel, /strat_meet_propose_end_v2|strat_meet_cast_end_vote_v2/);
  assert.doesNotMatch(realtime, /liveSyncConfirmed|live_sync_consent_required|claimStratMeetV2Object/);
  assert.match(migration, /s\.status = 'active'/);
  assert.match(migration, /private\.strat_meet_is_team_member\(s\.team_id\)/);
  assert.match(migration, /comment on function public\.strat_meet_set_live_sync_consent_v2/);
  assert.match(migration, /comment on function public\.strat_meet_propose_end_v2/);
  assert.match(migration, /comment on function public\.strat_meet_cast_end_vote_v2/);
  assert.match(migration, /grant execute on function public\.strat_meet_end_v2\(uuid\) to authenticated/);
  assert.match(migration, /grant execute on function private\.strat_meet_end_v2\(uuid\) to authenticated/);
  assert.match(migration, /create table if not exists public\.strat_meet_drafts/);
  assert.match(migration, /drop policy if exists "strat meet v2 participants receive live previews"/);
  assert.match(migration, /drop policy if exists "strat meet v2 participants send live previews"/);
});


test("Strat Meet follow preserves the sender camera zoom through the full broadcast and RAF pipeline", async () => {
  const workspace = await read("../src/components/StratMeet.tsx");
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  assert.match(workspace, /camera:region\?\{center:\{x:region\.x\+region\.width\/2,y:region\.y\+region\.height\/2\},zoom:camera\.zoom\}:null/);
  assert.match(workspace, /followTargetRef\.current=\{region,intent:intent\?\?"settled-camera",zoom:sourceZoom\}/);
  assert.match(workspace, /if\(Number\.isFinite\(nextTarget\.zoom\)\)targetCamera\.zoom=clamp\(nextTarget\.zoom!,1,maxZoomRef\.current\)/);
  assert.match(workspace, /if\(Number\.isFinite\(sourceZoom\)\)target\.zoom=clamp\(sourceZoom!,1,maxZoomRef\.current\)/);
  assert.match(workspace, /state\.camera\?\.zoom\?\?state\.zoom/);
  assert.match(panel, /camera:\{center:\{x:number;y:number\};zoom:number\}\|null/);
  assert.match(panel, /const camera=rawCamera&&rawCamera\.center/);
  assert.match(panel, /onPlayerStateChangeRef\.current\?\.\(\{actor_id:actorId,tool:value\.tool,zoom:Number\(value\.zoom\),region:region\?\?null,camera,/);
});


test("joined members share one board and private Realtime subscriptions are not blocked by event filtering", async () => {
  const migration = await read("../supabase/migrations/20261219080639_strat_meet_v2_joined_member_shared_board_authorization.sql");
  const selectPolicy = migration.slice(migration.indexOf('create policy "strat meet v2 team members receive ownerless board broadcasts"'), migration.indexOf('drop policy if exists "strat meet v2 team members send ownerless board broadcasts"'));
  const insertPolicy = migration.slice(migration.indexOf('create policy "strat meet v2 team members send ownerless board broadcasts"'), migration.indexOf('drop policy if exists "strat meet v2 members read operations"'));
  assert.match(selectPolicy, /extension = 'broadcast'/);
  assert.match(selectPolicy, /realtime\.topic\(\)/);
  assert.match(selectPolicy, /p\.left_at is null/);
  assert.match(selectPolicy, /p\.last_seen_at > now\(\) - interval '45 seconds'/);
  assert.doesNotMatch(selectPolicy, /\bevent\s*=|event\s+any/i);
  assert.match(insertPolicy, /event = any/);
  assert.match(insertPolicy, /payload ->> 'actor_id' = \(select auth\.uid\(\)\)::text/);
  assert.match(migration, /meeting_join_required/);
});


test("first join keeps the board read-only until history and both live channels are ready", async () => {
  const panel = await read("../src/components/StratMeetV2MeetingPanel.tsx");
  const workspace = await read("../src/components/StratMeet.tsx");
  assert.match(panel, /await subscriptionReady/);
  assert.match(panel, /setBoardHistoryReady\(true\)/);
  assert.match(panel, /boardHistoryReady \|\| !boardRealtimeReady \|\| !ephemeralRealtimeReady/);
  assert.match(panel, /onMeetingStateChange\?\.\(false, target\.id\)/);
  assert.match(workspace, /!liveSessionId \|\| liveMeetingActive/);
  assert.match(workspace, /if\(mapMatches&&sessionId&&liveBoardResetSessionRef\.current!==sessionId\)/);
  assert.match(panel, /!boardHistoryReady \|\| readyNotifiedRef\.current !== session\.id/);
  assert.match(panel, /lastSequenceRef\.current = 0; clientSequenceRef\.current = 0/);
});

test("private broadcast channel authorization does not expire on a 45-second heartbeat window", async () => {
  const migration = await read("../supabase/migrations/20261219083000_strat_meet_v2_remove_realtime_heartbeat_auth_race.sql");
  const selectPolicy = migration.slice(migration.indexOf('create policy "strat meet v2 team members receive ownerless board broadcasts"'), migration.indexOf('drop policy if exists "strat meet v2 team members send ownerless board broadcasts"'));
  const insertPolicy = migration.slice(migration.indexOf('create policy "strat meet v2 team members send ownerless board broadcasts"'));
  assert.match(selectPolicy, /extension = 'broadcast'/);
  assert.match(selectPolicy, /p\.left_at is null/);
  assert.doesNotMatch(selectPolicy, /last_seen_at|45 seconds/i);
  assert.match(insertPolicy, /event = any/);
  assert.match(insertPolicy, /payload ->> 'actor_id'/);
  assert.doesNotMatch(insertPolicy, /last_seen_at|45 seconds/i);
});
