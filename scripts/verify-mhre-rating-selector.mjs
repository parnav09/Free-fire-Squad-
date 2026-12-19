import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";

const [selector,selectorCss,workspace,workspaceCss,partOneMigration,iglMigration,app,operations] = await Promise.all([
  readFile(new URL("../src/components/MagneticHapticRatingSelector.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/components/MagneticHapticRatingSelector.css", import.meta.url), "utf8"),
  readFile(new URL("../src/components/PeerDailyEvaluationWorkspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/components/PeerDailyEvaluationWorkspace.css", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/20261202100000_peer_daily_evolution_part_1.sql", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/20261202150000_peer_evolution_igl_rubric.sql", import.meta.url), "utf8"),
  readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/components/PeerDailyEvaluationOperations.tsx", import.meta.url), "utf8"),
]);

test("MHRE preserves the canonical 0–10 eleven-position rating scale", () => {
  assert.match(selector, /const MIN = 0/);
  assert.match(selector, /const MAX = 10/);
  assert.match(selector, /length: MAX - MIN \+ 1/);
  assert.match(selector, /aria-valuemin=\{MIN\}/);
  assert.match(selector, /aria-valuemax=\{MAX\}/);
  assert.match(partOneMigration, /rating_must_be_integer_0_to_10/);
  assert.match(iglMigration, /'0','1','2','3','4','5','6','7','8','9','10'/);
});

test("unanswered is not silently converted into a score", () => {
  assert.match(selector, /value === "" \? null/);
  assert.match(selector, /selected === null \? "—"/);
  assert.match(selector, /selected === null \? `\$\{label\}: not rated`/);
  assert.match(selector, /centerIndex\(selected \?\? 5, "auto"\)/);
  assert.match(selector, /setPreview\(selected \?\? 5\)/);
  assert.match(selector, /suppressScrollRef\.current = true/);
  assert.match(selector, /disabled \|\| suppressScrollRef\.current/);
});

