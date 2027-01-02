import { chromium } from "playwright";
import { spawn } from "node:child_process";

const server = spawn("npm", ["run", "dev", "--", "--host", "127.0.0.1"], { stdio: "ignore" });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch("http://127.0.0.1:5173/strat-room-map-preview")).ok) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Vite not ready");

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:5173/strat-room-map-preview");
  await page.waitForFunction(() => {
    const image = document.querySelector(".src-map-world img");
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  }, { timeout: 20000 });

  const stage = page.locator(".src-map-stage");
  const canvas = page.locator("canvas");
  const bounds = await stage.boundingBox();
  if (!bounds || bounds.width < 300 || bounds.height < 250) throw new Error("Map stage invalid");

  // Observe native input delivery independently from React's handlers.
  await stage.evaluate((element) => {
    const counts = { down: 0, move: 0, up: 0, cancel: 0, pointerTypes: [] };
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) {
      element.addEventListener(type, event => {
        counts[type.slice(7)]++;
        counts.pointerTypes.push({ type, pointerType: event.pointerType, pointerId: event.pointerId });
      }, true);
    }
    (window).__stratPointerDiagnostics = counts;
  });

  await page.mouse.move(bounds.x + bounds.width * 0.35, bounds.y + bounds.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * 0.55, bounds.y + bounds.height * 0.6, { steps: 12 });
  await page.mouse.up();

  await page.waitForTimeout(250);
  const diagnostics = await page.evaluate(() => {
    const stageElement = document.querySelector(".src-map-stage");
    const canvasElement = document.querySelector("canvas");
    const footer = document.querySelector(".src-map-footer");
    const context = canvasElement instanceof HTMLCanvasElement ? canvasElement.getContext("2d") : null;
    let nonTransparentPixels = 0;
    if (context && canvasElement) {
      const pixels = context.getImageData(0, 0, canvasElement.width, canvasElement.height).data;
      for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) nonTransparentPixels++;
    }
    return {
      events: (window).__stratPointerDiagnostics,
      stage: stageElement ? (() => { const r = stageElement.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; })() : null,
      canvas: canvasElement ? { width:canvasElement.width, height:canvasElement.height, cssWidth:canvasElement.getBoundingClientRect().width, cssHeight:canvasElement.getBoundingClientRect().height } : null,
      footer: footer?.textContent?.trim() ?? null,
      nonTransparentPixels,
      errors: window.__stratRuntimeErrors ?? []
    };
  });
  if (!diagnostics.events?.down || !diagnostics.events?.move || !diagnostics.events?.up) {
    throw new Error("Native pointer events did not complete: " + JSON.stringify(diagnostics));
  }
  if (!diagnostics.footer?.includes("1 local strokes")) {
    throw new Error("Pointer events arrived but no stroke was committed: " + JSON.stringify(diagnostics));
  }
  const expectedCanvasWidth = Math.round(diagnostics.canvas.cssWidth * (await page.evaluate(() => window.devicePixelRatio || 1)));
  const expectedCanvasHeight = Math.round(diagnostics.canvas.cssHeight * (await page.evaluate(() => window.devicePixelRatio || 1)));
  if (diagnostics.canvas.width !== expectedCanvasWidth || diagnostics.canvas.height !== expectedCanvasHeight) {
    throw new Error("Canvas backing store does not match its displayed size: " + JSON.stringify(diagnostics));
  }
  if (!diagnostics.nonTransparentPixels) {
    throw new Error("Stroke committed but canvas rendered no pixels: " + JSON.stringify(diagnostics));
  }

  const zoomLabel = page.locator(".src-map-footer span").nth(1);
  const beforeZoom = await zoomLabel.innerText();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((previous) => {
    const label = document.querySelectorAll(".src-map-footer span")[1];
    return label && label.textContent?.trim() !== previous;
  }, beforeZoom, { timeout: 2000 }).catch(async () => {
    const state = await page.evaluate(() => ({
      zoom: document.querySelectorAll(".src-map-footer span")[1]?.textContent,
      stage: document.querySelector(".src-map-stage")?.getBoundingClientRect().toJSON()
    }));
    throw new Error("Wheel zoom did not update zoom state: " + JSON.stringify({ beforeZoom, state, errors }));
  });
  await page.getByRole("button", { name: "Undo" }).click();
  if (!(await page.locator(".src-map-footer").innerText()).includes("0 local strokes")) throw new Error("Undo failed");


  // Verify every original map asset against its declared source dimensions.
  const mapSelect = page.locator(".src-phase3-header select");
  const mapOptions = await mapSelect.locator("option").evaluateAll(options => options.map(o => ({ value:o.value, label:o.textContent?.trim() })));
  if (mapOptions.length !== 7) throw new Error("Expected all seven map choices, found " + mapOptions.length);
  for (const option of mapOptions) {
    await mapSelect.selectOption(option.value);
    await page.waitForFunction(() => {
      const image = document.querySelector(".src-map-world img");
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    }, { timeout: 20000 });
    const dimensions = await page.locator(".src-map-world img").evaluate(image => ({ width:image.naturalWidth, height:image.naturalHeight, alt:image.alt }));
    const manifest = await page.locator(".src-map-toolbar strong").innerText();
    const expected = await mapSelect.locator("option:checked").evaluate(option => ({ width:Math.round(Number(option.dataset.width) * Math.min(1,2048 / Math.max(Number(option.dataset.width),Number(option.dataset.height)))), height:Math.round(Number(option.dataset.height) * Math.min(1,2048 / Math.max(Number(option.dataset.width),Number(option.dataset.height)))) }));
    if (dimensions.width !== expected.width || dimensions.height !== expected.height) {
      throw new Error("Map dimensions mismatch for " + option.label + ": " + JSON.stringify({ dimensions, expected, manifest }));
    }
  }

  // Verify the optimized asset can fail without making the map unusable.
  await page.route("**/maps/optimized/**", route => route.abort());
  await page.reload();
  await page.waitForFunction(() => {
    const image = document.querySelector(".src-map-world img");
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0 && image.currentSrc.includes("/maps/full-map/");
  }, { timeout: 20000 });
  await page.unroute("**/maps/optimized/**");

  // Exercise actual touch input through Chromium's CDP touch dispatcher.
  await mapSelect.selectOption(mapOptions[0].value);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled:true, maxTouchPoints:2 });
  const touchBounds = await stage.boundingBox();
  const point = (x,y) => ({ x:Math.round(touchBounds.x+x*touchBounds.width), y:Math.round(touchBounds.y+y*touchBounds.height), id:1, radiusX:2, radiusY:2, force:1 });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchStart", touchPoints:[point(.35,.4)] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchMove", touchPoints:[point(.45,.5)] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  await page.waitForTimeout(150);
  const afterOneFinger = await page.locator(".src-map-footer").innerText();
  if (!afterOneFinger.includes("1 local strokes")) throw new Error("One-finger touch did not draw: " + afterOneFinger);
  const beforePinch = await page.locator(".src-map-footer span").nth(1).innerText();
  await cdp.send("Input.dispatchTouchEvent", { type:"touchStart", touchPoints:[point(.35,.4),{...point(.65,.6),id:2}] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchMove", touchPoints:[point(.25,.3),{...point(.75,.7),id:2}] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  await page.waitForTimeout(150);
  const afterPinch = await page.locator(".src-map-footer").innerText();
  const afterPinchZoom = await page.locator(".src-map-footer span").nth(1).innerText();
  if (!afterPinch.includes("1 local strokes")) throw new Error("Two-finger pinch incorrectly created a stroke: " + afterPinch);
  if (afterPinchZoom === beforePinch) throw new Error("Two-finger pinch did not change zoom");
  // Chromium's CDP mouse dispatcher does not create PointerEvents with pointerType="pen".
  // Dispatch a real PointerEvent sequence for the pen path, while keeping the palm contact
  // as trusted Chromium touch input. Stub only pointer capture (not the React handlers).
  await page.setViewportSize({ width:768, height:1024 });
  const penBounds = await stage.boundingBox();
  const penPoint = (x,y) => ({ x:Math.round(penBounds.x+x*penBounds.width), y:Math.round(penBounds.y+y*penBounds.height) });
  const tabletTouchBounds = await stage.boundingBox();
  const tabletTouchPoint = (x,y) => ({ x:Math.round(tabletTouchBounds.x+x*tabletTouchBounds.width), y:Math.round(tabletTouchBounds.y+y*tabletTouchBounds.height), id:1, radiusX:2, radiusY:2, force:1 });
  await stage.evaluate((element) => {
    const counts = { down:0, move:0, up:0, cancel:0, pointerTypes:[] };
    for (const type of ["pointerdown","pointermove","pointerup","pointercancel"]) {
      element.addEventListener(type, event => {
        counts[type.slice(7)]++;
        counts.pointerTypes.push({ type, pointerType:event.pointerType, pointerId:event.pointerId });
      }, true);
    }
    (window).__stratPointerDiagnostics = counts;
    element.setPointerCapture = () => {};
    element.releasePointerCapture = () => {};
  });
  const dispatchPen = async (type, point, buttons) => stage.evaluate((element, data) => {
    const event = new PointerEvent(data.type, {
      bubbles:true, cancelable:true, pointerId:77, pointerType:"pen",
      isPrimary:true, button:data.type==="pointerdown"?0:-1, buttons:data.buttons,
      clientX:data.point.x, clientY:data.point.y, pressure:data.buttons?0.5:0
    });
    element.dispatchEvent(event);
  }, { type, point:penPoint(point[0],point[1]), buttons });
  await dispatchPen("pointerdown",[.32,.38],1);
  await dispatchPen("pointermove",[.48,.52],1);
  await cdp.send("Input.dispatchTouchEvent", { type:"touchStart", touchPoints:[tabletTouchPoint(.62,.42)] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchMove", touchPoints:[tabletTouchPoint(.7,.5)] });
  await cdp.send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  await dispatchPen("pointerup",[.48,.52],0);
  await page.waitForTimeout(150);
  const afterPenAndPalm = await page.locator(".src-map-footer").innerText();
  const penDiagnostics = await page.evaluate(() => (window).__stratPointerDiagnostics);
  const sawPenDown = penDiagnostics?.pointerTypes?.some(event => event.type==="pointerdown" && event.pointerType==="pen");
  if (!sawPenDown || !afterPenAndPalm.includes("2 local strokes")) throw new Error("Pen stroke was lost or palm touch interfered: " + JSON.stringify({ footer:afterPenAndPalm, pointerEvents:penDiagnostics }));
  await cdp.detach();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileBounds = await stage.boundingBox();
  if (!mobileBounds || mobileBounds.width < 300 || mobileBounds.height < 250) throw new Error("Mobile stage collapsed");
  if (errors.length) throw new Error(errors.join("; "));
  console.log("Phase 3 map canvas browser checks PASS.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
