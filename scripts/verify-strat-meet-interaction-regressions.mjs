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
 assert.match(ui,/className="strat-desktop-more-panel"/);
 assert.match(css,/\.strat-desktop-more-panel\{display:grid;left:78px;right:auto;top:8px;\}/);
 assert.match(picker,/PRESET_COLORS=\[/);
 assert.match(picker,/strat-color-palette/);
 assert.match(css,/\.strat-color-palette \{ display:grid/);
});

test("map cards retain a visible hover lift and selection mode uses a plain Freehand label",async()=>{
 const ui=await read("../src/components/StratMeet.tsx");
 const css=await read("../src/components/StratMeet.css");
 assert.match(css,/@media \(hover:hover\) \{[\s\S]*?\.strat-map-card:hover \{ transform:translateY\(-4px\) scale\(1\.008\)/);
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
 const migration=await read("../supabase/migrations/20261214020000_strat_meet_dynamic_team_igl_authority.sql");
 assert.match(controls,/const isController=isOwner\|\|\(!!assignedIglId\?userId===assignedIglId:userId===session\?\.assigned_igl_id\)/);
 assert.match(migration,/setting_key='igl_user_id'[\s\S]*?nullif\(trim\(ts\.setting_value #>> '\{\}'\),' '\) = auth\.uid\(\)::text/);
 assert.match(migration,/s\.assigned_igl_id=auth\.uid\(\)[\s\S]*?not exists\(select 1 from public\.team_settings ts[\s\S]*?setting_key='igl_user_id'/);
 assert.match(migration,/v_current_igl_text=v_actor::text/);
 assert.match(migration,/p_user_id::text=v_current_igl_text/);
});
