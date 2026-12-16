import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=(path)=>readFile(new URL(path,import.meta.url),"utf8");


test("desktop mouse wheel zooms at the pointer while fine trackpad movement remains pan",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const isMouseWheel=event\.deltaMode!==WheelEvent\.DOM_DELTA_PIXEL\|\|\(Math\.abs\(normalized\.y\)>=40&&Math\.abs\(normalized\.x\)<2\)/);
 assert.match(ui,/const nextZoom=clamp\(current\.zoom\*factor,1,maxZoomRef\.current\);[\s\S]*?zoomAt\(nextZoom,event\.clientX,event\.clientY,true\)/);
});

test("circle shape and zone geometry stay circular instead of stretching into an ellipse",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/shape==="circle"\?\{x:clamp\(first\.x\+Math\.sign\(dx\|\|1\)\*side/);
 assert.match(ui,/item\.shape==="circle"\?Math\.min\(Math\.abs/);
});

test("pen strokes render and broadcast a bounded live preview before durable pointer-up commit",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const ephemeral=await read("../src/lib/strat-meet/ephemeral.ts");
 assert.match(ui,/setDrawPreview\(\[\.\.\.drawPointsRef\.current\]\)/);
 assert.match(ui,/event_type:"preview",object_id:drawPreviewIdRef\.current/);
 assert.match(ui,/event\.event_type==="preview"&&!!event\.object_id&&!!event\.points\?\.length/);
 assert.match(ephemeral,/event\.event_type==="preview"&&event\.object_id&&event\.points\?\.length===0/);
 assert.match(ui,/simplifyStrokePoints\(drawPointsRef\.current,\.001,120\)/);
});

test("route draft actions are visually distinct and enabled rather than grey placeholder controls",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/className="strat-route-finish"/);
 assert.match(ui,/className="strat-route-cancel"/);
 assert.match(css,/\.strat-route-draft-actions \.strat-route-finish/);
 assert.match(css,/\.strat-route-draft-actions \.strat-route-cancel/);
});

