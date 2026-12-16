import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=(path)=>readFile(new URL(path,import.meta.url),"utf8");

test("Strat Meet exposes the expanded tactical tool families in its existing workstation",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 for(const tool of ["route","draw"]) assert.ok(ui.includes(`setTool("${tool}")`),`Missing core tool control ${tool}`);
 const moreTools=ui.match(/\(\["pan","text","shape","zone","highlighter","brush","arrow","marker","image","eraser"\] as Tool\[\]\)/);
 assert.ok(moreTools,"Missing secondary tools in the More panel");
 assert.match(ui,/setTool\(item\);setMoreToolsOpen\(false\)/,"More-panel tools must activate through the shared dynamic handler");
 for(const kind of ["route","draw","shape","zone","marker"]) assert.ok(ui.includes('kind: "' + kind + '"' ) || ui.includes('kind:"' + kind + '"' ) || ui.includes('kind==="' + kind + '"' ), "Missing object kind " + kind);
 assert.match(ui,/Tactical routes and zones/);
 assert.match(ui,/moveAnnotation/);
 assert.match(ui,/duplicateSelected/);
});

test("object placement never publishes shared focus or moves the sender camera",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const block=ui.slice(ui.indexOf("const addAnnotation"),ui.indexOf("const finishRoute"));
assert.doesNotMatch(block,/focusRegionForAnnotations|sharedFocusPublisherRef/,"Object placement must not publish or trigger automatic camera focus.");

 assert.doesNotMatch(block,/const nextOffset|setOffset\(nextOffset\)/,"Object placement must not jump the sender's local camera.");
 assert.match(ui,/Share focus on selection/);
 assert.match(ui,/Share view/);
});

test("Presenter assignment is a restricted server-side RPC and only host controls can grant or end",async()=>{
 const sql=await read("../supabase/migrations/20261210180000_strat_meet_controller_presenter_assignment.sql");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const ui=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(sql,/strat_meet_assign_presenter/);
 assert.match(sql,/meeting_controller_required/);
 assert.match(sql,/presenter_must_be_active_team_member/);
 assert.match(sql,/revoke all on function/);
 assert.match(sql,/grant execute on function/);
 assert.match(client,/assignStratMeetPresenter/);
 assert.match(ui,/Assign Presenter/);
 assert.match(ui,/session&&isController&&<button/,"End Meeting must be rendered only for an active controller.");
 assert.ok(ui.includes('className="strat-live-end-button"'),"End Meeting must use its dedicated control styling.");
 assert.ok(ui.includes("disabled={busy||pendingOperationCount>0||operationSyncBusyRef.current||!!queuedSnapshotRef.current}"),"End Meeting must be disabled while durable edits remain unsettled.");
 assert.ok(ui.includes("onClick={end}"),"End Meeting must invoke the end handler.");
});

test("Database snapshot validator accepts the new tactical object types without widening writer authority",async()=>{
 const sql=await read("../supabase/migrations/20261210183000_strat_meet_tactical_object_types.sql");
 assert.match(sql,/not in \('pin','player','text','route','draw','shape','zone','marker'\)/);
 assert.match(sql,/current_presenter_id<>auth.uid\(\)/);
 assert.match(sql,/presenter_lease_expires_at<now\(\)/);
 assert.match(sql,/pg_column_size\(p_snapshot\)>500000/);
});

test("Assigned players can heartbeat and commit while Owner/IGL retain meeting control",async()=>{
 const sql=await read("../supabase/migrations/20261210200000_strat_meet_assigned_presenter_authority.sql");
 assert.match(sql,/current_presenter_id=auth\.uid\(\)/);
 assert.match(sql,/team_members tm where tm\.team_id=s\.team_id and tm\.user_id=auth\.uid\(\) and tm\.status='active'/);
 assert.match(sql,/create or replace function public\.strat_meet_commit_board/);
 assert.match(sql,/create or replace function public\.strat_meet_commit_camera/);
});

test("Players can request Presenter access and only Owner/assigned IGL can resolve requests",async()=>{
 const sql=await read("../supabase/migrations/20261210203000_strat_meet_player_presenter_requests.sql");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const ui=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(sql,/strat_meet_request_presenter_access/);
 assert.match(sql,/strat_meet_resolve_presenter_request/);
 assert.match(sql,/meeting_controller_required/);
 assert.match(sql,/presenter_request_not_available/);
 assert.match(client,/requestStratMeetPresenterAccess/);
 assert.match(client,/resolveStratMeetPresenterRequest/);
 assert.match(ui,/Request to Present/);
 assert.match(ui,/Assign Presenter/);
 const controllerMigration=await read("../supabase/migrations/20261210210000_strat_meet_owner_igl_request_approval.sql");
 assert.match(controllerMigration,/strat_meet_handover_participant_read/);
 assert.match(controllerMigration,/s\.assigned_igl_id=\(select auth\.uid\(\)\)/);
 assert.doesNotMatch(controllerMigration,/v_request\.target_presenter_id<>auth\.uid\(\)/);
 assert.match(controllerMigration,/meeting_controller_required/);
 assert.doesNotMatch(client,/eq\("target_presenter_id",userId\)/);
});

test("Premium Strat Meet controls use custom vector iconography on desktop and Android",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 const liveCss=await read("../src/components/StratMeetLiveControls.css");
 for(const name of ["select","pan","pin","player","text","route","draw","shape","zone","highlighter","brush","arrow","marker","image","eraser"]){
  assert.ok(ui.includes(name + ': "'),"Missing vector path for "+name);
 }
 assert.match(ui,/function StratToolIcon/);
 assert.match(ui,/function StratBackGlyph/);
 assert.match(ui,/function StratMoreGlyph/);
 assert.match(ui,/StratBackGlyph \/>/);
 assert.match(ui,/StratToolIcon tool=\{item\}/);
 assert.doesNotMatch(ui,/item === "select" \? "↖"|item==="highlighter"\?"▰"/,"Placeholder Unicode tool glyphs must not remain in the controls");
 assert.match(css,/--strat-motion-panel/);
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
 assert.match(css,/\.strat-map-stage\s*\{[^}]*transition:\s*none\s*!important/s);
 assert.match(css,/\.strat-back-glyph/);
 assert.match(css,/\.strat-mobile-tools button/);
 assert.match(css,/\.strat-tool-rail button/);
 assert.match(liveCss,/@media \(prefers-reduced-motion: reduce\)/);
 assert.match(liveCss,/\.strat-live-actions button:focus-visible/);
});

test("Strat Meet responsive CSS has one canonical breakpoint layer and premium map-card focus",async()=>{
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 const ui=await read("../src/components/StratMeet.tsx");
 for(const query of [
  "@media (min-width:1201px)",
  "@media (min-width:761px) and (max-width:1200px)",
  "@media (min-width:701px) and (max-width:760px)",
  "@media (max-width:700px)",
  "@media (max-width:380px)",
  "@media (min-width:1101px)"
 ]){
  assert.equal(css.split(query).length-1,1,"Expected exactly one canonical rule for "+query);
 }
 assert.equal(css.split("@media (prefers-reduced-motion: reduce)").length-1,1,"Reduced-motion policy must be declared once");
 assert.match(css,/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?transition-duration: \.01ms !important;\s*\}\s*\.strat-map-card:hover/,"Reduced-motion selectors must be siblings, not nested inside the global motion rule.");
 assert.match(css,/\.strat-map-stage \{ transition: none !important; \}/);
 assert.doesNotMatch(css,/\.strat-icon-back::before/,"Legacy CSS back-arrow pseudo-element must be removed");
 assert.match(css,/\.strat-map-card:hover\s*\{[^}]*translateY\(-8px\) scale\(1\.014\)[\s\S]*?box-shadow:[^}]*rgba\(92,218,245,\.28\)/s);
 assert.match(css,/\.strat-map-card:hover \.strat-map-image-wrap img\s*\{[^}]*scale\(1\.035\)/s);
 assert.match(css,/\.strat-map-card:focus-visible/);
 assert.match(css,/\.strat-map-card:active/);
 assert.equal(css.split("\n").filter(line=>line.startsWith(".strat-map-image-wrap img {")).length,1,"Map image base styling should not be duplicated");
 assert.match(ui,/strat-icon-back"><StratBackGlyph \/><\/span>Maps/,"Workstation Back control must use the designed SVG glyph");
 assert.match(ui,/createPortal\([\s\S]*document\.body/,"Mobile tools must render in a body portal so workspace panels cannot intercept their hit targets.");
 assert.match(ui,/!\(liveMeetingActive && !canEditLiveBoard\)/,"Live viewers must not receive editor-only mobile tools.");
 assert.ok(css.includes("z-index:2147483646!important;") && css.includes("z-index:2147483647; inset:0"),"The body-portal dock must clear workspace stacking while confirmation dialogs remain above it.");
 assert.match(ui,/<svg className="strat-live-cursor-glyph"/,"Desktop live cursor must use the vector crosshair, not a font glyph.");

});

