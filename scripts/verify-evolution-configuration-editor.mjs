import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const editor = await readFile(new URL("src/components/EvolutionConfigurationEditor.tsx", root), "utf8");
const styles = await readFile(new URL("src/components/EvolutionConfigurationEditor.css", root), "utf8");
const workspace = await readFile(new URL("src/components/EvolutionEvaluationWorkspace.tsx", root), "utf8");
const packageJson = JSON.parse(await readFile(new URL("package.json", root), "utf8"));

test("configuration editor is mounted in canonical evaluation workspace", () => {
  assert.match(workspace, /import EvolutionConfigurationEditor/);
  assert.match(workspace, /<EvolutionConfigurationEditor client=\{client\} teamId=\{teamId\} membershipRole=\{membershipRole\}/);
});

test("only active owner and coach membership roles receive edit controls", () => {
  assert.match(editor, /membershipRole === "owner" \|\| membershipRole === "coach"/);
  assert.match(editor, /READ ONLY/);
  assert.match(editor, /AUTHORIZED EDITOR/);
});

test("rubric authoring keeps draft, publish and immutable version lifecycle", () => {
  assert.match(editor, /evolution_rubric_versions/);
  assert.match(editor, /evolution_rubric_dimension_criteria/);
  assert.match(editor, /lifecycle_status: "draft"/);
  assert.match(editor, /lifecycle_status: "active"/);
  assert.match(editor, /lifecycle_status: "retired"/);
  assert.match(editor, /validateRubricForPublishing\(criteria\)/);
  assert.match(editor, /RATING_KEYS/);
  assert.match(editor, /team_performance/);
});

test("role weight editor pins rubric version and canonical role and uses exact basis points", () => {
  assert.match(editor, /evolution_role_weight_sets/);
  assert.match(editor, /evolution_role_dimension_weights/);
  assert.match(editor, /rubric_version_id: selectedRubric.id/);
  assert.match(editor, /role_key: roleKey/);
  assert.match(editor, /validateRoleWeightConfiguration/);
  assert.match(editor, /totalBasisPoints !== 10000/);
  assert.match(editor, /weight_basis_points: Number\(weightDraft\[d.key\]\)/);
});

test("editor does not calculate, mutate or inject player scores or percentage scoring", () => {
  assert.doesNotMatch(editor, /calculate_evolution_player_score_snapshot/);
  assert.doesNotMatch(editor, /evolution_player_score_snapshots/);
  assert.doesNotMatch(editor, /score100/);
  assert.match(editor, /does not calculate or change scores/);
  assert.match(editor, /does not alter any score by itself/);
});

test("responsive editor retains minimum 44px controls and mobile layouts", () => {
  assert.match(styles, /min-height:44px/);
  assert.match(styles, /@media\(max-width:850px\)/);
  assert.match(styles, /@media\(max-width:480px\)/);
});

test("editor contract is part of the production build test chain", () => {
  assert.equal(packageJson.scripts["test:evolution-configuration-editor"], "node --test scripts/verify-evolution-configuration-editor.mjs");
  assert.match(packageJson.scripts.build, /test:evolution-configuration-editor/);
});