test("desktop More panel opens beside the tool rail and the color picker exposes broad presets",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 const picker=await read("../src/components/StratMeetColorPicker.tsx");
 assert.match(ui,/className="strat-desktop-more-panel is-open"/);
 assert.match(ui,/aria-controls="strat-desktop-more-panel"/);
 assert.match(css,/\.strat-desktop-more-panel \{[\s\S]*?position:absolute;z-index:60/);
 assert.match(css,/@media \(min-width:761px\)[\s\S]*?\.strat-desktop-more-panel\.is-open\{display:grid!important/);
 assert.match(picker,/PRESET_COLORS=\[/);
 assert.match(picker,/strat-color-palette/);
 assert.match(css,/\.strat-color-palette \{ display:grid/);
});

test("map cards retain a visible desktop hover lift and selection mode uses a plain Freehand label",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(css,/@media \(hover:hover\) and \(pointer:fine\) \{[\s\S]*?\.strat-map-card:hover \{[^}]*transform:translateY\(-3px\) scale\(1\.006\)/);
 assert.match(css,/\.strat-map-card:hover \{ transform:translateY\(-8px\) scale\(1\.014\)/);
 assert.match(ui,/<option value="lasso">Freehand<\/option>/);
});


test("meeting hydration failures show a calm retryable error and never leave an endless loading state",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 const css=await read("../src/components/StratMeetLiveControls.css");
 assert.match(controls,/setWorkspaceLoadError\(describeWorkspaceFailure\(error\)\)/);
 assert.match(controls,/hydrationTimeout=window\.setTimeout/);
 assert.match(controls,/workspaceRetryToken\]\)/);
 assert.match(controls,/className="strat-live-error" role="alert"/);
 assert.match(controls,/onClick=\{retryWorkspaceHydration\}/);
 assert.match(css,/\.strat-live-error\{[\s\S]*?rgba\(205,126,143/);
 assert.match(css,/\.strat-live-error-copy span\{color:#c5aab2/);
});

test("map image failures are distinct from saved-board hydration and can be retried without clearing annotations",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/mapImageFailed \? <div className="strat-map-load-error" role="alert"/);
 assert.match(ui,/setMapImageRetryKey\(value=>value\+1\)/);
 assert.match(ui,/Saved discussion needs attention/);
 assert.match(css,/\.strat-map-load-error\{[\s\S]*?rgba\(205,126,143/);
});

test("the current team Owner and current assigned IGL retain controller toolbox access, while a replaced IGL loses stale session authority",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 const migration=await read("../supabase/migrations/20261214030000_strat_meet_team_igl_single_source_of_truth.sql");
 assert.match(controls,/const isController=isOwner\|\|userId===assignedIglId/);
 assert.match(migration,/nullif\(trim\(ts\.setting_value #>> '\{\}'\),''\)=auth\.uid\(\)::text/);
 assert.doesNotMatch(migration,/s\.assigned_igl_id/);
 assert.match(migration,/join public\.team_settings ts on ts\.team_id=tm\.team_id and ts\.setting_key='igl_user_id'/);
 assert.match(migration,/v_current_igl_text=v_actor::text/);
 assert.match(migration,/p_user_id::text=v_current_igl_text/);
});


test("route draft actions have premium enabled states, keyboard focus and responsive touch targets",async()=>{
 const css=await read("../src/components/StratMeet.css");
 assert.match(css,/\.strat-route-draft-actions button\s*\{[^}]*min-height:44px/s);
 assert.match(css,/\.strat-route-draft-actions \.strat-route-finish:hover\s*\{/);
 assert.match(css,/\.strat-route-draft-actions \.strat-route-cancel:hover\s*\{/);
 assert.match(css,/\.strat-route-draft-actions button:focus-visible\s*\{/);
 assert.match(css,/@media\(max-width:700px\)\s*\{\s*\.strat-route-draft-actions\s*\{[^}]*display:grid/s);
 assert.match(css,/@media\(max-width:360px\)/);
});
 
test("Owner and assigned IGL can independently start meetings and both remain full board controllers, including when they are the same account",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 const entry=await read("../src/components/StratMeet.tsx");
 const createMigration=await read("../supabase/migrations/20261210143000_strat_meet_presenter_camera_recovery.sql");
 const accessMigration=await read("../supabase/migrations/20261214030000_strat_meet_team_igl_single_source_of_truth.sql");
 const createFn=createMigration.slice(createMigration.indexOf("create or replace function public.strat_meet_create_session_selected"),createMigration.indexOf("create or replace function public.strat_meet_failover_to_self"));
 assert.match(createFn,/v_user is distinct from v_owner and v_user is distinct from v_igl/);
 assert.match(createFn,/v_presenter is distinct from v_owner and v_presenter is distinct from v_igl/);
 assert.match(controls,/const isController=isOwner\|\|userId===assignedIglId/);
 assert.match(controls,/const presenterId=isOwner\?selectedPresenterId:userId/);
 assert.match(entry,/canPresent=\{canEdit\}/);
 assert.match(accessMigration,/exists\(select 1 from public\.teams t where t\.id=s\.team_id and t\.owner_id=auth\.uid\(\)\)/);
 assert.match(accessMigration,/nullif\(trim\(ts\.setting_value #>> '\{\}'\),''\)=auth\.uid\(\)::text/);
 assert.match(accessMigration,/if v_actor is distinct from v_owner and not v_is_igl then/);
});
 
test("desktop More panel is explicitly visible and accessible when opened",async()=>{
 const component=await read("../src/components/StratMeet.tsx");
 const styles=await read("../src/components/StratMeet.css");
 assert.match(component,/aria-controls="strat-desktop-more-panel"/);
 assert.match(component,/className="strat-desktop-more-panel is-open" style=\{\{display:"grid"\}\}/);
 assert.match(styles,/\.strat-desktop-more-panel\.is-open\{display:grid!important/);
});

test("player, pin and marker labels collapse to icon-only tags and reveal briefly on interaction",async()=>{
 const component=await read("../src/components/StratMeet.tsx");
 const styles=await read("../src/components/StratMeet.css");
 assert.match(component,/\["player","pin","marker"\]\.includes\(item\.kind\)\) setAnnotationLabelVisibleId\(item\.id\)/);
 assert.match(component,/annotationLabelVisibleId===item\.id&&<span className="strat-pin-caption">/);
 assert.match(component,/title=\{\["player","pin","marker"\]\.includes\(item\.kind\) \? undefined : item\.label\}/);
 assert.match(component,/setTimeout\(\s*\(\)\s*=>\s*setAnnotationLabelVisibleId\(null\),\s*2200\)/);
 assert.match(styles,/\.strat-annotation-collapsible-label\{width:32px;height:32px/);
});

test("joining from the LIVE entry card seeds the already-resolved session into workspace controls",async()=>{
 const component=await read("../src/components/StratMeet.tsx");
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(component,/initialSession=\{entryActiveMeeting\?\.team_id===teamId\?entryActiveMeeting:null\}/);
 assert.match(controls,/initialSession\?: StratMeetSession \| null/);
 assert.match(controls,/useState<StratMeetSession\|null>\(initialSession\)/);
 assert.match(controls,/const seedSession=initialSessionRef\.current/);
 assert.match(controls,/const useSeed=firstRefresh&&seedSession\?\.team_id===teamId&&seedSession\.status==="active"/);
 assert.match(controls,/const active=useSeed\?seedSession:await loadActiveStratMeet\(client,teamId\)/);
 assert.match(controls,/\},\[teamId,mapId,onOpenMap,isOwner,endedBoardDismissedId,onEndedBoardAvailable\]\);/);
});


test("More menu uses a non-bubbling accessible desktop trigger and visible desktop flyout",async()=>{
 const component=await read("../src/components/StratMeet.tsx");
 const styles=await read("../src/components/StratMeet.css");
 assert.match(component,/aria-pressed=\{moreToolsOpen\} aria-controls="strat-desktop-more-panel" onClick=\{\(event\) => \{ event\.preventDefault\(\); event\.stopPropagation\(\); setMoreToolsOpen/);
 assert.match(component,/className="strat-desktop-more-panel is-open" style=\{\{display:"grid"\}\}/);
 assert.match(styles,/@media \(min-width:761px\)[\s\S]*?\.strat-desktop-more-panel\.is-open\{display:grid!important/);
});

test("character marker labels follow the same tap-to-reveal and timed-dismiss behavior",async()=>{
 const component=await read("../src/components/StratMeet.tsx");
 assert.match(component,/setAnnotationLabelVisibleId\(null\), 2200\)/);
 assert.match(component,/strat-character-marker-art[^]*?strat-pin-caption/);
});

test("meeting refreshes durable board state immediately when a suspended app resumes",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/const refreshAfterResume=\(\)=>\{/);
 assert.match(controls,/document\.addEventListener\("visibilitychange",refreshAfterResume\)/);
 assert.match(controls,/window\.addEventListener\("online",refreshAfterResume\)/);
 assert.match(controls,/document\.removeEventListener\("visibilitychange",refreshAfterResume\)/);
});


test("resume and online events queue a second refresh rather than dropping a reconnect signal",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/let resumeRefreshInFlight=false,resumeRefreshQueued=false/);
 assert.match(controls,/if\(resumeRefreshInFlight\)\{resumeRefreshQueued=true;return;\}/);
 assert.match(controls,/if\(resumeRefreshQueued&&!disposed&&document\.visibilityState==="visible"\)/);
});

test("locked tactical objects remain selectable but cannot acquire or retain drag ownership",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/if\(clicked\.locked\)\{setStatus\("Object selected · unlock it before moving\."\);return;\}/);
 assert.match(ui,/if\(!latestAnchor\|\|latestAnchor\.locked\)return;/);
 assert.match(ui,/current\.some\(item=>item\.id===id&&!item\.locked\)/);
 assert.match(ui,/if\(!original\|\|item\.locked\)return item;/);
 assert.match(ui,/data-locked=\{item\.locked\?"true":"false"\}/);
});


test("live collaboration never drops a real board edit when a server projection update is batched with pointer-up",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/if\(suppressAnnotationEffectRef\.current\)suppressAnnotationEffectRef\.current=false;/);
 assert.doesNotMatch(controls,/if\(suppressAnnotationEffectRef\.current\)\{suppressAnnotationEffectRef\.current=false;return;\}/);
 assert.match(controls,/if\(JSON\.stringify\(base\.objects\)===JSON\.stringify\(annotations\)\)return;/);
});

test("history before-state conflicts pause unsafe replay and expose the existing safe-rebase recovery path",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/"operation_history_before_state_mismatch"/);
 assert.match(controls,/const rebaseLocalEdits=async\(\)=>/);
 assert.match(controls,/onClick=\{\(\)=>void rebaseLocalEdits\(\)\}/);
});

test("an active meeting is resumed before creating another session without automatic camera following",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/const seedSession=initialSessionRef\.current/);
 assert.match(controls,/const active=useSeed\?seedSession:await loadActiveStratMeet\(client,teamId\)/);
 const start=controls.slice(controls.indexOf("const start=async()=>"),controls.indexOf("const takeover=()=>run"));
 const migration=await read("../supabase/migrations/20261210120000_strat_meet_phase_two_live_collaboration.sql");
 assert.match(start,/const created=await createStratMeet\(supabase,teamId,mapId,presenterId\)/,"The create RPC is the primary path; avoid a redundant preflight SELECT.");
 assert.match(start,/catch\(error\)\{[\s\S]*?const latest=await loadActiveStratMeet\(supabase,teamId\)\.catch\(\(\)=>null\);[\s\S]*?if\(latest\)\{setSession\(latest\);setNotice\("Active meeting found\. Rejoining workspace…"/,"If a concurrent meeting wins, recover its authoritative session only after the create conflict.");
 assert.ok(start.indexOf("createStratMeet")<start.indexOf("loadActiveStratMeet"),"The existing-session query must remain on the conflict path, not before create.");
 assert.match(migration,/create unique index if not exists strat_meet_one_active_session_per_team[\s\S]*?where status='active'/,"Supabase enforces one active meeting per team under concurrent starts.");
 assert.doesNotMatch(controls,/ownerIsConnected/);
 assert.doesNotMatch(controls,/event\.camera[\s\S]{0,240}?onCameraChange/);
 assert.doesNotMatch(controls,/metadata\.camera[\s\S]{0,240}?onCameraChange/);
 assert.match(controls,/event\.intent==="settled-camera"&&Number\.isSafeInteger\(event\.focus_sequence_number\)/);
 assert.doesNotMatch(controls,/event\.event_type==="preview"&&event\.actor_id!==userId/);
});


test("live operation history is derived from the locked server board instead of stale client inverse patches",async()=>{
 const migration=await read("../supabase/migrations/20261215170000_strat_meet_live_operation_recovery_and_focus_sequence.sql");
 const history=migration.slice(migration.indexOf("create or replace function public.strat_meet_append_operation_with_history"),migration.indexOf("-- Focus is a latest-value viewport signal"));
 assert.match(history,/v_current_result:=public\.strat_meet_history_current_object/);
 assert.match(history,/v_before:=v_current/);
 assert.match(history,/v_before:=v_before\|\|jsonb_build_object\(v_key,v_current->v_key\)/);
 assert.doesNotMatch(history,/p_before_payload is distinct from/);
 assert.doesNotMatch(history,/p_before_index is distinct from/);
 assert.match(history,/object_revision_conflict/);
});

test("shared focus uses a server-allocated monotonic sequence and acknowledges stale-client races",async()=>{
 const migration=await read("../supabase/migrations/20261215170000_strat_meet_live_operation_recovery_and_focus_sequence.sql");
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 const focus=migration.slice(migration.indexOf("create or replace function public.strat_meet_commit_focus"));
 assert.match(focus,/if v_state\.focus_state=p_focus then return v_state; end if/);
 assert.match(focus,/focus_sequence_number=v_state\.focus_sequence_number\+1/);
 assert.doesNotMatch(focus,/p_sequence<>v_state\.focus_sequence_number\+1/);
 assert.match(controls,/if\(acceptedSequence>0&&samePayload\)acceptedState=state/);
});

test("every terminal live-operation conflict preserves a recovery copy before refreshing the server projection",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/preserveRecoveryCopy\(annotationsRef\.current,true\);[\s\S]{0,900}?try\{await sync\(\);?\}/);
});

test("shared focus rejects null or malformed JSON rather than accepting an empty camera state",async()=>{
 const migration=await read("../supabase/migrations/20261215170000_strat_meet_live_operation_recovery_and_focus_sequence.sql");
 const focus=migration.slice(migration.indexOf("create or replace function public.strat_meet_commit_focus"));
 assert.match(focus,/jsonb_typeof\(p_focus\) is distinct from 'object'/);
 assert.match(focus,/jsonb_typeof\(p_focus->'region'\) is distinct from 'object'/);
 assert.match(focus,/p_focus->>'actor_id' is distinct from auth\.uid\(\)::text/);
});

test("shared focus retries reuse one stable payload so a committed timeout remains idempotent",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/const focus:StratMeetFocusState=\{actor_id:pending\.actorId,intent:"settled-camera",region:pending\.region,sent_at:new Date\(\)\.toISOString\(\)\}/);
 assert.doesNotMatch(controls,/for\(let attempt=0;attempt<4&&!acceptedState;attempt\+\+\)\{\s*try\{\s*focus=\{\.\.\.focus,sent_at:new Date\(\)\.toISOString\(\)\}/);
});

test("Tool Access lists the meeting starter as permanently checked and ending a meeting cannot resurrect its stale session",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(controls,/key=\{\"meeting-starter-\"\+session\.started_by\}/);
 assert.match(controls,/checked disabled aria-label=\"Meeting starter always has Tool Access\"/);
 assert.match(controls,/members\.find\(member=>member\.user_id===session\.started_by\)\?\.display_name\?\?\"Meeting starter\"/);
 assert.match(controls,/Assigned IGL · Always enabled/);
 assert.match(controls,/await endStratMeet\(supabase,endingSessionId\);[\s\S]*?setSession\(null\)/);
 assert.match(controls,/End is terminal for this local workspace/);
 assert.match(controls,/onBoardAccessStateChange\(false,false,false,null\)/);
 assert.match(controls,/if\(!session\)setWorkspaceLoadError\(null\)/);
 assert.doesNotMatch(controls,/const end=\(\)=>run\(/);
});


test("meeting creator identity is persisted by Supabase and cannot lose permanent editor access",async()=>{
 const controls=await read("../src/components/StratMeetLiveControls.tsx");
 const realtime=await read("../src/lib/strat-meet/realtime.ts");
 const migration=await read("../supabase/migrations/20261215152340_strat_meet_persist_meeting_starter_access.sql");
 assert.match(migration,/add column if not exists started_by uuid references auth\.users\(id\)/);
 assert.match(migration,/set started_by = owner_id[\s\S]*?alter column started_by set not null/);
 assert.match(migration,/current_presenter_id,started_by\)[\s\S]*?v_presenter,v_user/);
 assert.match(migration,/s\.started_by=auth\.uid\(\)/);
 assert.match(migration,/meeting_starter_access_is_permanent/);
 assert.match(realtime,/started_by: string/);
 assert.match(realtime,/owner_id,started_by,assigned_igl_id/);
 assert.match(controls,/key=\{\"meeting-starter-\"\+session\.started_by\}/);
 assert.match(controls,/session\.owner_id!==session\.started_by/);
});

test("live drawing and object edits never auto-publish focus or force another participant camera to follow",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 assert.doesNotMatch(ui,/if\(liveMeetingActive\)\{const region=focusRegionForAnnotations\([\s\S]{0,180}?sharedFocusPublisherRef\.current/,"Adding a tactical item must not auto-publish focus.");
 assert.doesNotMatch(ui,/activeDrag\.moved&&liveMeetingActive[\s\S]{0,300}sharedFocusPublisherRef/);
 assert.doesNotMatch(ui,/active\.moved&&liveMeetingActive[\s\S]{0,300}sharedFocusPublisherRef/);
 assert.doesNotMatch(live,/const ownerIsConnected=presence\.some\(member=>member\.user_id===session\?\.owner_id\)[\s\S]{0,1800}camera\.zoom/);
 assert.doesNotMatch(live,/metadata\.focus_state\?\.region[\s\S]{0,180}onFollowFocus/);
});