test("Priority 1 editor workflows wire layer selection, hit-testing, locked guards and conflict-safe collaborative undo/redo",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 assert.match(ui,/Select all objects in /);
 assert.match(ui,/findTopmostHit\(annotations\.filter/);
 assert.match(ui,/duplicateTacticalObjects\(annotations,ids/);
 assert.match(ui,/reconcileHistorySnapshot\(annotationsRef\.current/);
 assert.match(ui,/if\(selected\.locked&&!unlocking\)/);
 assert.match(ui,/item=>item\.locked/);
 assert.match(ui,/\{before:historyBefore,after:next\}/);
 assert.match(ui,/setSelectedIds\(ids\)/);
 assert.match(ui,/event\.shiftKey&&selectedIds\.includes\(id\)/);
 assert.match(engine,/export function duplicateTacticalObjects/);
 assert.match(engine,/export function reconcileHistorySnapshot/);
 assert.match(engine,/includeLocked=false/);
});


test("mobile focus coach mark records first-use presentation separately from completion or dismissal",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 const helper=await read("../src/lib/strat-meet/focus-marker.ts");
 assert.match(ui,/dismissFocusCoachMark\("completed"\)/);
 assert.match(ui,/dismissFocusCoachMark\("dismissed"\)/);
 assert.match(ui,/dismissFocusCoachMark\("presented"\)/);
 assert.match(ui,/focusCoachTimerRef\.current=window\.setTimeout/);
 assert.match(ui,/shouldShowStratMeetFocusCoach/);
 assert.match(ui,/getStratMeetFocusCoachStorageKey/);
 assert.match(ui,/matchMedia\("\(pointer: coarse\)"\)/);
 assert.match(ui,/if\(!shouldShowStratMeetFocusCoach\([\s\S]*?focusCoachShownKeyRef\.current===key\)\{\s*setFocusCoachMarkVisible\(false\);/,"ineligible or already-presented users must not retain a stale coach overlay");
 assert.doesNotMatch(ui,/localStorage\.setItem\(key,"1"\)/);
 assert.match(helper,/STRAT_MEET_FOCUS_LONG_PRESS_MS = 450/);
 assert.match(ui,/STRAT_MEET_FOCUS_LONG_PRESS_MS/);
 assert.doesNotMatch(ui,/\},450\);/);
 assert.match(ui,/Pinch becomes the sole owner of the board/);
 assert.match(ui,/cancelPointerGestures\(\);[\s\S]{0,900}pinchRef\.current=createStratMeetPinchBaseline/);
 assert.match(ui,/if\(event\.shiftKey\|\|multiSelectMode\)[\s\S]{0,300}cancelFocusPress\(\)/);
 assert.match(ui,/window\.addEventListener\("orientationchange"/);
 assert.match(css,/\.strat-focus-coach\{[^}]*pointer-events:none/);
 assert.match(css,/\.strat-focus-coach button\{[^}]*pointer-events:auto/);
 assert.match(css,/safe-area-inset-top/);
});


test("pinch pointer membership changes rebase the camera baseline without jumps",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const helper=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(helper,/createStratMeetPinchBaseline/);
 assert.match(helper,/Math\.max\(1,\s*Math\.hypot\(dx,\s*dy\)\)/);
 assert.match(helper,/centerX:\s*\(first\.x\s*\+\s*second\.x\)\s*\/\s*2/);
 assert.match(helper,/originX:\s*mapOrigin\.x/,"Pinch baselines must retain the actual untransformed map origin.");
 assert.match(ui,/base\.centerX-base\.originX-base\.offsetX/,"Pinch zoom must use the same real map coordinate origin as wheel zoom.");
 assert.match(ui,/getStratMeetMapLayoutCenter\(viewport,stage\)/,"Camera calculations must use the stage actual layout center, not assume the viewport center.");
 assert.match(ui,/base\.centerX-base\.originX-base\.offsetX/,"Pinch zoom must use the stable untransformed map origin.");
 const clear=ui.slice(ui.indexOf("const clearPointerTracking"),ui.indexOf("const cancelPointerGestures"));
 assert.match(clear,/pointersRef\.current\.delete\(pointerId\)/);
 assert.match(clear,/const remainingTouchPointers=\[\.\.\.pointersRef\.current\.entries\(\)\]\.filter\(\(\[,point\]\)=>point\.pointerType==="touch"\)/,"Pointer membership changes must be reconciled from the surviving touch-pointer set.");
 assert.match(clear,/createStratMeetPinchBaseline\(remainingTouchPointers\.map\(\(\[,point\]\)=>point\)/,"A surviving touch pair must receive a fresh centroid and distance baseline.");
 assert.match(clear,/remainingTouchPointers\.length===1/,"A pinch that drops to one touch must switch to a single-pointer pan baseline.");
 assert.match(clear,/panRef\.current=\{pointerId:remainingId,x:point\.x,y:point\.y,offsetX:camera\.offset\.x,offsetY:camera\.offset\.y\}/,"The surviving touch must continue from the current camera without a jump.");
 assert.match(ui,/cameraStateRef\.current=\{zoom:nextZoom,offset:nextOffset\}/,"Pinch state must be synchronously available before another pointer transition.");
 assert.match(ui,/cameraStateRef\.current=\{zoom:currentZoom,offset:nextOffset\}/,"Pan state must be synchronously available before another pointer transition.");
 assert.match(ui,/offsetX: camera\.offset\.x, offsetY: camera\.offset\.y/,"A new pan must start from the latest committed camera.");
 assert.match(ui,/const currentZoom=cameraStateRef\.current\.zoom/,"Pan movement must use the current zoom.");
 const up=ui.slice(ui.indexOf("onPointerUp={(event) => {"),ui.indexOf("onPointerCancel={(event) => {"));
 const cancel=ui.slice(ui.indexOf("onPointerCancel={(event) => {"),ui.indexOf("onLostPointerCapture={(event) => {"));
 const lost=ui.slice(ui.indexOf("onLostPointerCapture={(event) => {"),ui.indexOf("\n            >",ui.indexOf("onLostPointerCapture={(event) => {")));
 assert.match(up,/clearPointerTracking\(event\.pointerId\)/);
 assert.match(cancel,/clearPointerTracking\(event\.pointerId\)/);
 assert.match(lost,/clearPointerTracking\(event\.pointerId\)/);
});

test("viewport resize clamps the camera and tool changes cancel stale gestures",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const resize=ui.slice(ui.indexOf("const updateZoomLimit"),ui.indexOf("const observer ="));
 assert.match(resize,/const current=cameraStateRef\.current;[\s\S]{0,100}const nextZoom=Math\.min\(current\.zoom,nextLimit\)/);
 assert.match(resize,/cameraStateRef\.current=\{zoom:nextZoom,offset:nextOffset\}/);
 assert.match(resize,/current\.zoom<=1\.001\?getCenteredMapOffset\(nextZoom\):clampOffset\(current\.offset\.x,current\.offset\.y,nextZoom\)/,"Resize at fit zoom must re-center the map while preserving a zoomed camera.");
 assert.match(ui,/onLoad=\{\(\) => \{[\s\S]{0,500}current\.zoom<=1\.001\?getCenteredMapOffset\(nextZoom\):clampOffset\(current\.offset\.x,current\.offset\.y,nextZoom\)/,"Image load must center the fit camera and clamp a zoomed camera.");
 assert.match(ui,/const fitOffset=getCenteredMapOffset\(1\)/,"Fit and map resets must use the true centered stage offset.");
 assert.match(ui,/observer\?\.observe\(stage\);[\s\S]{0,100}observer\?\.observe\(viewportRef\.current\)/);
 assert.match(ui,/cancelPointerGestures\(\);\s*setContextMenu\(null\);\s*\},\[tool,map\?\.id,screen,canEditCanvas,liveSessionId,cancelPointerGestures\]\)/,"One canonical lifecycle effect must cancel gestures and close context menus on tool, map, session and permission transitions.");
});

test("desktop wheel and trackpad navigation pan only when the zoomed map can move",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(css,/\.strat-map-viewport\s*\{[^}]*place-items:\s*center/,"The map stage must use a stable centered viewport origin.");
 assert.match(css,/\.strat-map-stage\s*\{[^}]*transform-origin:\s*center center/,"Pan and zoom must share the stage's center transform origin.");
 assert.match(css,/\.strat-map-stage\s*\{[^}]*touch-action:\s*none/,"Touch gestures must be arbitrated by the board, not browser page zoom.");
 assert.match(css,/\.strat-map-stage\s*\{[^}]*transition:\s*none !important/,"Direct manipulation must not wait on CSS transform transitions.");
 const wheel=ui.slice(ui.indexOf("const handleBoardWheel"),ui.indexOf("const sortedMembers",ui.indexOf("const handleBoardWheel")));
 assert.match(ui,/addEventListener\("wheel",handleBoardWheel,\{passive:false\}\)/,"The board must use a native non-passive wheel listener so browser page zoom can be cancelled reliably.");
 assert.match(wheel,/if\(event\.ctrlKey\|\|event\.metaKey\)/,"Ctrl/Meta+wheel must remain centroid-based zoom.");
 assert.match(wheel,/const current=cameraStateRef\.current/,"Wheel handling must read the authoritative camera ref.");
 assert.match(wheel,/if\(current\.zoom<=1\.001\)return/,"At fit zoom, wheel must remain available for page scrolling.");
  assert.match(wheel,/normalizeStratMeetWheelDelta\(/,"Wheel handling must normalize browser delta modes through the shared camera utility.");
  assert.match(camera,/const unitX=deltaMode===1\?16:deltaMode===2\?Math\.max\(1,viewportWidth\):1/,"Horizontal page deltas must use viewport width.");
   assert.match(camera,/const unitY=deltaMode===1\?16:deltaMode===2\?Math\.max\(1,viewportHeight\):1/,"Vertical page deltas must use viewport height.");
  assert.match(camera,/Math\.max\(-240,Math\.min\(240,deltaY\)\)/,"A single wheel spike must be bounded before exponential zoom.");
 assert.match(wheel,/event\.shiftKey&&Math\.abs\(deltaX\)<\.5/,"Shift+wheel must support horizontal pan.");
 assert.match(wheel,/clampOffset\(current\.offset\.x-deltaX,current\.offset\.y-deltaY,current\.zoom\)/,"Trackpad pan must use the latest bounded camera offset.");
 assert.match(wheel,/if\(Math\.abs\(next\.x-current\.offset\.x\)<\.1&&Math\.abs\(next\.y-current\.offset\.y\)<\.1\)return/,"At map edges, native page scrolling must not be trapped.");
 assert.match(wheel,/cameraStateRef\.current=\{zoom:current\.zoom,offset:next\}/,"Wheel pan must synchronously update the camera ref.");
 assert.match(ui,/getStratMeetMapLayoutCenter\(viewport,stage\)/,"Camera calculations must use the stage actual layout center, not assume the viewport center.");
 assert.match(ui,/const mapX=\(focusX-layoutCenterX-current\.offset\.x\)\/current\.zoom/,"Pointer-anchored zoom must use the latest camera and stable layout origin.");
 assert.match(ui,/const centerDelta=getStratMeetMapCenterDelta\(viewport,stage\)/,"Map bounds must compensate for the real layout-center offset.");
 assert.match(ui,/x:clamp\(x,-maxX-centerDelta\.x,maxX-centerDelta\.x\)/,"Camera clamping must preserve the actual centered map bounds.");
 assert.match(ui,/base\.centerX-base\.originX-base\.offsetX/,"Pinch zoom must use the same stable untransformed map origin.");
 assert.match(ui,/const boundedZoom=clamp\(nextZoom,1,maxZoomRef\.current\)/,"Zoom must use the live zoom ceiling.");
});

test("desktop wheel zoom is opt-in and right-click opens an in-board context menu",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/if\(event\.ctrlKey\|\|event\.metaKey\)\{/);
 assert.match(ui,/onContextMenu=\{\(event\)=>\{/);
 assert.match(ui,/strat-board-context-menu/);
 assert.match(ui,/Add PLAN pin here/);
  assert.match(ui,/inputMode==="context"\)\{setContextMenu\(null\);return;\}/,"Right-click must be classified as context input, not pan.");
  assert.match(ui,/classifyStratMeetPointerInput\(\{pointerType:event\.pointerType,button:event\.button,spaceKey:spacePanRef\.current\}\)/);
  assert.match(await read("../src/lib/strat-meet/camera-gestures.ts"),/if \(input\.button === 2\) return "context"/);

  assert.match(ui,/onPointerDown=\{\(event\)\s*=>\s*\{\s*const isCanvasBackground/,"Pointer-down selection and context taps must not pause Follow Focus.");
  assert.match(ui,/if\(forcePan\|\|\(tool==="pan"&&event\.pointerType==="mouse"\)\)pauseSharedFollow/);
 assert.match(ui,/pointerInsideViewportRef\.current/,"Space-pan must work while the pointer is over the board without requiring an extra focus click.");
 assert.match(ui,/onPointerEnter=\{\(\)=>\{pointerInsideViewportRef\.current=true;\}\}/);
 assert.match(ui,/onPointerLeave=\{\(\)=>\{pointerInsideViewportRef\.current=false;\}\}/);
  assert.match(ui,/trackedPointer\?\.pointerType==="mouse"&&activePan\.buttonMask&&\(event\.buttons&activePan\.buttonMask\)===0/,"A mouse click released before pointermove must cancel its pan candidate.");
   assert.match(ui,/if\(!activePan\.moved&&Math\.hypot\(deltaX,deltaY\)<=3\)return/,"A press must cross the drag threshold before it can move the camera.");
   assert.match(ui,/activePan\.moved=true;\s*pauseSharedFollow\(\)/,"Follow Focus pauses only after an actual pan drag begins.");
  const pointerMoveHandler=ui.slice(ui.indexOf("onPointerMove={(event) => {"),ui.indexOf("onPointerUp={(event) => {"));
  assert.ok(pointerMoveHandler.indexOf("const activePan=panRef.current")<pointerMoveHandler.indexOf("const box=selectionBoxRef.current")&&pointerMoveHandler.indexOf("const activePan=panRef.current")<pointerMoveHandler.indexOf("drawPointerRef.current"),"Camera pan ownership must run before selection, drawing and object handlers.");
  assert.match(ui,/const activeTouchEntries=\[\.\.\.pointersRef\.current\.entries\(\)\]\.filter\(\(\[,point\]\)=>point\.pointerType==="touch"\);[\s\S]{0,1200}if \(event\.pointerType==="touch" && activeTouchEntries\.length >= 2\) \{[\s\S]{0,900}cancelPointerGestures\(\)[\s\S]{0,1200}pinchRef\.current=createStratMeetPinchBaseline/,"Pinch must become exclusive and rebase after rolling back any conflicting one-pointer gesture.");
  assert.match(ui,/for\(const \[pointerId,point\] of activeTouchEntries\)[\s\S]{0,260}const points=pinchPointers\.map/,"A third active touch must remain tracked so the surviving pair can rebase when one finger leaves.");
  assert.match(ui,/if\(event\.pointerType==="mouse"\)\{[\s\S]{0,1000}stalePointer\.pointerType!=="mouse"/,"A fresh mouse gesture must retire stale mouse pointer membership before pinch classification.");
  assert.match(ui,/onPointerOut=\{\(event\)=>\{[\s\S]{0,1000}cancelPointerGestures\(\)/,"An uncaptured pointer leaving the board must invalidate stale gesture state.");
  assert.match(ui,/if\(event\.key==="Escape"&&viewportActive\)\{event\.preventDefault\(\);cancelPointerGestures\(\)/,"Escape must cancel an active gesture whenever the pointer or focus is inside the viewport.");
  const blur=ui.slice(ui.indexOf("const cancelOnBlur"),ui.indexOf('window.addEventListener("blur",cancelOnBlur)'));
  assert.match(blur,/cancelPointerGestures\(\)/,"Stable window-blur listener must use the shared pointer cancellation path.");
  assert.match(ui,/const cancelWhenHidden=\(\)=>\{if\(document\.visibilityState!=="visible"\)\{pointerInsideViewportRef\.current=false;cancelPointerGestures\(\);\}\}/,"A hidden tab must invalidate pointer and Space-pan state.");
  assert.match(ui,/useEffect\(\(\)=>\{\s*const cancelOnBlur=\(\)=>\{pointerInsideViewportRef\.current=false;cancelPointerGestures\(\);\};[\s\S]{0,450}window\.addEventListener\("blur",cancelOnBlur\);[\s\S]{0,250}\},\[cancelPointerGestures\]\)/,"Lifecycle listeners must remain stable across annotation and selection rerenders.");
  assert.match(ui,/const clearPointerTracking=\(pointerId:number\)=>\{\s*pointersRef\.current\.delete\(pointerId\);\s*gestureEpochByPointerRef\.current\.delete\(pointerId\);/,"Pointer exit, cancellation and completion must clear both pointer and gesture-epoch ownership.");
  const cancellation=ui.slice(ui.indexOf("const cancelPointerGestures"),ui.indexOf("const stageRef"));
  const focusCancellation=ui.slice(ui.indexOf("const cancelFocusPress"),ui.indexOf("const publishFocusMarker"));
  assert.match(focusCancellation,/focusPressTimerRef\.current!==undefined/);
  assert.match(focusCancellation,/focusPressStartRef\.current=null/);
  for(const token of ["cancelFocusPress","selectionBoxRef","vertexDragRef","eraserPointerRef","dragRef.current=null"])assert.ok(cancellation.includes(token),"Shared pointer cancellation must clear "+token);
  const lostStart=ui.indexOf("onLostPointerCapture={(event)");
  const lostEnd=ui.indexOf(String.fromCharCode(10)+"              }}",lostStart);
  const lost=ui.slice(lostStart,lostEnd);
  assert.match(lost,/cancelAnnotationGesture\(event\.pointerId\)/,"Lost pointer capture must abort and roll back the active object drag.");
  assert.doesNotMatch(lost,/endAnnotationDrag\(event\.pointerId\)/,"Lost pointer capture must never commit an interrupted object drag.");
  assert.match(ui,/onPointerCancel=\{\(event\) => \{\s*gestureEpochByPointerRef\.current\.delete\(event\.pointerId\);\s*cancelAnnotationGesture\(event\.pointerId\)/,"Pointer cancellation must abort the active annotation preview.");
  assert.match(ui,/onLostPointerCapture=\{\(event\) => \{\s*gestureEpochByPointerRef\.current\.delete\(event\.pointerId\);\s*cancelAnnotationGesture\(event\.pointerId\)/,"Lost capture must abort the active annotation preview.");
  assert.match(cancellation,/spacePanRef\.current=false/,"Global focus/visibility cancellation must clear a potentially stale Space modifier.");
  const cancelledAnnotation=ui.slice(ui.indexOf("const cancelAnnotationGesture"),ui.indexOf("useEffect(()=>{",ui.indexOf("const cancelAnnotationGesture")));
  assert.match(cancelledAnnotation,/annotationsRef\.current=before;\s*setAnnotations\(before\)/,"Cancelled annotation gestures must restore the pre-gesture snapshot.");
  assert.match(cancelledAnnotation,/if\(last\?\.before===before\)undoStackRef\.current\.pop\(\)/,"Cancelled annotation gestures must remove their uncommitted undo entry.");
});

test("shared viewport focus reports the visible map intersection and keeps manual navigation paused",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const viewport=ui.slice(ui.indexOf("const getNormalizedViewport"),ui.indexOf("const applySharedFocus"));
 assert.match(viewport,/Math\.max\(map\.left,view\.left\)/);
 assert.match(viewport,/Math\.min\(map\.right,view\.right\)/);
 assert.match(viewport,/Math\.max\(map\.top,view\.top\)/);
 assert.match(viewport,/Math\.min\(map\.bottom,view\.bottom\)/);
 assert.match(viewport,/if\(right<=left\|\|bottom<=top\)return null/);
 assert.match(viewport,/\(right-left\)\/map\.width/);
 assert.match(viewport,/\(bottom-top\)\/map\.height/);
 const follow=ui.slice(ui.indexOf("const applySharedFocus"),ui.indexOf("const selected = annotations"));
 assert.match(follow,/setSharedFocus\(region\);[\s\S]*if\(followPausedRef\.current&&!force\)return/);
 assert.match(follow,/setFollowPaused\(true\);followTargetRef\.current=null/);
 assert.match(ui,/applySharedFocus\(sharedFocus,"settled-camera",true\)/);
 assert.match(ui,/if\(region&&!followPausedRef\.current\)applySharedFocusRef\.current\(region,"settled-camera"\)/);
  const zoomAt=ui.slice(ui.indexOf("const zoomAt"),ui.indexOf("const sortedMembers"));
  assert.match(zoomAt,/pauseSharedFollow\(\)/,"Manual wheel zoom must pause local Follow Focus.");
  assert.match(ui,/getStratMeetWheelZoomFactor\(normalized\.y\)/,"Ctrl/Meta wheel zoom must use normalized, bounded deltas.");
  assert.match(await read("../src/lib/strat-meet/camera-gestures.ts"),/Math\.exp\(-Math\.max\(-240,Math\.min\(240,deltaY\)\)\*0\.0015\)/);
 assert.match(ui,/if\(forcePan\|\|\(tool==="pan"&&event\.pointerType==="mouse"\)\)pauseSharedFollow\(\)/);
 assert.match(ui,/trackedPointer\?\.pointerType==="mouse"&&activePan\.buttonMask&&\(event\.buttons&activePan\.buttonMask\)===0/);
  assert.match(ui,/if\(!activePan\.moved&&Math\.hypot\(deltaX,deltaY\)<=3\)return/);
  assert.match(ui,/activePan\.moved=true;\s*pauseSharedFollow\(\)/);
assert.match(live,/event\.event_type==="preview"&&event\.intent==="settled-camera"&&Number\.isSafeInteger\(event\.focus_sequence_number\)/,"Only an explicit, committed Share Focus event may reach the follower camera.");
 assert.match(live,/lastRemoteFocusSequenceRef\.current/);
});
test("shared viewport focus uses normalized map coordinates, bounded ephemeral previews and settled persistence",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const sql=await read("../supabase/migrations/20261211140000_strat_meet_normalized_shared_focus.sql");
 const metrics=await read("../src/lib/strat-meet/performance.ts");
 assert.match(ui,/getNormalizedViewport=useCallback/);
 assert.match(ui,/applySharedFocus=useCallback/);
 assert.match(ui,/focusCameraForRegion\(region,dimensions,maxZoomRef\.current\)/);
 assert.match(ui,/maxZoomRef\.current=maxZoom/);
 assert.match(ui,/focusCameraForRegion\(nextTarget\.region,activeDimensions,maxZoomRef\.current\)/);
 assert.match(ui,/getFocusOffset\(target,dimensions\)/);
 assert.match(ui,/interpolateFocusCamera\(current,targetCamera,delta,smoothingMs\)/);
 assert.match(ui,/getFocusOffset\(next,activeDimensions\)/);
 assert.match(ui,/activeStage\.offsetWidth/);
 assert.match(ui,/activeViewport\.clientWidth/);
 assert.match(ui,/requestAnimationFrame\(animate\)/);
 assert.match(ui,/Resume Follow/);
 assert.match(ui,/pauseSharedFollow/);
 assert.match(ui,/prefers-reduced-motion: reduce/);
 assert.match(ui,/focusRegionForAnnotations/);
 assert.match(ui,/Share focus on selection/);
 assert.match(ui,/Share view/);
 assert.match(ui,/onRegisterSharedFocusPublisher/);
 assert.doesNotMatch(ui,/Pin-only focus behavior/,"Placing a pin must not jump the sender's own camera.");
 assert.match(live,/onRegisterSharedFocusPublisher/);
 assert.match(live,/queueFocusCommit/);
 assert.match(live,/focus_sequence_conflict/);
 assert.match(live,/lastRemoteFocusSequenceRef/);
 assert.match(ui,/const \[followPaused,setFollowPaused\]=useState\(true\)/,"Follow Focus must default to paused.");
 assert.match(live,/const persistedFocusAt=Date\.parse\(metadata\.focus_state\?\.sent_at\?\?""\)/,"Reconnect must seed stale-preview rejection from the durable focus checkpoint.");
 assert.match(live,/lastRemoteFocusSequenceRef\.current=Math\.max\(lastRemoteFocusSequenceRef\.current,Number\(metadata\.focus_sequence_number\)\|\|0\)/);
 assert.match(live,/lastRemoteFocusAtRef\.current=Math\.max\(lastRemoteFocusAtRef\.current,persistedFocusAt\)/,"A reconnect sync must never lower the stale-preview watermark.");
 assert.match(live,/acceptStratMeetSharedFocusPreview\(event,lastRemoteFocusAtRef\.current,lastRemoteFocusSequenceRef\.current\)/,"Settled focus events must be ordered by their own focus sequence, not board operations.");
 assert.match(live,/focus_sequence_number:Number\(acceptedState\.focus_sequence_number\)\|\|nextSequence/);
 const focusPayload=live.indexOf("const focus:StratMeetFocusState={actor_id:pending.actorId,intent:\"settled-camera\",region:pending.region,sent_at:new Date().toISOString()}");
 const retryLoop=live.indexOf("for(let attempt=0;attempt<4&&!acceptedState;attempt++)");
 const commitCall=live.indexOf("commitStratMeetFocus(pending.client,pending.sessionId,focus,nextSequence)");
 assert.ok(focusPayload>=0&&retryLoop>focusPayload&&commitCall>retryLoop,"One stable timestamped focus payload must be reused across retries so a committed-but-timed-out RPC is idempotent.");
 assert.match(client,/focus_sequence_number\?:number/);
 assert.match(live,/for\(let attempt=0;attempt<4&&!acceptedState;attempt\+\+\)/);
 assert.match(live,/samePayload/);
 assert.match(live,/commitStratMeetFocus/);
assert.doesNotMatch(live,/intent:"gesture"/,"Automatic gesture-follow previews are disabled.");
 assert.match(live,/intent:"settled-camera"/,"Explicit Share Focus remains available.");
assert.doesNotMatch(live,/intent:"gesture"/,"Automatic gesture-follow previews are disabled.");
 assert.match(live,/focusPreviewTimerRef\.current===undefined/);
 assert.match(live,/latestFocusPreviewRef\.current/);
 assert.match(live,/publishEphemeralRef\.current/);
 assert.match(live,/},60\);/);
 assert.match(live,/},300\);/);
 assert.match(live,/lastPreviewPublishRef\.current<\(adaptiveRateRef\.current\?\.snapshot\(\)\.intervalMs\?\?50\)/);
 assert.match(live,/draft\.intent!=="settled-camera"&&now-lastPreviewPublishRef\.current<\(adaptiveRateRef\.current\?\.snapshot\(\)\.intervalMs\?\?50\)/,"Final settled focus commits must not be dropped by the adaptive transient preview throttle.");
 assert.match(live,/lastObjectPreviewPublishRef\.current<\(adaptiveRateRef\.current\?\.snapshot\(\)\.intervalMs\?\?50\)/,"Object previews must use adaptive network pacing.");
assert.doesNotMatch(live,/lastCameraForFocusRef|metadata\.camera[\s\S]{0,240}?onCameraChange/,"Reconnect must not restore another participant's camera.");
 assert.match(live,/shared_focus_preview_broadcasts/);
 assert.match(live,/shared_focus_preview_rate_drops/);
 assert.match(live,/shared_focus_preview_coalesced/);
 assert.match(live,/shared_focus_preview_stale_drops/);
 assert.match(live,/shared_focus_durable_commits/);
 assert.match(live,/shared_focus_sequence_conflicts/);
 assert.match(live,/shared_focus_checkpoint_restores/);
 assert.match(live,/shared_focus_input_to_preview_ms/);
 assert.match(live,/shared_focus_presenter_to_follower_ms/);
 assert.match(live,/shared_focus_receive_to_frame_ms/);
 assert.match(live,/shared_focus_commit_rpc_ms/);
 assert.match(metrics,/shared_focus_preview_received/);
 assert.match(metrics,/shared_focus_durable_commits/);
 assert.doesNotMatch(live,/commitStratMeetCamera\(/);
 assert.match(client,/focus_state,focus_sequence_number/);
 assert.match(client,/board_preview/);
 assert.match(sql,/focus_region_out_of_range/);
 assert.match(sql,/focus_publish_not_authorized/);
 assert.match(sql,/not public\.strat_meet_can_edit_board\(p_session_id\)/,"Shared focus authorization must use the same Owner/IGL/Tool Access grant as board edits.");
 assert.match(sql,/v_state\.focus_state=p_focus/,"Only exact same-payload focus retries may be idempotent.");
 const db=await read("../scripts/verify-strat-meet-phase-two-db.sql");
 assert.match(db,/An explicitly granted active player may publish normalized shared focus/,"The database fixture must exercise durable focus publishing for an explicitly granted editor.");
 assert.match(db,/exact shared-focus retry was not idempotent/);
 assert.match(db,/stale client cursor did not receive the next server focus sequence/,"A different focus payload with a stale client cursor must be accepted and assigned the next server sequence.");
});

test("PNG export validates dimensions, MIME and non-zero bytes before handoff and offers compressed fallback",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/outputCanvas\.toBlob\(resolve,"image\/png"\)/);
 assert.match(ui,/outputBlob\.size<=0/);
 assert.match(ui,/outputBlob\.type!=="image\/png"/);
 assert.match(ui,/createImageBitmap\(outputBlob\)/);
 assert.match(ui,/useCompressed\?Math\.min\(1,1024/);
 assert.match(ui,/error\.name==="AbortError"/);
 assert.match(ui,/Sharing was cancelled/);
 assert.match(ui,/Export handoff started/);
 const exportStart=ui.indexOf("const runTacticalExport");
 const exportEnd=ui.indexOf("  useEffect(() => {",exportStart);
 assert.ok(exportStart>=0&&exportEnd>exportStart,"The export callback boundary must be identifiable before checking shared-image behavior.");
 const exportBlock=ui.slice(exportStart,exportEnd);
 assert.match(exportBlock,/item\.asset_path\?snapshotImageAssetUrls\[item\.asset_path\]/,"Shared images must resolve from the captured private asset URL cache before requesting a fresh signed URL.");
 assert.match(exportBlock,/createSignedUrl\(item\.asset_path,86400\)/);
 assert.match(exportBlock,/await image\.decode\(\)/,"Export must wait for signed image decoding before drawing.");
 assert.match(exportBlock,/An image on this board has no usable source/);
 assert.match(exportBlock,/A board image could not be decoded for export/);
 assert.match(exportBlock,/context\.drawImage\(image/);
});

test("shared Clear is Owner-only, generation-checked and queues exact scoped asset cleanup",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const clearCore=await read("../supabase/migrations/20261213110000_strat_meet_shared_atomic_clear_core.sql");
 const handoff=await read("../supabase/migrations/20261213010000_strat_meet_export_confirmed_clear_and_cleanup_retention.sql");
 const queue=await read("../supabase/migrations/20261211170000_strat_meet_atomic_clear_outbox.sql");
 const retry=await read("../supabase/migrations/20261213050000_strat_meet_cleanup_retry_history.sql");
 const worker=await read("../supabase/functions/strat-meet-storage-cleanup/index.ts");
 assert.match(ui,/liveMeetingActive\?"Clear Board"/);
  assert.match(ui,/current=>current\.filter\(item=>!isStratMeetBoardObject\(item\)\)/,"Clear must remove every visible board object, including locked and hidden-layer items.");
  assert.doesNotMatch(ui,/current\.filter\(\(item\) => item\.locked\)/,"Clear must not preserve locked tactical objects.");
  assert.match(ui,/setZoom\(1\);setOffset\(\{x:0,y:0\}\)/,"Clear returns the view to the original fitted map.");
  assert.match(ui,/tool==="select"&&selected && <div className="strat-selected-editor">/,"Object inspector is visible only while Select is active.");
  assert.match(ui,/annotations\.some\(isStratMeetBoardObject\)&&legendItems\.some\(item=>item\.visible\)/,"An empty map must not leave the tactical legend overlay behind.");
  assert.match(ui,/tool==="draw"\?"Pen"/,"The draw tool is presented as Pen in its settings panel.");
  assert.doesNotMatch(ui,/type="color"/,"Tool color controls must use the consistent custom picker.");
  const picker=await read("../src/components/StratMeetColorPicker.tsx");
  assert.match(picker,/hsvToHex/);
  assert.match(picker,/Color saturation and brightness/);
  assert.match(picker,/HEX color code/);
  assert.match(picker,/setPointerCapture/);
 assert.match(live,/Only the Team Owner can manage the shared-board export and clear lifecycle/);
 assert.match(live,/const clearSharedBoard=useCallback/);
 assert.match(client,/strat_meet_clear_board/);
 assert.match(live,/strat_meet_confirm_export_and_clear_board/,"The owner-confirmed clear RPC belongs to the live-control handoff coordinator.");
 assert.match(live,/strat_meet_register_export_handoff/);
 assert.match(live,/p_expected_operation_sequence:action\.expectedOperationSequence/);
 assert.match(clearCore,/strat_meet_clear_board_core/);
 assert.match(clearCore,/board_generation_conflict/);
 assert.match(clearCore,/strat_meet_storage_cleanup_outbox/);
 assert.match(queue,/for update skip locked/i);
 assert.match(queue,/attempts\s*<\s*8/);
 assert.match(handoff,/strat_meet_export_handoffs/);
 assert.match(retry,/recovery_cycles>=3/);
 assert.match(worker,/x-strat-meet-cleanup-secret/);
 assert.match(worker,/admin\.storage\.from\("strat-meet-assets"\)\.remove\(\[item\.object_path\]\)/);
 assert.match(worker,/item\.object_path\.startsWith\("strat-meet\/"\+item\.session_id\+"\/"\)/,"Cleanup must reject paths outside the exact session keyspace.");
});

test("authorized editor focus previews drive follower framing without self-follow or stale replay",async()=>{
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const ui=await read("../src/components/StratMeet.tsx");
 const policy=await read("../supabase/migrations/20261211130000_strat_meet_multi_editor_tool_access.sql");
 assert.match(live,/event\.actor_id!==userId&&event\.session_id===session\?\.id/);
 assert.doesNotMatch(live,/event\.actor_id===session\?\.current_presenter_id/);
 assert.match(live,/event\.actor_id===userId\|\|event\.session_id!==sessionId/);
 assert.match(live,/acceptStratMeetSharedFocusPreview\(event,lastRemoteFocusAtRef\.current,lastRemoteFocusSequenceRef\.current\)/);
assert.match(live,/onFollowFocus\(accepted\.region,"settled-camera"\)/,"Only explicit settled Share Focus may be followed.");
 assert.match(live,/metadata\.focus_state\?\.actor_id!==userId/);
 assert.match(policy,/board_preview/);
 assert.match(policy,/public\.strat_meet_can_edit_board/);
 assert.match(ui,/const applySharedFocus=useCallback/);
 assert.match(ui,/if\(followPausedRef\.current&&!force\)return/);
 assert.match(ui,/cancelAnimationFrame\(followAnimationRef\.current\)/);
 assert.match(ui,/focusCameraForRegion\(region,dimensions,maxZoomRef\.current\)/,"Every follower must fit the normalized map-space region to its own viewport.");
 assert.match(ui,/followTargetRef\.current=\{region,intent:intent\?\?"settled-camera"\}/);
 assert.match(ui,/if\(followAnimationRef\.current!==undefined\)return/,"New preview targets must reuse the active camera animation loop.");
 assert.match(ui,/const smoothingMs=nextTarget\.intent==="gesture"\?34:72/);
 assert.match(ui,/focusCameraForRegion\(nextTarget\.region,activeDimensions,maxZoomRef\.current\)/,"Viewport resize must recompute the target fit on the current device.");
 assert.match(ui,/interpolateFocusCamera\(current,targetCamera,delta,smoothingMs\)/,"Follower motion must interpolate map-space focal position and logarithmic zoom.");
 assert.match(ui,/getFocusOffset\(next,activeDimensions\)/);
 assert.match(ui,/followMapCenterRef\.current=next\.center/);
assert.match(ui,/followPausedRef\.current=true;setFollowPaused\(true\);setSharedFocus\(null\)/,"Follow Focus must start paused for every map and meeting session.");
 assert.match(ui,/const refreshGeometry=\(\)=>\{[\s\S]{0,2200}if\(region&&!followPausedRef\.current\)applySharedFocusRef\.current\(region,"settled-camera"\)/,"A viewport or stage geometry change must refit the latest shared focus only while Follow Focus remains active.");
 assert.match(ui,/new ResizeObserver\(refreshGeometry\)/,"Element size changes must use the same geometry refresh path.");
 assert.match(ui,/window\.addEventListener\("resize",refreshGeometry\)/,"Viewport bounding-box changes must also refresh camera geometry.");
 assert.match(ui,/window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
 assert.match(ui,/const animate=\(now:number\)=>\{[\s\S]{0,900}if\(window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\)/,"A live OS motion-preference change must stop an active camera interpolation.");
 assert.match(ui,/followMapCenterRef\.current=target\.center/);
});
test("deleting a layer safely reassigns its objects through the durable annotation operation path",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const deleteLayer=\(layer:string\)/);
 assert.match(ui,/layer==="Objects"/);
 assert.match(ui,/layer:"Objects"/);
 assert.match(ui,/commitAnnotations\(items=>items\.map/);
 assert.ok(ui.includes('aria-label={"Delete "+layer+" and reassign its objects"}'));
});

test("selected objects expose pointer-captured resize and rotation handles backed by annotation geometry",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/annotationTransformHandlePoints/);
  assert.match(ui,/const TRANSFORMABLE_ANNOTATION_KINDS = new Set<AnnotationKind>\(\["pin","player","text","route","draw","shape","zone","marker","image"\]\)/,"Every durable board object family must expose whole-object resize/rotation handles.");
  assert.match(ui,/start.kind==="text"\|\|start.kind==="image"\|\|start.kind==="pin"\|\|start.kind==="player"\|\|start.kind==="marker"/,"Point markers, player markers, text and images must resize through their visual size property.");
  assert.match(ui,/start.kind==="route"\|\|start.kind==="draw"[\s\S]{0,500}segmentStyles:start.segmentStyles.map/,"Route and stroke transforms must scale segment widths as well as normalized points.");
  assert.match(ui,/strokeWidth=\{44\} vectorEffect="non-scaling-stroke" pointerEvents="stroke" aria-label="Resize selected object"/,"Resize hit targets must be finger-sized on touch screens.");
  assert.match(ui,/const annotationStageBounds=\(item:Annotation,stage:HTMLElement\|null\)/,"Transform handles must use measured rendered bounds for text and images, not estimated point radii.");
  assert.match(ui,/data-strat-annotation-id=\{item\.id\}/,"Rendered SVG and HTML annotations must expose stable IDs for measured hit geometry.");
  assert.match(ui,/annotationTransformHandlePoints\(selectedTransformItems\[0\],stageRef\.current\)/,"Single-object handles must be positioned outside the actual rendered object bounds.");
  assert.match(ui,/selectedTransformItems\.length===selectedIds\.length&&selectedTransformItems\.every\(canTransformAnnotation\)/,"Mixed selections of supported durable board objects must expose group transform hit targets.");
 assert.match(ui,/selectedTransformHandles&&/);
 assert.match(ui,/strat-transform-resize-handle/);
 assert.match(ui,/strat-transform-rotate-handle/);
 assert.match(ui,/beginTransformGesture\("resize",event\)/);
 assert.match(ui,/beginTransformGesture\("rotate",event\)/);
 assert.match(ui,/transformDragRef\.current=\{pointerId:event\.pointerId,mode,before:annotationsRef\.current,startItems,pivot,startDistance/);
 assert.match(ui,/transformDrag\.mode==="rotate"/);
 assert.match(ui,/transformDrag\.mode==="resize"/);
  assert.match(ui,/start\.kind==="text"\|\|start\.kind==="image"\|\|start\.kind==="pin"[\s\S]{0,320}Intrinsic image dimensions remain untouched[\s\S]{0,240}size:clamp\(\(start\.size\?\?1\)\*factor/,"Text and image transforms must scale through their wrapper size without mutating intrinsic crop/aspect dimensions.");
 assert.match(ui,/const transformed=\[\.\.\.nextById\.values\(\)\]/);
 assert.match(ui,/item\.shape==="polygon"&&item\.points&&!validatePolygonGeometry\(item\.points\)\.valid/);
 assert.match(ui,/if\(transformDragRef\.current\?\.pointerId===event\.pointerId\)/);
 assert.match(css,/\.strat-transform-handle-layer/);
 assert.match(css,/\.strat-transform-handle\{[^}]*pointer-events:all/,"Visible transform glyphs must remain directly interactive when a browser does not hit the transparent stroke overlay.");
 assert.match(ui,/className="strat-transform-hit-target"[\s\S]{0,300}pointerEvents="stroke"/,"Dedicated transparent hit targets must accept pointer input outside the visible glyph.");
  assert.match(ui,/strat-transform-resize-handle"[\s\S]{0,180}pointerEvents="all" onPointerDown=\{event=>beginTransformGesture\("resize",event\)\}/,"The visible resize glyph must also start the same resize gesture.");
  assert.match(ui,/strat-transform-rotate-handle"[\s\S]{0,180}pointerEvents="all" onPointerDown=\{event=>beginTransformGesture\("rotate",event\)\}/,"The visible rotation glyph must also start the same rotation gesture.");
 assert.match(css,/\.strat-transform-resize-handle/);
 assert.match(css,/\.strat-transform-rotate-handle/);
});

test("touch pointerleave does not cancel a surviving multi-touch pinch",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/onPointerLeave=\{\(event\)=>\{[\s\S]{0,500}event\.pointerType==="mouse"&&!event\.currentTarget\.hasPointerCapture/,"Only uncaptured mouse leave may invalidate the gesture; touch pointerleave after release must preserve remaining touch IDs for pinch rebasing.");
 assert.match(ui,/onLostPointerCapture=\{\(event\)\s*=>\s*\{[\s\S]{0,1600}clearPointerTracking\(event\.pointerId\)/,"Touch membership changes must rebase through lost-pointer-capture cleanup.");
});
test("map resize and image load share the same stale-pointer cancellation path",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const cancelPointerGestures=useCallback\(\(\)=>/);
 assert.match(ui,/onLoad=\{\(\) => \{[\s\S]{0,100}cancelPointerGestures\(\);setMapImageReady/);
 assert.match(ui,/const refreshGeometry=\(\)=>\{[\s\S]{0,1000}if\(geometryChanged\)\{\s*cancelPointerGestures\(\)/,"Element geometry changes must cancel active gestures through the existing shared resize path.");
  assert.match(ui,/const observer=new ResizeObserver\(refreshGeometry\)/);
  assert.match(ui,/observer\.observe\(viewport\);if\(stage\)observer\.observe\(stage\)/);
  assert.match(ui,/const nextOffset=clampOffset\(current\.offset\.x,current\.offset\.y,nextZoom\)/,"Resize must use the same zoom-aware bounds as pan and wheel input.");
 assert.match(ui,/const cancelOnBlur=\(\)=>\{pointerInsideViewportRef\.current=false;cancelPointerGestures\(\);\}/,"The stable blur listener must invalidate pointer ownership without being reinstalled on every annotation render.");
});

test("tool, map and permission transitions invalidate captured pointer sequences",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const gestureEpochRef=useRef\(0\)/);
 assert.match(ui,/gestureEpochByPointerRef\.current\.set\(event\.pointerId,gestureEpochRef\.current\)/);
 assert.match(ui,/onPointerLeave=\{\(event\)=>\{[\s\S]{0,400}hasPointerCapture\(event\.pointerId\)[\s\S]{0,160}cancelPointerGestures\(\)/,"An uncaptured pointer leaving the board must not leave a stale gesture active.");
 assert.match(ui,/gestureEpoch!==undefined&&gestureEpoch!==gestureEpochRef\.current/);
 assert.match(ui,/gestureEpochRef\.current\+=1/);
 assert.match(ui,/\},\[tool,map\?\.id,screen,canEditCanvas,liveSessionId,cancelPointerGestures\]\)/);
  assert.match(ui,/setLiveSessionId\(sessionId\)/,"A replacement live meeting session must invalidate the old gesture epoch.");
  assert.match(ui,/localStorage\.setItem\(draftKey\(teamId,userId,map\.id\),JSON\.stringify\(\{annotations:cancelledBefore/,"Unmount must restore a safe pre-gesture local draft snapshot.");
 assert.match(ui,/gestureEpochByPointerRef\.current\.delete\(event\.pointerId\)/);
});

test("forced mouse pan is allowed to bubble from SVG and HTML board objects to the stage",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/if \(!isCanvasBackground && !forcePan\) return/);
 assert.match(ui,/event\.button!==0\|\|spacePanRef\.current\)\)return;event\.stopPropagation\(\)/);
 assert.match(ui,/event\.button !== 0 \|\| spacePanRef\.current\)\) return/);
});

test("SVG route waypoint handles are selectable-only and retain pointer-capture cleanup",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/item\.kind==="route"&&tool==="select"&&selectedId===item\.id/);
 assert.match(ui,/item\.shape==="polygon"&&tool==="select"&&selectedId===item\.id/);
 assert.match(ui,/className="strat-polygon-vertex-hit"[^>]*pointerEvents="stroke"/);
 assert.match(ui,/className="strat-polygon-vertex"[^>]*pointerEvents="none"/);
 assert.match(ui,/if\(\(event\.pointerType==="mouse"&&\(event\.button!==0\|\|spacePanRef\.current\)\)\|\|tool!=="select"\|\|!canEditCanvas\|\|item\.locked\)return/);
 assert.match(ui,/event\.currentTarget\.setPointerCapture\(event\.pointerId\)/);
 assert.equal((ui.match(/setBoardGestureActive\(true\);vertexDragRef\.current=/g)||[]).length,2,"route and polygon vertex drags must each enter gesture mode exactly once");
 assert.match(ui,/vertexDragRef\.current\?\.pointerId===event\.pointerId\)\{vertexDragRef\.current=null;setBoardGestureActive\(false\);/);
 assert.match(ui,/if\(vertexDragRef\.current\?\.pointerId===event\.pointerId\)\{vertexDragRef\.current=null;setBoardGestureActive\(false\);clearPointerTracking\(event\.pointerId\);return;\}/);
});

test("routes expose draggable waypoint handles, midpoint insertion, split and join actions",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/strat-route-waypoint/);
 assert.match(ui,/vertexDragRef\.current=\{pointerId:event\.pointerId,objectId:item\.id,vertexIndex:index/);
 assert.match(ui,/const next=points\[best\+1\]/);
 assert.match(ui,/Split route/);
 assert.match(ui,/Join routes/);
 assert.match(ui,/Move the closest route endpoints nearer before joining/);
 assert.match(css,/\.strat-route-waypoint-hit,\.strat-polygon-vertex-hit/);
 assert.match(css,/touch-action:none/);
});

test("rectangle and lasso selection intersect full rotated object geometry, not only object anchors",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const annotationSelectionOutline=\(item:Annotation\)/);
 assert.match(ui,/const annotationIntersectsSelection=\(item:Annotation,selection/);
 assert.match(ui,/selectionSegmentsIntersect/);
 assert.match(ui,/item\.rotation\?\?0/);
 assert.match(ui,/const selectionPolygon=box\.mode==="lasso"\?box\.points/);
 assert.match(ui,/annotationIntersectsSelection\(item,selectionPolygon\)/);
});

test("selected SVG routes expose pointer-enabled draggable waypoint handles",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/item\.kind==="route"\s*\? <>{\(item\.points\?\?\[\]\)\.slice\(1\)/);
 assert.match(ui,/item\.kind==="route"&&tool==="select"&&selectedId===item\.id&&!item\.locked&&canEditCanvas/);
 assert.match(ui,/className="strat-route-waypoint-hit"/);
 assert.match(ui,/pointerEvents="stroke"/);
 assert.match(ui,/className="strat-route-waypoint"[^>]*pointerEvents="none"/);
 assert.match(ui,/vertexDragRef\.current=\{pointerId:event\.pointerId,objectId:item\.id,vertexIndex:index/);
 assert.match(ui,/if\(vertexDragRef\.current\?\.pointerId===event\.pointerId\)\{vertexDragRef\.current=null;setBoardGestureActive\(false\);clearPointerTracking\(event\.pointerId\);return;\}/);
 assert.match(css,/\.strat-route-waypoint-hit,\.strat-polygon-vertex-hit/);
 assert.match(css,/touch-action:none/);
});

test("route pattern builder creates grouped branching and parallel lanes plus reversed retreat paths",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/routePattern==="branch"/);
 assert.match(ui,/routeDraft\.slice\(1\)\.map/);
 assert.match(ui,/routePattern==="parallel"/);
 assert.match(ui,/Parallel A/);
 assert.match(ui,/Parallel B/);
 assert.match(ui,/routePattern==="retreat"\?\[\.\.\.routeDraft\]\.reverse\(\)/);
 assert.match(ui,/groupId\} as Annotation\)/);
 assert.match(ui,/Route pattern/);
});

test("multi-select supports both normalized rectangle and freeform lasso gestures",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(ui,/selectionMode/);
 assert.match(ui,/Selection shape/);
 assert.match(ui,/value="lasso">Freehand/);
 assert.match(ui,/pointInPolygon/);
 assert.match(ui,/box\.mode==="lasso"/);
 assert.match(ui,/selectionLasso\.map\(point/);
 assert.match(ui,/const activeAnnotationDrag=dragRef\.current;\s*if\(activeAnnotationDrag\?\.pointerId===event\.pointerId\)moveAnnotation\(activeAnnotationDrag\.anchorId,event\)/,"The stage must process annotation movement once through the authoritative drag ref.");
 assert.doesNotMatch(ui,/onPointerMove=\{\(event\) => \{\s*if \(dragRef\.current\?\.pointerId === event\.pointerId && dragRef\.current\.ids\.includes\(item\.id\)\)/,"Annotation children must not duplicate the stage pointer-move handler.");
 assert.match(css,/\.strat-selection-lasso\{[^}]*pointer-events:none/);
});

test("selected polygons expose draggable vertex handles and add/remove vertex controls",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(ui,/vertexDragRef/);
 assert.match(ui,/className="strat-polygon-vertex"/);
 assert.match(ui,/Remove vertex/);
 assert.match(ui,/Add vertex/);
 assert.match(ui,/vertexDragRef\.current\?\.pointerId===event\.pointerId/);
 assert.match(css,/\.strat-polygon-vertex/);
});

test("layer management is persisted through board object operations, not component-only visibility state",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const base=await read("../supabase/migrations/20261211010000_strat_meet_durable_operations.sql");
 const history=await read("../supabase/migrations/20261211160000_strat_meet_history_authoritative_state.sql");
 assert.match(ui,/visible\?: boolean/);
 assert.match(ui,/const toggleLayerVisibility=/);
 assert.match(ui,/const isolateLayer=/);
 assert.match(ui,/const renameLayer=/);
 assert.match(ui,/const duplicateLayer=/);
 assert.match(ui,/const toggleLayerLock=/);
 assert.match(ui,/const createLayer=/);
 assert.match(ui,/const makeLayerMeta=/);
 assert.match(ui,/STRAT_MEET_LAYER_META_PREFIX/);
 assert.match(ui,/aria-label="Search layers"/);
 assert.match(ui,/aria-label="New layer name"/);
 assert.match(ui,/onClick=\{createLayer\}>Create<\/button>/);
 assert.match(ui,/onClick=\{moveSelectionToNewLayer\}>Move selected<\/button>/);
 assert.match(ui,/isStratMeetBoardObject/);
 assert.doesNotMatch(ui,/layerVisibility/);
 assert.match(base,/'visible','index'/);
 assert.match(base,/p_payload \? 'visible'.*boolean/);
 assert.match(history,/'playerId','asset_path','visible'/);
});

test("tactical markers come from a named data-driven vector library with labels and descriptions",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 const assets=await read("../src/data/stratMeetAssetLibrary.ts");
 assert.match(ui,/const TACTICAL_MARKERS:TacticalMarkerDefinition\[\]/);
 assert.match(assets,/export const STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS/);
 assert.match(assets,/description: "Squad starting point"/);
 assert.match(assets,/id: "airdrop"/);
 assert.match(assets,/id: "revival-point"/);
 assert.match(assets,/id: "vending-machine"/);
 assert.match(assets,/id: "arsenal"/);
 assert.match(assets,/sourceUrl: "https:\/\/ff\.garena\.com\/en\/article\//);
 assert.match(assets,/artwork: "squad-os-vector"/);

 assert.match(assets,/artwork: "squad-os-vector"/);
 assert.match(ui,/<label>Free Fire map-reference marker library<\/label>/);
 assert.match(ui,/function TacticalMarkerGlyph/);
 assert.match(ui,/STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS\.map\(marker/);
 assert.match(ui,/STRAT_MEET_OBJECT_MARKERS\.map\(marker/);
 assert.match(ui,/TacticalMarkerGlyph type=\{item\.variant/);
 assert.match(css,/\.strat-tactical-marker-glyph/);
});

test("live image objects use private session-scoped asset paths and remain compatible with board clear cleanup",async()=>{
 const migration=await read("../supabase/migrations/20261211180000_strat_meet_private_assets.sql");
 const base=await read("../supabase/migrations/20261211010000_strat_meet_durable_operations.sql");
 const history=await read("../supabase/migrations/20261211160000_strat_meet_history_authoritative_state.sql");
 const clear=await read("../supabase/migrations/20261211170000_strat_meet_atomic_clear_outbox.sql");
 assert.match(migration,/public=false/);
 assert.match(migration,/values\('strat-meet-assets','strat-meet-assets',false,4194304/);
 assert.match(migration,/file_size_limit=excluded\.file_size_limit/);
 assert.match(migration,/strat_meet_asset_insert/);
 assert.match(migration,/strat_meet_asset_select/);
 assert.match(migration,/strat_meet_asset_delete/);
 assert.match(base,/'asset_path'/,"The durable operation schema must allow private asset-path patches.");
 assert.match(base,/'index'/,"Reorder patches must retain their independent index field.");
 assert.match(base,/asset_path.*p_session_id::text.*auth\.uid\(\)::text/s);
 assert.match(base,/p_payload \? 'asset_path'.*auth\.uid\(\)::text/s,"Image replacement patches must validate the meeting and uploading actor path.");
 assert.match(history,/'asset_path','visible'/);
 assert.match(clear,/payload->>'asset_path'/);
 assert.match(clear,/select h\.before_payload from public\.strat_meet_operation_history/);
 assert.match(clear,/select h\.after_payload from public\.strat_meet_operation_history/);
 assert.match(clear,/h\.board_generation=v_state\.board_generation/);
 const db=await read("../scripts/verify-strat-meet-phase-two-db.sql");
 assert.match(db,/missed replaced\/deleted image assets held only in collaborative history/);
 assert.match(db,/cross-actor asset path replacement was unexpectedly accepted/);
});

test("image objects support private asset replacement, crop framing, flips and ratio-preserving resize",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const migration=await read("../supabase/migrations/20261211180000_strat_meet_private_assets.sql");
 assert.match(ui,/asset_path\?: string/);
 assert.match(ui,/uploadBoardAsset|assetUploaderRef/);
 assert.match(ui,/const replaceSelectedImage=async/);
 assert.match(ui,/delete next\.imageData/);
 assert.match(ui,/delete next\.asset_path/);
 assert.match(ui,/Crop zoom/);
 assert.match(ui,/Flip horizontal/);
 assert.match(ui,/Flip vertical/);
 assert.match(ui,/Replace image/);
 assert.match(ui,/createSignedUrl\(path,86400\)/);
 assert.match(migration,/public=false/);
});

test("selecting and dragging one grouped object selects and moves the full group",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/const clicked=annotations\.find\(item=>item\.id===id\);\s*if\(!clicked\)return;[\s\S]*?const groupIds=clicked\.groupId\?annotations\.filter\(item=>item\.groupId===clicked\.groupId\)/);
 assert.match(ui,/const startItems = annotations\.filter\(\(item\)=>ids\.includes\(item\.id\)&&!item\.locked\)/);
 assert.match(ui,/commitAnnotations\(\(items\)=>items\.map\(\(item\)=>selectedIds\.includes\(item\.id\)&&!item\.locked/);
});

test("Shift or multi-select drag supports geometry-aware rectangle and lasso selection",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(ui,/selectionBoxRef/);
 assert.match(ui,/if\(event\.shiftKey\|\|multiSelectMode\)/);
 assert.match(ui,/const selectionPolygon=box\.mode==="lasso"\?box\.points/);
 assert.match(ui,/annotationIntersectsSelection\(item,selectionPolygon\)/);
 assert.match(ui,/const annotationSelectionOutline=/);
 assert.match(ui,/selectionSegmentsIntersect/);
 assert.match(ui,/className="strat-selection-box"/);
 assert.match(ui,/className="strat-selection-lasso"/);
 assert.match(css,/\.strat-selection-box/);
 assert.match(css,/\.strat-selection-lasso/);
});

test("semantic tactical legend is collaborative, editable, visible on-board and export-aware",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 const css=await read("../src/components/StratMeet.css");
 const exportModule=await read("../src/lib/strat-meet/export.ts");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(engine,/export type TacticalLegendItem\s*=\s*\{[^}]*includeInExport:\s*boolean[^}]*order:\s*number/s);
 assert.match(engine,/TACTICAL_LEGEND_DEFAULTS:TacticalLegendItem\[\]/);
 assert.match(ui,/STRAT_MEET_LEGEND_META_ID/);
 assert.match(ui,/updateLegendItems/);
 assert.match(ui,/TACTICAL LEGEND/);
 for(const label of ["Legend label","Legend color","Legend symbol","Show","Export","Add legend item","Reset default legend"])assert.ok(ui.includes(label),"Missing legend control: "+label);
 assert.match(ui,/className="strat-map-legend"/);
 assert.match(ui,/item\.visible&&item\.includeInExport/);
 assert.match(ui,/sourceAnnotations\.filter\(item=>isStratMeetBoardObject\(item\)&&item\.visible!==false\)/,"Hidden metadata must be excluded from the visible export-layer snapshot.");
 assert.match(ui,/item\.id!==STRAT_MEET_LEGEND_META_ID&&!item\.id\.startsWith\(STRAT_MEET_LAYER_META_PREFIX\)/,"Hidden legend and layer metadata must not enter the PNG annotation renderer.");
 assert.match(exportModule,/context\.roundRect\(panelX,panelY,panelWidth,panelHeight/,"PNG export must render the configured semantic legend.");
 assert.match(exportModule,/legend\.filter\(item=>item\.visible&&item\.includeInExport\)/,"Only visible legend entries opted into export should be drawn.");
 assert.match(ui,/createStratMeetBuiltinExportLayerAdapters\(map\?\.id,source,visibleObjects,legendSnapshot\?\?legendItems\)/,"The configured legend must be passed into the export snapshot.");
 assert.match(css,/\.strat-map-legend/);
 assert.match(css,/\.strat-legend-manager/);
});

test("overlapping tactical zones produce a visible warning and highlighted geometry",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(engine,/export function detectZoneOverlaps/);
 assert.match(ui,/detectZoneOverlaps\(annotations\.filter\(item=>item\.kind==="zone"&&item\.visible!==false\)/);
 assert.match(ui,/overlappingZoneIds\.has\(item\.id\)/);
 assert.match(ui,/Zone overlap warning/);
 assert.match(ui,/className="strat-zone-overlap-warning"/);
 assert.match(css,/\.strat-annotation-layer g\.is-overlapping/);
});


test("polygons expose resize handles and reject geometry-breaking resize previews",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 assert.match(ui,/canResize:true/);
 assert.match(ui,/transformed\.some\(item=>item\.shape==="polygon"&&item\.points&&!validatePolygonGeometry\(item\.points\)\.valid\)/);
 assert.match(engine,/pts\.some\(\(point,index\)=>distanceToSegment\(p,point,pts\[\(index\+1\)%pts\.length\]\)/);
});

test("drawing and eraser input are bounded, previews are visible, and polygon edits reject invalid geometry",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 assert.match(ui,/drawPointsRef\.current\.length<2048/);
 assert.match(ui,/simplifyStrokePoints\(rawPoints,.0012,100\)/);
 assert.match(ui,/eraserPointsRef\.current\.length<512/);
 assert.match(ui,/simplifyStrokePoints\(eraserPointsRef\.current,.001,100\)/);
 assert.match(ui,/path\.length<100\)path\.push\(point\);else path\[path\.length-1\]=point/);
 assert.match(ui,/lassoPath=path\.length>3/);
 assert.match(ui,/simplifyStrokePoints\(rawPoints,.0012,100\)/);
 assert.match(ui,/validatePolygonGeometry\(candidatePoints\)/);
 assert.match(ui,/validatePolygonGeometry\(shapeDraft\)/);
 assert.match(ui,/insertPolygonVertex\(points,best\)/);
 assert.match(ui,/removePolygonVertex\(selected\.points\?\?\[\]/);
 assert.match(ui,/clearPointerTracking\(event\.pointerId\)/);
 assert.match(ui,/data-eraser-preview=\{tool==="eraser"\}/);
 assert.match(css,/\.strat-selection-lasso\[data-eraser-preview="true"\] polyline/);
 assert.match(engine,/export function validatePolygonGeometry/);
 assert.match(engine,/export function simplifyStrokePoints/);
});

test("lasso eraser removes intersecting drawing strokes only and cancels safely",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(ui,/const \[eraserMode,setEraserMode\]=useState<"stroke"\|"lasso">\("stroke"\)/);
 assert.match(ui,/value=\{eraserMode\} onChange=\{event=>setEraserMode/);
 assert.match(ui,/const lassoPath=path\.length>3[^;]+;const validation=validatePolygonGeometry\(lassoPath,100\);if\(validation.valid\)/);
 assert.match(ui,/item=>item\.kind!=="draw"\|\|item\.locked\|\|!annotationIntersectsSelection\(item,lassoPath\)/);
 assert.match(ui,/tactical objects were protected/);
 assert.match(ui,/eraserPointsRef\.current=\[\];setSelectionLasso\(\[\]\)/);
 assert.match(css,/\.strat-eraser-mode/);
});

test("brush pressure is captured when supported and safely defaults for ordinary pointers",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/pressure: event\.pressure>0\?clamp\(event\.pressure,0\.1,1\):0\.5/);
 assert.match(ui,/const averagePressure=points\.reduce/);
 assert.match(ui,/strokeWidth\*1\.8\*\(\.5\+averagePressure\)/);
 assert.match(ui,/tool === "brush" \? pressureWidth/);
});

test("mobile context actions use a safe-area-aware touch bottom sheet",async()=>{
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/aria-label="Map context actions"/);
 assert.match(css,/@media\(max-width:760px\) and \(pointer:coarse\)/);
 assert.match(css,/\.strat-board-context-menu\{left:8px!important;right:8px;top:auto!important;bottom:calc\(8px \+ env\(safe-area-inset-bottom\)\)/);
 assert.match(css,/\.strat-board-context-menu button\{min-height:46px/);
});

test("tactical legend metadata edits are denied to viewers",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/if\(!canEditCanvas\)\{setStatus\("Legend editing is read-only for this participant."\);return;\}/);
 assert.match(ui,/disabled=\{!canEditCanvas/);
});

test("mobile first-use focus coach has a non-blocking animated marker and reduced-motion fallback",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(ui,/focusCoachMarkVisible&&<><div className="strat-focus-coach-scrim"/);
 assert.match(ui,/dismissFocusCoachMark\("completed"\)/);
 assert.match(ui,/dismissFocusCoachMark\("dismissed"\)/);
 assert.match(css,/\.strat-focus-coach-scrim\{[^}]*pointer-events:none/s);
 assert.match(css,/\.strat-focus-coach-demo::before/);
 assert.match(css,/@media \(prefers-reduced-motion: reduce\)/);
});

