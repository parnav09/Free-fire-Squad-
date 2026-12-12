import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const engines = [chromium, firefox, webkit];
for (const engine of engines) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await page.goto("http://127.0.0.1:5173/tests/strat-meet-smoke.html");
    const result = await page.evaluate(async () => {
      const focus = await import("/src/lib/strat-meet/focus-marker.ts");
      const stage = document.createElement("div");
      Object.assign(stage.style, {
        position: "absolute", left: "100px", top: "120px",
        width: "400px", height: "400px",
        transformOrigin: "center center",
        transform: "translate(28px, 16px) scale(1.5)",
      });
      document.body.append(stage);
      const bounds = stage.getBoundingClientRect();
      const point = focus.normalizeStratMeetFocusPoint(
        bounds.left + bounds.width * 0.25,
        bounds.top + bounds.height * 0.75,
        bounds,
      );
      const outside = focus.normalizeStratMeetFocusPoint(bounds.left - 0.1, bounds.top, bounds);
      const press = { pointerId: 11, x: 200, y: 300, mapX: 0.25, mapY: 0.75, startedAt: 100 };
      const eligibility = {
        pointerType: "touch", button: 0, pointerCount: 1,
        tool: "select", liveMeetingActive: true,
        canEditCanvas: true, isCanvasBackground: true,
      };
      return {
        point, outside,
        validTouch: focus.canStartStratMeetFocusMarker(eligibility),
        viewerDenied: focus.canStartStratMeetFocusMarker({ ...eligibility, canEditCanvas: false }),
        multiTouchDenied: focus.canStartStratMeetFocusMarker({ ...eligibility, pointerCount: 2 }),
        mouseDenied: focus.canStartStratMeetFocusMarker({ ...eligibility, pointerType: "mouse" }),
        early: focus.hasStratMeetFocusLongPressElapsed(press.startedAt, 549),
        elapsed: focus.hasStratMeetFocusLongPressElapsed(press.startedAt, 550),
        withinSlop: focus.shouldCancelStratMeetFocusPress(press, 11, 210, 300),
        beyondSlop: focus.shouldCancelStratMeetFocusPress(press, 11, 210.1, 300),
      };
    });
    assert.ok(result.point && Math.abs(result.point.x - 0.25) < 1e-8 && Math.abs(result.point.y - 0.75) < 1e-8,
      engine.name() + ": transformed map coordinates must remain normalized");
    assert.equal(result.outside, null, engine.name() + ": out-of-bounds focus points must be rejected");
    assert.equal(result.validTouch, true);
    assert.equal(result.viewerDenied, false);
    assert.equal(result.multiTouchDenied, false);
    assert.equal(result.mouseDenied, false);
    assert.equal(result.early, false);
    assert.equal(result.elapsed, true);
    assert.equal(result.withinSlop, false);
    assert.equal(result.beyondSlop, true);
    await page.close();
    process.stdout.write(engine.name() + ": Focus Marker coordinate, permission, threshold and movement checks passed.\\n");
  } finally {
    await browser.close();
  }
}
