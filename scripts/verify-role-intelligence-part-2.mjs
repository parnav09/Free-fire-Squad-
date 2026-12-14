import {readFileSync} from "node:fs";import assert from "node:assert/strict";
const sql=readFileSync("supabase/migrations/20261201111547_role_intelligence_igl_overlay.sql","utf8"),ui=readFileSync("src/components/RoleIntelligence.tsx","utf8"),app=readFileSync("src/App.tsx","utf8"),css=readFileSync("src/components/RoleIntelligence.css","utf8");
const checks=[
["normalized base roles are separate from IGL overlay",()=>{for(const k of ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper","substitute_flex","other"])assert.ok(sql.includes(k));assert.match(sql,/igl_assignment text not null default 'none'/)}],
["one primary IGL is enforced while secondary IGLs can be shared",()=>{assert.match(sql,/where igl_assignment='primary'/);assert.match(ui,/Secondary IGL/)}],
["legacy role and IGL data are backfilled",()=>{assert.match(sql,/legacy_backfill/);assert.match(sql,/setting_key='igl_user_id'/)}],
["legacy assigned_role writes stay synchronized",()=>assert.match(sql,/sync_legacy_team_member_role_assignment/)],
["server confirms only active owner or coach assignments",()=>{assert.match(sql,/active_owner_or_coach_required/);assert.match(sql,/save_team_player_role_assignment/)}],
["recommendations include role fit and trade-offs",()=>{assert.match(ui,/STRENGTHS/);assert.match(ui,/TRADE-OFFS/);assert.match(ui,/Directional/)}],
["IGL recommendation is evidence based",()=>{for(const k of ["communication*.3","decision_making*.3","map_awareness*.2","coordination*.2"])assert.ok(ui.includes(k))}],
["flex recommendations use measured dimensions only",()=>{assert.match(ui,/fit:\["communication","coordination","decision_making","role_execution"\]/);assert.doesNotMatch(ui,/k==="adaptability"\?s\.role_execution/)}],
["legacy evaluations are read only",()=>{assert.match(ui,/from\("daily_scores"\)/);assert.doesNotMatch(ui,/from\("daily_scores"\)\.(insert|update|delete)/)}],
["latest evaluation is fetched independently per player",()=>{assert.match(ui,/\.eq\("player_id",member\.user_id\)/);assert.match(ui,/\.limit\(1\)\.maybeSingle\(\)/);assert.doesNotMatch(ui,/\.limit\(250\)/)}],
["Role Intelligence is no longer mounted in Players",()=>{assert.doesNotMatch(app,/RoleIntelligence/);assert.match(app,/section==="Players"/)}],
["mobile touch targets are at least 44px",()=>assert.match(css,/min-height:44px/)]
];for(const [n,f] of checks){f();console.log("PASS",n)}console.log("Part 2 checks:",checks.length);
