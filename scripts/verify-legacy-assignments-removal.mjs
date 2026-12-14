import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile("src/App.tsx", "utf8");
const insights = await readFile("src/components/PlayerWeeklyInsights.tsx", "utf8");
const planning = await readFile("src/components/PlanningTrainingCenter.tsx", "utf8");
const styles = await readFile("src/styles.css", "utf8");
const insightsStyles = await readFile("src/components/PlayerWeeklyInsights.css", "utf8");
const backupMigration = await readFile(
  "supabase/migrations/20261108064524_team_backup_export_restore.sql",
  "utf8"
);

assert.doesNotMatch(app, /section\s*===\s*["']Assignments["']/,
  "Standalone Assignments route must be removed");
assert.doesNotMatch(app, /player_drill_assignments|loadAssignments|updateAssignment|assignmentRows|assignmentScopeRef/,
  "Legacy assignment loading, editing and realtime workflow must be removed from App");
assert.match(app, /const mainNav: Section\[\] = \["Players", "Tournament", "StratForge", "Tactical Lab"\]/,
  "Primary navigation must contain only Players, Matches, StratForge and Tactical Lab");
assert.match(app, /mobile-nav-more[\s\S]*aria-label="More sections"/,
  "More remains an accessible mobile navigation control");
assert.match(app, /mobile-more-sheet[\s\S]*nav\.filter\(n=>!mainNav\.includes\(n\)\)/,
  "Existing More bottom-sheet workflow must remain");
assert.doesNotMatch(app, /CanonicalSessionsWorkspace|section===["']Sessions["']|section !== ["']Sessions["']/,
  "Unused Sessions workspace route and mount must be retired");
assert.doesNotMatch(app, /desktopMore|MORE TOOLS|desktop-more-tools/,
  "Desktop must not have a redundant More Tools control");
assert.ok(app.includes('(["Strat Meet","My Evolution","Weekly Review","Player Trends"] as Section[])'),
  "Remaining workspaces must be directly visible in desktop sidebar");
const mobileNavLine = app.split("\n").find(line => line.includes("const nav: Section[]"));
assert.ok(mobileNavLine, "Mobile More navigation list must exist");
for (const removed of ["Sessions", "Rubric Studio", "Analytics", "Training Legacy"]) {
  assert.doesNotMatch(mobileNavLine, new RegExp('"' + removed + '"'),
    removed + " must not appear in mobile More navigation");
}
assert.doesNotMatch(insights, /Assignment|assignment|assignments/,
  "Legacy assignment metrics and panels must be removed from Player Weekly Insights");
assert.match(insights, /Valid evaluation records/,
  "Evaluation reporting must remain available after removing assignment metrics");
assert.match(planning, /from\("practice_tasks"\)/,
  "The separate StratForge practice-task workflow must remain intact");
assert.match(planning, /const createTask=/,
  "StratForge task creation must remain intact");
assert.match(planning, /const taskStatus=/,
  "StratForge task status workflow must remain intact");
assert.match(styles, /grid-auto-flow:column;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/,
  "Mobile navigation must remain a single five-column row");
assert.match(styles, /mobile-nav-more\{grid-column:5/,
  "More must occupy the fifth mobile navigation slot");
assert.match(insightsStyles, /\.pwi-kpis\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
  "Evaluation and roster KPI cards must reflow into two columns");
assert.match(backupMigration, /player_drill_assignments/,
  "Legacy assignment history must remain included in team backup/restore for data preservation");

console.log("Legacy Assignments removal, mobile More exclusions and desktop workspace navigation checks passed.");

  "Desktop must not have a redundant More Tools control");
assert.ok(app.includes('(["Strat Meet","My Evolution","Weekly Review","Player Trends"] as Section[])'),
  "Remaining workspaces must be directly visible in desktop sidebar");
const mobileNavLine = app.split("\n").find(line => line.includes("const nav: Section[]"));
assert.ok(mobileNavLine, "Mobile More navigation list must exist");
for (const removed of ["Sessions", "Rubric Studio", "Analytics", "Training Legacy"]) {
  assert.doesNotMatch(mobileNavLine, new RegExp('"' + removed + '"'),
    removed + " must not appear in mobile More navigation");
}
assert.doesNotMatch(insights, /Assignment|assignment|assignments/,
  "Legacy assignment metrics and panels must be removed from Player Weekly Insights");
assert.match(insights, /Valid evaluation records/,
  "Evaluation reporting must remain available after removing assignment metrics");
assert.match(planning, /from\("practice_tasks"\)/,
  "The separate StratForge practice-task workflow must remain intact");
assert.match(planning, /const createTask=/,
  "StratForge task creation must remain intact");
assert.match(planning, /const taskStatus=/,
  "StratForge task status workflow must remain intact");
assert.match(styles, /grid-auto-flow:column;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/,
  "Mobile navigation must remain a single five-column row");
assert.match(styles, /mobile-nav-more\{grid-column:5/,
  "More must occupy the fifth mobile navigation slot");
assert.match(insightsStyles, /\.pwi-kpis\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
  "Evaluation and roster KPI cards must reflow into two columns");
assert.match(backupMigration, /player_drill_assignments/,
  "Legacy assignment history must remain included in team backup/restore for data preservation");

console.log("Legacy Assignments removal, mobile More exclusions and desktop workspace navigation checks passed.");
