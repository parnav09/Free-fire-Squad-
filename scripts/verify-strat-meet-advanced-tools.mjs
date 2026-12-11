import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=(path)=>readFile(new URL(path,import.meta.url),"utf8");

test("Strat Meet exposes the expanded tactical tool families in its existing workstation",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 for(const tool of ["route","draw","shape","zone"]) assert.ok(ui.includes(`setTool("${tool}")`),`Missing direct tool control ${tool}`);
 const moreTools=ui.match(/\(\["highlighter","brush","arrow","marker","image","eraser"\] as Tool\[\]\)/);
 assert.ok(moreTools,"Missing the expected secondary tools in the More panel");
 assert.match(ui,/setTool\(item\);setMoreToolsOpen\(false\)/,"More-panel tools must activate through the shared dynamic handler");
 for(const kind of ["route","draw","shape","zone","marker"]) assert.ok(ui.includes('kind: "' + kind + '"' ) || ui.includes('kind:"' + kind + '"' ) || ui.includes('kind==="' + kind + '"' ), "Missing object kind " + kind);
 assert.match(ui,/Tactical routes and zones/);
 assert.match(ui,/moveAnnotation/);
 assert.match(ui,/duplicateSelected/);
});

test("Pin auto-centering is deliberately scoped to pins",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const block=ui.slice(ui.indexOf("// Pin-only focus behavior"),ui.indexOf('setStatus("Saved locally · cloud sync queued.")'));
 assert.match(block,/next.kind === "pin"/);
 assert.doesNotMatch(block,/next.kind === "player"|next.kind === "route"|next.kind === "zone"/);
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
 assert.match(ui,/session&&isController&&<button[^>]+onClick=\{end\}/);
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
 assert.doesNotMatch(css,/\.strat-icon-back::before/,"Legacy CSS back-arrow pseudo-element must be removed");
 assert.match(css,/\.strat-map-card:hover\s*\{[^}]*translateY\(-3px\) scale\(1\.006\)/s);
 assert.match(css,/\.strat-map-card:focus-visible/);
 assert.match(css,/\.strat-map-card:active/);
 assert.equal(css.split("\n").filter(line=>line.startsWith(".strat-map-image-wrap img {")).length,1,"Map image base styling should not be duplicated");
 assert.match(ui,/strat-icon-back"><StratBackGlyph \/><\/span>Maps/,"Workstation Back control must use the designed SVG glyph");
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
 assert.match(ui,/activeDrag\.before,after:next/);
 assert.match(ui,/setSelectedIds\(ids\)/);
 assert.match(ui,/event\.shiftKey&&selectedIds\.includes\(id\)/);
 assert.match(engine,/export function duplicateTacticalObjects/);
 assert.match(engine,/export function reconcileHistorySnapshot/);
 assert.match(engine,/includeLocked=false/);
});


test("mobile focus coach mark records completion only after completion or dismissal",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/dismissFocusCoachMark\("completed"\)/);
 assert.match(ui,/dismissFocusCoachMark\("dismissed"\)/);
 assert.match(ui,/setTimeout\(\(\)=>dismissFocusCoachMark\("dismissed"\),3500\)/);
 assert.doesNotMatch(ui,/localStorage\.setItem\(key,"1"\)/);
 assert.match(ui,/\},450\);/);
});


test("desktop wheel zoom is opt-in and right-click opens an in-board context menu",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 assert.match(ui,/if\(!\(event\.ctrlKey\|\|event\.metaKey\)\)return/);
 assert.match(ui,/onContextMenu=\{\(event\)=>\{/);
 assert.match(ui,/strat-board-context-menu/);
 assert.match(ui,/Add PLAN pin here/);
 assert.match(ui,/event\.button === 2\) \{ setContextMenu\(null\); return; \}/);
});
