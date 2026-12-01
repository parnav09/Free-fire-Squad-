import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../",import.meta.url);
const sql=await readFile(new URL("supabase/migrations/20261201090000_standalone_rubric_role_weight_editor.sql",root),"utf8");
const editor=await readFile(new URL("src/components/RubricRoleWeightEditor.tsx",root),"utf8");
const css=await readFile(new URL("src/components/RubricRoleWeightEditor.css",root),"utf8");
const app=await readFile(new URL("src/App.tsx",root),"utf8");
const registry=await readFile(new URL("src/lib/rubric-editor.ts",root),"utf8");
const pkg=JSON.parse(await readFile(new URL("package.json",root),"utf8"));

test("feature owns its schema and does not reference Phase Three PR tables",()=>{
 for(const table of ["rubric_editor_dimensions","rubric_editor_rubrics","rubric_editor_versions","rubric_editor_criteria","rubric_editor_role_weight_sets","rubric_editor_role_weights"])assert.match(sql,new RegExp("create table if not exists public\\."+table));
 assert.doesNotMatch(sql,/evolution_rubrics|evolution_rubric_versions|evolution_role_weight_sets|evolution_role_dimension_weights/);
});
test("guided registry contains eight performance dimensions and six compatible role keys",()=>{
 for(const key of ["communication","coordination_trade_support","decision_making","positioning","map_awareness_rotation","role_execution","adaptability_response","team_discipline_review"])assert.match(registry,new RegExp(key));
 for(const key of ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"])assert.match(registry,new RegExp(key));
});
test("guided presets and role weight recommendations are available without changing score tables",()=>{\n assert.match(registry,/createRecommendedRubricCriteria/);assert.match(registry,/getRecommendedRoleWeights/);\n assert.match(editor,/Recommended framework is preloaded/);assert.match(editor,/Restore recommended framework/);\n assert.match(editor,/activePanel/);\n});\ntest("only active owners and coaches can author while members can read",()=>{
 assert.match(sql,/rubric_editor_can_manage/);assert.match(sql,/membership_role in \('owner','coach'\)/);
 assert.match(sql,/rubric_editor_is_member/);assert.match(editor,/membershipRole==="owner"\|\|membershipRole==="coach"/);
 assert.match(editor,/AUTHORIZED EDITOR/);assert.match(editor,/READ ONLY/);
});
test("rubric requires all dimensions and explicit 0-10 anchors before publish",()=>{
 assert.match(editor,/validateRubricEditorCriteria/);assert.match(sql,/generate_series\(0,10\)/);
 assert.match(sql,/Every active dimension requires exactly one rubric criterion/);
});
test("published and retired rubric and weight versions are immutable",()=>{
 assert.match(sql,/Published or retired rubric versions are immutable/);
 assert.match(sql,/Published or retired role-weight sets are immutable/);
 assert.match(sql,/lifecycle_status='retired'/);
});
test("role weight sets are rubric-version and role scoped with exact 10000 bp total",()=>{
 assert.match(sql,/unique\(team_id,rubric_version_id,role_key,version_number\)/);
 assert.match(sql,/total_weight<>10000/);
 assert.match(sql,/Role weights must cover every applicable rubric dimension/);
 assert.match(editor,/total!==10000/);
});
test("editor is mounted in the existing Evaluation workspace and does not modify scores",()=>{
 assert.match(app,/RubricRoleWeightEditor client=\{supabase\} teamId=\{team.id\} membershipRole=\{team.membership_role\}/);
 assert.doesNotMatch(editor,/daily_scores|score_snapshots|percentage score/i);
});
test("responsive mobile editor includes touch-sized controls",()=>{
 assert.match(css,/min-height:44px/);assert.match(css,/@media\(max-width:850px\)/);assert.match(css,/@media\(max-width:480px\)/);
});
test("editor checks are part of production build chain",()=>{
 assert.equal(pkg.scripts["test:rubric-role-weight-editor"],"node --test scripts/verify-rubric-role-weight-editor.mjs");
 assert.match(pkg.scripts.build,/test:rubric-role-weight-editor/);
});