test("Owner can reopen an ended board read-only for export during the 24-hour grace period",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const client=await read("../src/lib/strat-meet/realtime.ts");
 const migration=await read("../supabase/migrations/20261212012000_strat_meet_expired_board_cleanup.sql");
 const css=await read("../src/components/StratMeet.css");
  const camera=await read("../src/lib/strat-meet/camera-gestures.ts");
 assert.match(css,/\.strat-ended-board-banner/);
 assert.match(migration,/strat_meet_live_state_owner_recent_ended_read/);
 assert.match(migration,/strat_meet_asset_owner_recent_ended_select/);
 assert.match(migration,/s\.status='ended'[\s\S]*s\.ended_at>now\(\)-interval '24 hours'[\s\S]*t\.owner_id=\(select auth\.uid\(\)\)/);
 assert.match(migration,/s\.status='ended'[\s\S]*s\.ended_at>now\(\)-interval '24 hours'[\s\S]*t\.owner_id=\(select auth\.uid\(\)\)/);
 assert.match(client,/export async function loadRecentEndedStratMeet/);
 assert.match(client,/\.eq\("status","ended"\)\.is\("board_expired_at",null\)/);
 assert.match(live,/loadRecentEndedStratMeet\(client,teamId\)/);
 assert.match(live,/onEndedBoardAvailable\(ended,snapshot\)/);
 assert.match(ui,/ENDED MEETING PLAN/);
 assert.match(ui,/isArchivedPreview/);
 assert.match(ui,/if \(isArchivedPreview\) return/,"Archived board contents must never be autosaved into a personal draft.");
 assert.match(ui,/\["pin", "player", "text", "route", "draw", "shape", "zone", "marker", "image"\]/,"Archived image annotations must remain exportable.");
 assert.match(ui,/endedBoardDismissedId=\{endedBoardDismissedId\}/);
 assert.match(ui,/onEndedBoardAvailable=\{handleEndedBoardAvailable\}/);
});