test("selector provides native horizontal scroll, magnetic snapping, keyboard and direct selection", () => {
  assert.match(selector, /onScroll=\{handleScroll\}/);
  assert.match(selector, /scrollTo\(/);
  assert.match(selector, /ArrowLeft/);
  assert.match(selector, /ArrowRight/);
  assert.match(selector, /event\.key === "Home"/);
  assert.match(selector, /event\.key === "End"/);
  assert.match(selector, /data-rating-index/);
  assert.match(selectorCss, /overflow-x:auto/);
  assert.match(selectorCss, /scroll-snap-type:x mandatory/);
  assert.match(selectorCss, /scroll-snap-align:center/);
});

test("haptic and sound feedback stay enabled without user-facing preference toggles", () => {
  assert.match(selector, /navigator\.vibrate/);
  assert.match(selector, /AudioContext/);
  assert.match(selector, /if \(!enabled/);
  assert.match(selector, /catch \{/);
  assert.match(workspace, /const hapticsEnabled = true/);
  assert.match(workspace, /const soundEnabled = true/);
  assert.doesNotMatch(workspace, /setHapticsEnabled|setSoundEnabled|aria-pressed=\{(?:hapticsEnabled|soundEnabled)\}/);
});

test("core and IGL ratings both use the same isolated selector adapter", () => {
  assert.equal((workspace.match(/<MagneticHapticRatingSelector/g) ?? []).length, 2);
  assert.match(workspace, /onChange=\{value=>setRatings/);
  assert.match(workspace, /onChange=\{value=>setIglRatings/);
  assert.match(workspace, /peer_evolution_save_submission/);
  assert.match(workspace, /peer_evolution_save_igl_ratings/);
  assert.doesNotMatch(workspace, /from\(["']peer_evolution_(days|assignments|submissions)["']\)/);
});

test("selector visual system uses existing onyx/cyan tokens and accessible focus states", () => {
  assert.match(selectorCss, /--brand-onyx-900/);
  assert.match(selectorCss, /--brand-cyan-300/);
  assert.match(selectorCss, /:focus-visible/);
  assert.match(selectorCss, /prefers-reduced-motion:reduce/);
  assert.match(selectorCss, /min-height:68px/);
  assert.match(selectorCss, /flex:0 0 48px/);
  assert.match(workspaceCss, /--cyan/);
});

test("rating feedback adds no preference controls to the evaluation surface", () => {
  assert.doesNotMatch(workspace, /mhre-feedback-settings|SELECTOR FEEDBACK|Haptics <b>|Sound <b>/);
  assert.match(selectorCss, /max-width:100%/);
  assert.match(selectorCss, /@media\(max-width:420px\)/);
});

test("MHRE does not introduce backend schema, RPC, scoring or submission changes", () => {
  assert.match(workspace, /peer_evolution_save_submission/);
  assert.match(workspace, /peer_evolution_save_igl_ratings/);
  assert.match(workspace, /const payload = Object\.fromEntries/);
  assert.match(workspace, /Number\(value\)/);
  assert.match(workspace, /ratedCount!==8/);
  assert.match(workspace, /iglRatedCount!==3/);
});

test("unanswered selector highlights the centered midpoint without selecting or displaying a score", () => {
  assert.ok(selector.includes("useState<number | null>(selected ?? 5)"));
  assert.ok(selector.includes('<strong>{selected === null ? "—" : String(selected).padStart(2, "0")}</strong>'));
  assert.ok(selector.includes('className={`mhre-number ${preview === index ? "is-preview" : ""}`}'));
  assert.doesNotMatch(selector, /selected === index \\? "is-selected"/);
  assert.ok(selector.includes('centerIndex(selected ?? 5, "auto")'));
});

test("rating rail has firm magnetic end stops and no horizontal progress line", () => {
  assert.match(selectorCss, /scroll-snap-stop:always/);
  assert.match(selectorCss, /overscroll-behavior-x:none/);
  assert.doesNotMatch(selector, /mhre-rail-track|mhre-rail-progress/);
  assert.doesNotMatch(selectorCss, /mhre-rail-track|mhre-rail-progress/);
});

test("edge ratings 0 and 10 have real scrollable end caps and can be centered",()=>{
  assert.match(selector,/mhre-edge-spacer/);
  assert.match(selector,/ResizeObserver\(updateEdgeSpace\)/);
  assert.match(selector,/rail\.scrollWidth - rail\.clientWidth/);
  assert.match(selector,/cellWidth/);
  assert.match(selectorCss,/\.mhre-edge-spacer/);
  assert.match(selectorCss,/scroll-snap-stop:always/);
});

test("reminder operations are reachable from Settings and removed from the Daily Evaluation workspace",()=>{
  assert.match(app,/"Reminder Settings"/);
  assert.match(app,/onClick=\{\(\)=>setSection\("Reminder Settings"\)\}/);
  assert.match(app,/section==="Reminder Settings"/);
  assert.match(app,/Back to Settings/);
  assert.doesNotMatch(workspace,/<PeerDailyEvaluationOperations/);
  assert.match(operations,/Only the Team Owner can change reminder times or enabled slots/);
  assert.match(operations,/settings\.can_edit\|\|saving/);
});


test("mouse can drag the horizontal rail and wheel/trackpad input moves it horizontally", () => {
  assert.match(selector, /handlePointerDown/);
  assert.match(selector, /event\.pointerType !== "mouse"/);
  assert.match(selector, /if \(!drag\.captured\)[\s\S]*?setPointerCapture/);
  assert.match(selector, /if \(drag\.captured && rail\?\.hasPointerCapture/);
  assert.match(selector, /handlePointerMove/);
  assert.match(selector, /startScrollLeft - delta/);
  assert.match(selector, /onWheel=\{handleWheel\}/);
  assert.match(selector, /event\.preventDefault\(\)/);
  assert.match(selector, /rail\.scrollLeft \+= delta/);
  assert.match(selector, /suppressClickRef/);
  assert.match(selector, /captured: false/);
  assert.match(selectorCss, /\.mhre-rail\.is-mouse-dragging/);
  assert.match(selectorCss, /cursor:grabbing/);
});

test("mouse drag support does not replace native touch pan or change the committed rating contract", () => {
  assert.match(selector, /event\.pointerType !== "mouse"/);
  assert.match(selectorCss, /touch-action:pan-x pan-y/);
  assert.match(selector, /onPointerCancel=\{handlePointerCancel\}/);
  assert.match(selector, /centerIndex\(restore\)/);
  assert.match(selector, /onChange\(String\(safeValue\)\)/);
  assert.match(selector, /const MIN = 0/);
  assert.match(selector, /const MAX = 10/);
});

test("haptic pulses are softened while optional failure-safe feedback remains", () => {
  assert.match(selector, /navigator\.vibrate\(locked \? 5 : 2\)/);
  assert.match(selector, /if \(!enabled/);
  assert.match(selector, /catch \{/);
  assert.match(selector, /playTick\(sharedAudioContext, soundEnabled/);
});
