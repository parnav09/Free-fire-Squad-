import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const engines = [chromium, firefox, webkit];
const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 800, height: 360 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
for (const engine of engines) {
  const browser = await engine.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: viewports[0] });
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:5173/tests/strat-meet-smoke.html");
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      const result = await page.evaluate(async () => {
        const focus = await import("/src/lib/strat-meet/focus-marker.ts");
        let stage = document.getElementById("focus-marker-test-stage");
        if (!stage) {
          stage = document.createElement("div");
          stage.id = "focus-marker-test-stage";
          document.body.append(stage);
        }
        const size = Math.max(120, Math.min(400, innerWidth - 80, innerHeight - 80));
        Object.assign(stage.style, {
          position: "absolute", left: ((innerWidth - size) / 2) + "px",
          top: ((innerHeight - size) / 2) + "px",
          width: size + "px", height: size + "px",
          transformOrigin: "center center",
          transform: "translate(28px, 16px) scale(1.5)",
        });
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
        engine.name() + " " + viewport.width + "x" + viewport.height + ": transformed map coordinates must remain normalized");
      assert.equal(result.outside, null, "out-of-bounds focus points must be rejected");
      assert.equal(result.validTouch, true);
      assert.equal(result.viewerDenied, false);
      assert.equal(result.multiTouchDenied, false);
      assert.equal(result.mouseDenied, false);
      assert.equal(result.early, false);
      assert.equal(result.elapsed, true);
      assert.equal(result.withinSlop, false);
      assert.equal(result.beyondSlop, true);
    }
    const peer = await context.newPage();
    await peer.goto("http://127.0.0.1:5173/tests/strat-meet-smoke.html");
    const setupClient = async (clientPage, actorId) => clientPage.evaluate(async ({ actorId }) => {
      const realtime = await import("/src/lib/strat-meet/realtime.ts");
      const ephemeral = await import("/src/lib/strat-meet/ephemeral.ts");
      const sessionId = "browser-focus-session";
      const bus = new BroadcastChannel("strat-meet:" + sessionId);
      const handlers = new Map();
      const fakeChannel = {
        on(type, filter, callback) {
          handlers.set(filter.event, callback);
          return this;
        },
        subscribe(callback) {
          callback("SUBSCRIBED");
          return this;
        },
        async send(message) {
          bus.postMessage({ event: message.event, payload: message.payload });
          return "ok";
        },
        presenceState() { return {}; },
        async unsubscribe() { bus.close(); return "ok"; },
      };
      bus.onmessage = message => handlers.get(message.data.event)?.({ payload: message.data.payload });
      const client = { channel: () => fakeChannel };
      window.__focusReceived = [];
      window.__focusChannel = realtime.createStratMeetChannel(
        client, sessionId, actorId, () => {}, () => {}, () => {}, undefined,
        event => { window.__focusReceived = ephemeral.upsertStratMeetEphemeralEvent(window.__focusReceived, event, actorId, sessionId); },
      );
      window.__focusSend = event => realtime.broadcastStratMeetEphemeral(window.__focusChannel, event);
    }, { actorId });
    await setupClient(page, "browser-owner");
    await setupClient(peer, "browser-viewer");
    const event = await page.evaluate(async () => {
      const now = Date.now();
      const focusEvent = {
        session_id: "browser-focus-session", event_id: "focus-event-1",
        actor_id: "browser-owner", user_id: "browser-owner",
        display_name: "Owner", player_number: 1, event_type: "focus",
        x: 0.35, y: 0.65, sent_at: new Date(now).toISOString(),
        expires_at: new Date(now + 4500).toISOString(),
      };
      await window.__focusSend(focusEvent);
      return focusEvent;
    });
    await peer.waitForFunction(() => window.__focusReceived?.length === 1);
    const received = await peer.evaluate(() => window.__focusReceived[0]);
    assert.equal(received.event_id, event.event_id, engine.name() + ": peer browser must receive the app's Focus Marker broadcast");
    assert.equal(received.x, 0.35);
    await page.evaluate(async focusEvent => window.__focusSend(focusEvent), event);
    await peer.waitForTimeout(50);
    const duplicateCount = await peer.evaluate(() => window.__focusReceived.length);
    assert.equal(duplicateCount, 1, engine.name() + ": duplicate Focus Marker delivery must not duplicate peer state");
    const staleAndExpired = await page.evaluate(async () => {
      const now = Date.now();
      const stale = {
        session_id: "browser-focus-session", event_id: "focus-event-old",
        actor_id: "browser-owner", user_id: "browser-owner",
        display_name: "Owner", player_number: 1, event_type: "focus",
        x: 0.1, y: 0.1, sent_at: new Date(now - 100).toISOString(),
        expires_at: new Date(now + 4400).toISOString(),
      };
      const expired = {
        ...stale, event_id: "focus-event-expired", x: 0.05, y: 0.05,
        sent_at: new Date(now - 5000).toISOString(),
        expires_at: new Date(now - 500).toISOString(),
      };
      await window.__focusSend(stale);
      await window.__focusSend(expired);
      return true;
    });
    assert.equal(staleAndExpired, true);
    await peer.waitForTimeout(50);
    const retained = await peer.evaluate(() => window.__focusReceived);
    assert.equal(retained.length, 1, engine.name() + ": stale and expired markers must not restore or replace the latest focus");
    assert.equal(retained[0].x, 0.35);
    await context.close();
    process.stdout.write(engine.name() + ": Focus Marker checks passed across eight viewports and two independent browser pages.\\n");
  } finally {
    await browser.close();
  }
}