test("live history and recovery actions are grouped into compact accessible controls",async()=>{
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 const css=await read("../src/components/StratMeetLiveControls.css");
 assert.match(live,/className="strat-live-utility-actions" aria-label="Board recovery and history controls"/);
 assert.match(live,/className="strat-live-history-button"/);
 assert.match(live,/className="strat-live-pending" role="status"/);
 assert.match(live,/onClick=\{\(\)=>void rebaseLocalEdits\(\)\}/);
 assert.match(css,/\.strat-live-utility-actions\{/);
 assert.match(css,/@media\(max-width:700px\)\{\.strat-live-utility-actions/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.strat-live-utility-actions/);
});


test("image editing exposes crop position, aspect-ratio locking, safe replacement and cancellable retryable uploads",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 assert.match(ui,/cropX\?\?\.5/);
 assert.match(ui,/cropY\?\?\.5/);
 assert.match(ui,/Crop horizontal/);
 assert.match(ui,/Crop vertical/);
 assert.match(ui,/Lock aspect ratio/);
 assert.match(ui,/disabled=\{selected\.aspectRatioLocked!==false\}/);
 assert.match(ui,/imageWidth/);
 assert.match(ui,/imageHeight/);
 assert.match(ui,/Reset crop/);
 assert.match(ui,/const replaceSelectedImage=async/);
 assert.match(ui,/imageUploadControllerRef\.current\?\.abort\(\)/);
 assert.match(ui,/const retryImageUpload = \(\)/);
 assert.match(ui,/Retry upload/);
 assert.match(live,/signal\?:AbortSignal/);
 assert.match(live,/new Promise<never>/);
 assert.match(live,/uploadRequest\.then/);
 assert.match(live,/const cleanup=async\(\)/);
});

test("image export matches crop framing and independently verifies each decoded asset before PNG handoff",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const exportStart=ui.indexOf("const runTacticalExport");
 const exportEnd=ui.indexOf("  useEffect(() => {",exportStart);
 assert.ok(exportStart>=0&&exportEnd>exportStart);
 const block=ui.slice(exportStart,exportEnd);
 assert.match(block,/const baseDrawWidth=image\.naturalWidth\*fitScale/);
 assert.match(block,/cropX\*cropZoom/);
 assert.match(block,/verificationCanvas\.toBlob/);
 assert.match(block,/createImageBitmap\(verificationBlob\)/);
 assert.match(block,/context\.drawImage\(image,drawX,drawY,drawWidth,drawHeight\)/);
});


test("image export preserves the 112px preview frame at the source map aspect ratio",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const exportStart=ui.indexOf("const runTacticalExport");
 const exportEnd=ui.indexOf("  useEffect(() => {",exportStart);
 const block=ui.slice(exportStart,exportEnd);
 assert.match(block,/snapshotPreviewStageWidth=Math\.max\(1,Number\(savedStage\?\.width\?\?snapshotStageRect\?\.width\?\?1000\)\)/);
 assert.match(block,/snapshotPreviewStageHeight=Math\.max\(1,Number\(savedStage\?\.height\?\?snapshotStageRect\?\.height\?\?1000\)\)/);
 assert.match(block,/canvas\.width \* 112 \/ previewStageWidth/);
 assert.match(block,/canvas\.height \* 112 \/ previewStageHeight/);
});

test("copy and paste controls expose the same canonical clipboard engine to desktop shortcuts, context menu and mobile selection sheet",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const engine=await read("../src/lib/strat-meet/advanced-engine.ts");
 assert.match(ui,/copyTacticalObjects\(annotations,ids\)/);
 assert.match(ui,/pasteTacticalObjects\(clipboardRef\.current,makeId/);
 assert.match(ui,/clipboardRef\.current=copyTacticalObjects\(annotations,\[contextMenuObject\.id\]\)/);
 assert.match(ui,/role="menuitem" disabled=\{!canEditCanvas\|\|!clipboardRef\.current\.length\} onClick=\{\(\)=>\{pasteClipboard\(\)/);
 assert.match(ui,/event\.key\.toLowerCase\(\)==="c"\)\{event\.preventDefault\(\);copySelected\(\)/);
 assert.match(ui,/event\.key\.toLowerCase\(\)==="v"\)\{event\.preventDefault\(\);pasteClipboard\(\)/);
 assert.match(engine,/export function copyTacticalObjects/);
 assert.match(engine,/export function pasteTacticalObjects/);
 assert.match(ui,/className="strat-mobile-selection-sheet"/);
});


test("live route drafts render immediately before the route is saved",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
  assert.ok(ui.includes('(tool==="route"||tool==="arrow")&&routeDraft.length>0&&<g className="strat-route-draft-preview"'));
  assert.ok(ui.includes('event_type:"route-preview"'));
  assert.ok(ui.includes('event.event_type==="route-preview"&&!!event.object_id&&!!event.points?.length'));
  assert.ok(ui.includes('className="strat-live-route-preview"'));
  assert.ok(ui.includes('publishRouteDraftPreview(updated)'));
  assert.ok(ui.includes('clearRouteDraftPreview();'));
 assert.ok(ui.includes("routeDraft.map(point=>(point.x*1000)"));
 assert.ok(ui.includes('className="strat-route-draft-preview"'));
});

test("desktop toolbox keeps core tools focused and exposes secondary tools through a reachable More panel",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(ui,/className="strat-desktop-more-panel(?:\s|")/,"Desktop More panel must be rendered with its expected class.");
 assert.ok(ui.includes('["pan","text","shape","zone","highlighter","brush","arrow","marker","image","eraser"] as Tool[]'));
 assert.ok(css.includes(".strat-workspace-layout { position:relative; isolation:isolate;"));
 assert.ok(css.includes(".strat-workspace-layout>.strat-tool-rail{position:relative;z-index:50"));
 assert.ok(css.includes(".strat-workspace-layout>.strat-desktop-more-panel{z-index:60;pointer-events:auto"));
});

test("active meeting controller identity follows the current team-settings IGL assignment",async()=>{
 const live=await read("../src/components/StratMeetLiveControls.tsx");
 assert.ok(live.includes("const isController=isOwner||userId===assignedIglId"));
 assert.ok(!live.includes("session?.assigned_igl_id"),"A stale session IGL snapshot must never preserve controller authority after reassignment.");
});

test("IGL board permission and controller roster RPCs share the active team-setting fallback",async()=>{
 const migration=await read("../supabase/migrations/20261214010000_strat_meet_igl_board_access_fallback.sql");
 assert.ok(migration.includes("create or replace function public.strat_meet_can_edit_board"));
 assert.ok(migration.includes("create or replace function public.strat_meet_list_tool_access"));
 assert.ok(migration.includes("create or replace function public.strat_meet_set_tool_access"));
 assert.ok(migration.includes("setting_key='igl_user_id'"));
 assert.ok(migration.includes("tm.status='active'"));
 assert.ok(migration.includes("p_user_id::text"));
});
