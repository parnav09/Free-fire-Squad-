import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const baseUrl = "http://127.0.0.1:5173/tests/strat-meet-smoke.html";
const browser = await chromium.launch({ headless: true });
const pageErrors = [];

async function openGallery(page) {
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.locator(".strat-mode-full").click();
  await page.locator(".strat-map-card").first().waitFor();
  assert.equal(await page.locator(".strat-map-card").count(), 7);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".strat-map-image-wrap img")].every((image) => image.complete && image.naturalWidth > 0),
  );
}

try {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  desktop.on("pageerror", (error) => pageErrors.push(error.message));
  await desktop.goto(baseUrl, { waitUntil: "networkidle" });
  assert.equal(await desktop.locator(".strat-mode-card").count(), 2, "Entry screen must show exactly two mode cards.");
  assert.equal(await desktop.locator(".strat-mode-upcoming").getAttribute("aria-disabled"), "true");
  assert.equal(await desktop.locator(".strat-mode-upcoming").evaluate((node) => node.tagName), "DIV", "Drone View must remain non-interactive.");
  await desktop.locator(".strat-mode-full").click();
  assert.equal(await desktop.locator(".strat-map-card").count(), 7);
  await desktop.waitForFunction(() =>
    [...document.querySelectorAll(".strat-map-image-wrap img")].every((image) => image.complete && image.naturalWidth > 0),
  );
  const mapImageChecks = await desktop.locator(".strat-map-image-wrap img").evaluateAll((images) =>
    images.map((image) => ({ alt: image.alt, width: image.naturalWidth, height: image.naturalHeight, fit: getComputedStyle(image).objectFit })),
  );
  assert.deepEqual(mapImageChecks.map((item) => item.width).sort((a, b) => a - b), [938, 1000, 1024, 1024, 1024, 1024, 4096].sort((a, b) => a - b));
  assert.ok(mapImageChecks.every((item) => item.width === item.height && item.fit === "contain"));

  await desktop.locator(".strat-map-card").filter({ hasText: "Solara" }).click();
  const original = desktop.locator('img[alt="Solara original full map"]');
  await original.waitFor();
  await desktop.waitForFunction(() => {
    const image = document.querySelector('img[alt="Solara original full map"]');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth === 4096 && image.naturalHeight === 4096;
  });
  // Image.complete/naturalWidth can become true before React's onLoad handler
  // commits mapImageReady and the hydrated annotation layer. Wait for the
  // application-level ready state before exercising controls whose limits are
  // initialized by that handler.
  await desktop.locator(".strat-annotation-layer").waitFor({ state: "attached" });
  const zoomInButton=desktop.locator('[aria-label="Zoom in"]');
  await zoomInButton.waitFor({state:"visible"});
  assert.equal(await zoomInButton.isDisabled(),false,"Zoom in must be enabled after the selected map is hydrated.");
  assert.equal(await desktop.locator(".strat-map-viewport").evaluate((node) => getComputedStyle(node).overflow), "hidden");
  await zoomInButton.click();
  try {
    await desktop.waitForFunction(() => {
      const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
      if(!stage)return false;
      const matrix=new DOMMatrixReadOnly(getComputedStyle(stage).transform);
      return Math.abs(matrix.a-1.2)<.001;
    },{timeout:3000});
  } catch {
    const diagnostics=await desktop.evaluate(()=>{
      const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
      const button=document.querySelector('[aria-label="Zoom in"]');
      const label=document.querySelector(".strat-canvas-toolbar strong");
      const matrix=stage?new DOMMatrixReadOnly(getComputedStyle(stage).transform):null;
      return {
        stageStyle:stage?.getAttribute("style")??null,
        computedTransform:stage?getComputedStyle(stage).transform:null,
        transformOrigin:stage?getComputedStyle(stage).transformOrigin:null,
        computedScale:matrix?.a??null,
        zoomLabel:label?.textContent??null,
        zoomInDisabled:button instanceof HTMLButtonElement?button.disabled:null,
        mapImageReady:!!document.querySelector(".strat-annotation-layer"),
      };
    });
    throw new Error("Zoom in did not commit a 1.2 camera scale after map hydration. "+JSON.stringify(diagnostics));
  }
  const zoomScale=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().evaluate(node=>new DOMMatrixReadOnly(getComputedStyle(node).transform).a);
  assert.ok(Math.abs(zoomScale-1.2)<.001,"Zoom in must commit 1.2 scale; actual: "+zoomScale);

  // Fine-grained trackpad scroll pans the enlarged map; a physical mouse wheel zooms.
  // At a clamped zoom edge, ordinary page scrolling remains available.
  const wheelViewport = await desktop.locator(".strat-map-viewport").boundingBox();
  assert.ok(wheelViewport);
  const wheelPoint={x:wheelViewport.x+wheelViewport.width/2,y:wheelViewport.y+wheelViewport.height/2};
  const beforeTrackpadPan=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().getAttribute("style");
  const panBounds=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().evaluate((node)=>{
    const viewport=node.parentElement;
    const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return {
      x:matrix.e,y:matrix.f,
      maxX:Math.max(0,(node.clientWidth*1.2-viewport.clientWidth)/2),
      maxY:Math.max(0,(node.clientHeight*1.2-viewport.clientHeight)/2),
    };
  });
  // Pick a direction with available room, including the centered initial zoom state.
  const trackpadDelta=panBounds.maxY>1 ? (panBounds.y < 1 ? -15 : 15) : 0;
  const trackpadDeltaX=trackpadDelta===0&&panBounds.maxX>1 ? (panBounds.x < 1 ? -15 : 15) : 0;
  assert.ok(trackpadDelta!==0||trackpadDeltaX!==0,"Zoomed map must expose a pannable axis for this regression.");
  // Use Chromium's real wheel input path rather than dispatching a synthetic
  // WheelEvent; this exercises browser hit-testing and React's native wheel
  // listener exactly as a mouse wheel / trackpad gesture reaches the page.
  await desktop.mouse.move(wheelPoint.x,wheelPoint.y);
  await desktop.mouse.wheel(trackpadDeltaX,trackpadDelta);
  await desktop.waitForFunction((previous)=>Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null?.getAttribute("style")!==previous,beforeTrackpadPan);
  const afterTrackpadPan=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().getAttribute("style");
  assert.notEqual(afterTrackpadPan,beforeTrackpadPan,"Real wheel/trackpad input must translate the enlarged map.");
  const beforeFitGeometry=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().evaluate(node=>{
    const rect=node.getBoundingClientRect(),viewport=node.parentElement,view=viewport.getBoundingClientRect(),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return {rect:{left:rect.left,top:rect.top,width:rect.width,height:rect.height},matrix:{a:matrix.a,d:matrix.d,e:matrix.e,f:matrix.f},origin:getComputedStyle(node).transformOrigin,layout:{left:node.offsetLeft,top:node.offsetTop,width:node.offsetWidth,height:node.offsetHeight},viewport:{left:view.left,top:view.top,width:viewport.clientWidth,height:viewport.clientHeight}};
  });
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();
  await desktop.waitForFunction(()=>{const node=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(item=>item.getClientRects().length>0);return !!node&&Math.abs(new DOMMatrixReadOnly(getComputedStyle(node).transform).a-1)<.01;});
  const fitWheelStage=desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const fitWheelStyle=await fitWheelStage.getAttribute("style");
  const fitCenter=await fitWheelStage.evaluate(node=>{
    const stage=node.getBoundingClientRect(),viewport=node.parentElement,view=viewport.getBoundingClientRect();
    return {x:stage.left+stage.width/2-(view.left+viewport.clientLeft+viewport.clientWidth/2),y:stage.top+stage.height/2-(view.top+viewport.clientTop+viewport.clientHeight/2)};
  });
  const fitGeometry=await fitWheelStage.evaluate(node=>{
    const rect=node.getBoundingClientRect(),viewport=node.parentElement,view=viewport.getBoundingClientRect(),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform),parent=node.offsetParent;
    return {fitCenter:{x:rect.left+rect.width/2-(view.left+viewport.clientLeft+viewport.clientWidth/2),y:rect.top+rect.height/2-(view.top+viewport.clientTop+viewport.clientHeight/2)},offset:{x:matrix.e,y:matrix.f},scale:matrix.a,style:node.getAttribute("style"),zoomLabel:node.closest(".strat-map-viewport")?.parentElement?.querySelector(".strat-canvas-toolbar strong")?.textContent,layout:{left:node.offsetLeft,top:node.offsetTop,width:node.offsetWidth,height:node.offsetHeight},offsetParent:parent?.className,viewport:{left:view.left,top:view.top,clientLeft:viewport.clientLeft,clientTop:viewport.clientTop,width:viewport.clientWidth,height:viewport.clientHeight}};
  });
  assert.ok(Math.abs(fitCenter.x)<1&&Math.abs(fitCenter.y)<1,"Fit must center the actual map stage inside its viewport. "+JSON.stringify({beforeFitGeometry,fitGeometry}));
  const fitWheelPrevented=await desktop.evaluate(({x,y})=>{
    const target=document.querySelector(".strat-map-viewport");
    const event=new WheelEvent("wheel",{deltaY:360,bubbles:true,cancelable:true,clientX:x,clientY:y});
    target?.dispatchEvent(event);return event.defaultPrevented;
  },wheelPoint);
  assert.equal(fitWheelPrevented,false,"At 1x zoom, ordinary wheel must remain page scrolling.");
  assert.equal(await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().getAttribute("style"),fitWheelStyle,"At 1x zoom, ordinary wheel must not move the map.");
  const zoomAnchor={x:wheelPoint.x+10,y:wheelPoint.y+23};
  const mapPointAtAnchor=()=>desktop.evaluate(({x,y})=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null,bounds=stage.getBoundingClientRect();
    const matrix=new DOMMatrixReadOnly(getComputedStyle(stage).transform);
    return {x:(x-bounds.left-bounds.width/2)/matrix.a,y:(y-bounds.top-bounds.height/2)/matrix.a};
  },zoomAnchor);
  const anchorBefore=await mapPointAtAnchor();
  const anchorBeforeCamera=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().evaluate(node=>{
    const rect=node.getBoundingClientRect(),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform),viewport=node.parentElement,view=viewport.getBoundingClientRect();
    return {zoom:matrix.a,tx:matrix.e,ty:matrix.f,stageCenter:{x:rect.left+rect.width/2,y:rect.top+rect.height/2},viewportCenter:{x:view.left+viewport.clientLeft+viewport.clientWidth/2,y:view.top+viewport.clientTop+viewport.clientHeight/2},client:{width:viewport.clientWidth,height:viewport.clientHeight}};
  });
  const mouseWheelAnchorBefore=await mapPointAtAnchor();
  await desktop.mouse.move(zoomAnchor.x,zoomAnchor.y);
  await desktop.mouse.wheel(0,-120);
  await desktop.waitForFunction(() => Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%", "")) > 100, { timeout: 3000 });
  const mouseWheelZoom=Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%",""))/100;
  assert.ok(mouseWheelZoom>1,"A normal desktop mouse wheel must zoom the map without Ctrl.");
  const mouseWheelAnchorAfter=await mapPointAtAnchor();
  assert.ok(Math.abs(mouseWheelAnchorAfter.x-mouseWheelAnchorBefore.x)<1.5&&Math.abs(mouseWheelAnchorAfter.y-mouseWheelAnchorBefore.y)<1.5,"Mouse-wheel zoom must preserve the map point under the pointer.");
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();
  await desktop.waitForFunction(()=>{const node=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(item=>item.getClientRects().length>0);return !!node&&Math.abs(new DOMMatrixReadOnly(getComputedStyle(node).transform).a-1)<.01;});
  await desktop.keyboard.down("Control");
  await desktop.mouse.move(zoomAnchor.x,zoomAnchor.y);
  await desktop.mouse.wheel(0,-360);
  await desktop.keyboard.up("Control");
  await desktop.waitForFunction(() => Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%", "")) > 120, { timeout: 3000 });
  const wheelZoom = Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%", "")) / 100;
  assert.ok(wheelZoom > 1.2, "Ctrl+wheel must zoom smoothly beyond the button's first step.");
  const anchorAfter=await mapPointAtAnchor();
  const anchorAfterCamera=await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().evaluate(node=>{
    const rect=node.getBoundingClientRect(),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform),viewport=node.parentElement,view=viewport.getBoundingClientRect();
    return {zoom:matrix.a,tx:matrix.e,ty:matrix.f,stageCenter:{x:rect.left+rect.width/2,y:rect.top+rect.height/2},viewportCenter:{x:view.left+viewport.clientLeft+viewport.clientWidth/2,y:view.top+viewport.clientTop+viewport.clientHeight/2},client:{width:viewport.clientWidth,height:viewport.clientHeight}};
  });
  assert.ok(Math.abs(anchorAfter.x-anchorBefore.x)<1.5&&Math.abs(anchorAfter.y-anchorBefore.y)<1.5,"Ctrl+wheel zoom must preserve the map point under the pointer. Before: "+JSON.stringify({point:anchorBefore,camera:anchorBeforeCamera})+" after: "+JSON.stringify({point:anchorAfter,camera:anchorAfterCamera})+" anchor: "+JSON.stringify(zoomAnchor));
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();

  // Crosshair-only movement is presence traffic, never a camera gesture.
  const cursorStage = desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const cursorBounds = await cursorStage.boundingBox();
  assert.ok(cursorBounds);
  const beforeCursorOnly = await cursorStage.getAttribute("style");
  await desktop.mouse.move(cursorBounds.x + cursorBounds.width * .25, cursorBounds.y + cursorBounds.height * .25, { steps: 4 });
  await desktop.mouse.move(cursorBounds.x + cursorBounds.width * .75, cursorBounds.y + cursorBounds.height * .7, { steps: 5 });
  assert.equal(await cursorStage.getAttribute("style"), beforeCursorOnly, "Crosshair movement must never pan or zoom the map.");

  // A third pointer entering/leaving a live pinch must rebase the surviving pair.
  // Use Chromium's touch input pipeline so React receives trusted pointer sequences.
  const pinchStage = desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const pinchBounds = await pinchStage.boundingBox();
  assert.ok(pinchBounds);
  const pinchSession = await desktop.context().newCDPSession(desktop);
  const pointerTrace = await pinchStage.evaluate((node) => {
    const trace = [];
    node.__pinchTrace = trace;
    for (const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture","pointerleave"]) {
      node.addEventListener(type, (event) => trace.push({ type, id: event.pointerId, x: Math.round(event.clientX), y: Math.round(event.clientY), primary: event.isPrimary }), true);
    }
    return true;
  });
  await pinchSession.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const pinchCenterX = pinchBounds.x + pinchBounds.width / 2;
  const pinchCenterY = pinchBounds.y + pinchBounds.height / 2;
  const touch = (id, x) => ({ id, x, y: pinchCenterY, radiusX: 2, radiusY: 2, force: 1 });
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [touch(41, pinchCenterX - 60), touch(42, pinchCenterX + 60)],
  });
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [touch(41, pinchCenterX - 60), touch(42, pinchCenterX + 180)],
  });
  await desktop.waitForFunction(() => Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%", "")) > 190, { timeout: 3000 });
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [touch(41, pinchCenterX - 60), touch(42, pinchCenterX + 180), touch(43, pinchCenterX + 260)],
  });
  // CDP touchEnd receives the contact(s) being lifted, not the contacts that remain.
  // Passing the survivors here would end both fingers and make the following touchMove
  // synthesize two new pointerdowns, invalidating the rebase regression.
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [touch(41, pinchCenterX - 60)],
  });
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [touch(42, pinchCenterX + 170), touch(43, pinchCenterX + 260)],
  });
  try {
    await desktop.waitForFunction(() => {
      const zoom = Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%", "")) / 100;
      return zoom > 2.05 && zoom < 2.4;
    }, { timeout: 3000 });
  } catch {
    const observed = await pinchStage.evaluate((node) => ({
      zoom: document.querySelector(".strat-canvas-toolbar strong")?.textContent,
      pointers: node.__pinchTrace ?? [],
    }));
    throw new Error("Three-pointer pinch did not rebase correctly. Observed state: " + JSON.stringify(observed));
  }
  const rebasedZoom = Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%", "")) / 100;
  assert.ok(rebasedZoom > 2.05 && rebasedZoom < 2.4, "A small movement after one of three pointers leaves must continue from the rebased camera, not jump.");
  const beforeTwoFingerPanStyle=await pinchStage.getAttribute("style");
  await pinchSession.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [touch(42, pinchCenterX + 190), touch(43, pinchCenterX + 280)],
  });
  await desktop.waitForFunction(({previous,zoom})=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
    const currentZoom=Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%",""))/100;
    return stage?.getAttribute("style")!==previous&&Math.abs(currentZoom-zoom)<.02;
  },{previous:beforeTwoFingerPanStyle,zoom:rebasedZoom});
  const twoFingerPanZoom=Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%",""))/100;
  assert.ok(Math.abs(twoFingerPanZoom-rebasedZoom)<.02,"Two-finger translation must pan without changing pinch scale.");
  // When a pinch drops to one surviving touch, it must become a fresh one-finger
  // pan baseline at the current camera, with no inherited pinch jump.
  const beforeSingleTouchCamera=await pinchStage.evaluate(node=>{const m=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:m.e,y:m.f,zoom:m.a};});
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [touch(42,pinchCenterX+190)] });
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(43,pinchCenterX+300)] });
  await desktop.waitForFunction(({x,y})=>{
    const node=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null,m=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return Math.abs(m.e-x)>8||Math.abs(m.f-y)>8;
  },{x:beforeSingleTouchCamera.x,y:beforeSingleTouchCamera.y});
  const afterSingleTouchCamera=await pinchStage.evaluate(node=>{const m=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:m.e,y:m.f,zoom:m.a};});
  assert.ok(Math.abs(afterSingleTouchCamera.zoom-beforeSingleTouchCamera.zoom)<.02,"A surviving single touch must pan without changing pinch zoom.");
  assert.ok(Math.abs(Math.hypot(afterSingleTouchCamera.x-beforeSingleTouchCamera.x,afterSingleTouchCamera.y-beforeSingleTouchCamera.y)-20)<4,"A surviving touch must continue from a fresh baseline without a camera jump.");
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [touch(43,pinchCenterX+300)] });

  // Losing capture from one pinch contact must rebase the remaining touch into
  // a single-pointer pan without retaining the old pinch baseline.
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(61,pinchCenterX-50),touch(62,pinchCenterX+50)] });
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(61,pinchCenterX-78),touch(62,pinchCenterX+78)] });
  const capturePointerIds=await pinchStage.evaluate(node=>(node.__pinchTrace??[]).filter(event=>event.type==="pointerdown").slice(-2).map(event=>event.id));
  assert.equal(capturePointerIds.length,2,"The active pinch must expose both browser pointer IDs.");
  const beforePinchCaptureLoss=await pinchStage.evaluate(node=>{const m=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:m.e,y:m.f,zoom:m.a};});
  await pinchStage.evaluate((node,pointerId)=>node.dispatchEvent(new PointerEvent("lostpointercapture",{bubbles:true,cancelable:false,pointerId,pointerType:"touch",button:0,buttons:0})),capturePointerIds[0]);
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [touch(61,pinchCenterX-78)] });
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(62,pinchCenterX+98)] });
  await desktop.waitForFunction(({x,y})=>{
    const node=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null,m=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return Math.abs(m.e-x)>8||Math.abs(m.f-y)>8;
  },{x:beforePinchCaptureLoss.x,y:beforePinchCaptureLoss.y});
  const afterPinchCaptureLoss=await pinchStage.evaluate(node=>{const m=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:m.e,y:m.f,zoom:m.a};});
  assert.ok(Math.abs(afterPinchCaptureLoss.zoom-beforePinchCaptureLoss.zoom)<.02,"Lost capture during pinch must not leave a stale pinch scale baseline.");
  assert.ok(Math.abs(Math.hypot(afterPinchCaptureLoss.x-beforePinchCaptureLoss.x,afterPinchCaptureLoss.y-beforePinchCaptureLoss.y)-20)<4,"The remaining touch must continue with a fresh pan baseline after lost capture.");
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [touch(62,pinchCenterX+98)] });

  // Cancel an active pinch, then reuse both pointer IDs for a fresh pinch.
  const beforePinchCancelZoom=Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%",""))/100;
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(51,pinchCenterX-48),touch(52,pinchCenterX+48)] });
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(51,pinchCenterX-82),touch(52,pinchCenterX+82)] });
  await desktop.waitForFunction(value=>Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%",""))/100>value+.15,beforePinchCancelZoom);
  const cancelledTouchPointerIds=await pinchStage.evaluate(node=>(node.__pinchTrace??[]).filter(event=>event.type==="pointerdown").slice(-2).map(event=>event.id));
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  const afterPinchCancelStyle=await pinchStage.getAttribute("style");
  for(const pointerId of cancelledTouchPointerIds){
    await pinchStage.evaluate((node,args)=>node.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,pointerId:args.id,pointerType:"touch",button:0,buttons:0,clientX:args.x,clientY:args.y})),{id:pointerId,x:pinchCenterX,y:pinchCenterY});
  }
  assert.equal(await pinchStage.getAttribute("style"),afterPinchCancelStyle,"A cancelled pinch must not continue responding to orphaned pointer moves.");
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();
  const afterPinchCancelZoom=Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%",""))/100;
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(51,pinchCenterX-48),touch(52,pinchCenterX+48)] });
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(51,pinchCenterX-78),touch(52,pinchCenterX+78)] });
  await desktop.waitForFunction(value=>Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%",""))/100>value+.1,afterPinchCancelZoom);
  await pinchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pinchSession.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await pinchSession.detach();
  // At an enlarged zoom, mouse pan must stay inside the map's true bounds.
  const zoomedStage=desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const zoomedBounds=await zoomedStage.boundingBox();
  assert.ok(zoomedBounds);
  await desktop.mouse.move(zoomedBounds.x+zoomedBounds.width/2,zoomedBounds.y+zoomedBounds.height/2);
  await desktop.mouse.down({button:"middle"});
  await desktop.mouse.move(zoomedBounds.x+zoomedBounds.width/2+5000,zoomedBounds.y+zoomedBounds.height/2+5000,{steps:4});
  await desktop.mouse.up({button:"middle"});
  const boundedCamera=await zoomedStage.evaluate(node=>{
    const viewport=node.closest(".strat-map-viewport"),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    const stageRect=node.getBoundingClientRect(),viewportRect=viewport.getBoundingClientRect();
    const scaledWidth=node.clientWidth*matrix.a,scaledHeight=node.clientHeight*matrix.a;
    // Match the production camera contract: a zoomed square map may be smaller
    // than a wide viewport, in which case the remaining whitespace is a valid
    // bounded travel range. Include the stage's responsive layout-center delta.
    const travelX=scaledWidth<viewport.clientWidth&&matrix.a>1.001
      ?(viewport.clientWidth-scaledWidth)/2:Math.max(0,(scaledWidth-viewport.clientWidth)/2);
    const travelY=scaledHeight<viewport.clientHeight&&matrix.a>1.001
      ?(viewport.clientHeight-scaledHeight)/2:Math.max(0,(scaledHeight-viewport.clientHeight)/2);
    const centerDeltaX=stageRect.left-matrix.e+node.clientWidth*matrix.a/2-(viewportRect.left+viewport.clientWidth/2);
    const centerDeltaY=stageRect.top-matrix.f+node.clientHeight*matrix.a/2-(viewportRect.top+viewport.clientHeight/2);
    return {x:matrix.e,y:matrix.f,minX:-travelX-centerDeltaX,maxX:travelX-centerDeltaX,minY:-travelY-centerDeltaY,maxY:travelY-centerDeltaY};
  });
  assert.ok(boundedCamera.x>=boundedCamera.minX-1&&boundedCamera.x<=boundedCamera.maxX+1&&boundedCamera.y>=boundedCamera.minY-1&&boundedCamera.y<=boundedCamera.maxY+1,"Repeated pan must never fling the map beyond its responsive, zoom-aware clamped bounds.");
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();

  const rapidPointerStage=desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const rapidPointerBounds=await rapidPointerStage.boundingBox();
  assert.ok(rapidPointerBounds);
  const rapidPointerStyle=await rapidPointerStage.getAttribute("style");
  for(let index=0;index<5;index++){
    await desktop.mouse.move(rapidPointerBounds.x+rapidPointerBounds.width/2,rapidPointerBounds.y+rapidPointerBounds.height/2);
    await desktop.mouse.down();
    await desktop.mouse.up();
  }
  assert.equal(await rapidPointerStage.getAttribute("style"),rapidPointerStyle,"Rapid down/up sequences must not leave stale pan state or shift the camera.");
  // Lifecycle cancellation assertions require real legal camera travel. Fit zoom
  // intentionally clamps all pan deltas to zero, so start this matrix slightly enlarged.
  await desktop.locator('.strat-canvas-toolbar button[aria-label="Zoom in"]').click();
  await desktop.locator('.strat-canvas-toolbar button[aria-label="Zoom in"]').click();

  // Explicit cancellation/lost-capture recovery, including pointer-ID reuse.
  const lifecycleStage=desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const lifecycleBox=await lifecycleStage.boundingBox();
  assert.ok(lifecycleBox);
  const lifecycleOrigin={x:lifecycleBox.x+lifecycleBox.width/2,y:lifecycleBox.y+lifecycleBox.height/2};
  // These manually dispatched events exercise React cleanup fallbacks only.
  // They are untrusted and cannot create a browser active-pointer state or native capture;
  // the separate lost-capture test below uses real Playwright mouse input and UA capture.
  const dispatchStagePointer=(type,id,point,button=1)=>lifecycleStage.evaluate((node,args)=>{
    node.dispatchEvent(new PointerEvent(args.type,{bubbles:true,cancelable:true,pointerId:args.id,pointerType:"mouse",button:args.button,buttons:args.type==="pointerup"||args.type==="pointercancel"||args.type==="lostpointercapture"?0:args.button===1?4:1,clientX:args.point.x,clientY:args.point.y,relatedTarget:args.type==="pointerout"?document.body:null}));
  },{type,id,point,button});
  const waitForCameraChange=async(previous,message)=>desktop.waitForFunction(value=>Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null?.getAttribute("style")!==value,previous,{timeout:3000}).catch(()=>{throw new Error(message);});
  // Camera-lifecycle tests must move toward legal camera travel, not assume a
  // fixed screen direction that may already be clamped after an earlier gesture.
  const panEndFrom=async(start,dx=24,dy=16)=>{
    const delta=await lifecycleStage.evaluate(node=>{
      const viewport=node.closest(".strat-map-viewport"),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
      const stageRect=node.getBoundingClientRect(),viewportRect=viewport.getBoundingClientRect();
      const travelX=matrix.a>1.001&&node.clientWidth*matrix.a<viewport.clientWidth?(viewport.clientWidth-node.clientWidth*matrix.a)/2:Math.max(0,(node.clientWidth*matrix.a-viewport.clientWidth)/2);
      const travelY=matrix.a>1.001&&node.clientHeight*matrix.a<viewport.clientHeight?(viewport.clientHeight-node.clientHeight*matrix.a)/2:Math.max(0,(node.clientHeight*matrix.a-viewport.clientHeight)/2);
      const centerX=stageRect.left-matrix.e+node.clientWidth*matrix.a/2-(viewportRect.left+viewport.clientWidth/2);
      const centerY=stageRect.top-matrix.f+node.clientHeight*matrix.a/2-(viewportRect.top+viewport.clientHeight/2);
      const minX=-travelX-centerX,maxX=travelX-centerX,minY=-travelY-centerY,maxY=travelY-centerY;
      return {x:matrix.e>minX+1?-1:matrix.e<maxX-1?1:0,y:matrix.f>minY+1?-1:matrix.f<maxY-1?1:0};
    });
    if(!delta.x&&!delta.y)throw new Error("Camera has no legal pan travel; lifecycle regression must start above fit zoom.");
    return {x:start.x+(delta.x?delta.x*dx:0),y:start.y+(delta.y?delta.y*dy:0)};
  };
  const beforeMiddlePan=await lifecycleStage.getAttribute("style");
  const firstPanEnd=await panEndFrom(lifecycleOrigin,38,24);
  await dispatchStagePointer("pointerdown",801,lifecycleOrigin);
  await dispatchStagePointer("pointermove",801,firstPanEnd);
  await waitForCameraChange(beforeMiddlePan,"Middle-button pan did not move before pointer-cancel regression.");
  await dispatchStagePointer("pointercancel",801,firstPanEnd);
  const afterPanCancel=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",801,{x:firstPanEnd.x+180,y:firstPanEnd.y+120});
  assert.equal(await lifecycleStage.getAttribute("style"),afterPanCancel,"A cancelled pointer must not continue moving the camera.");
  const reuseStart={x:lifecycleOrigin.x+8,y:lifecycleOrigin.y+8};
  const reuseEnd=await panEndFrom(reuseStart,30,18);
  await dispatchStagePointer("pointerdown",801,reuseStart);
  await dispatchStagePointer("pointermove",801,reuseEnd);
  await waitForCameraChange(afterPanCancel,"Reusing a pointer ID after cancellation must start from a fresh pan baseline.");
  await dispatchStagePointer("pointerup",801,reuseEnd);

  // Space+primary pan cancellation must clear its pointer baseline.
  await desktop.mouse.move(lifecycleOrigin.x,lifecycleOrigin.y);
  await desktop.keyboard.down("Space");
  const beforeSpaceCancel=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointerdown",807,lifecycleOrigin,0);
  const spacePanEnd=await panEndFrom(lifecycleOrigin,24,16);
  await dispatchStagePointer("pointermove",807,spacePanEnd,0);
  await waitForCameraChange(beforeSpaceCancel,"Space+primary drag did not begin a pan.");
  await dispatchStagePointer("pointercancel",807,spacePanEnd,0);
  const afterSpaceCancel=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",807,{x:lifecycleOrigin.x+170,y:lifecycleOrigin.y+120},0);
  assert.equal(await lifecycleStage.getAttribute("style"),afterSpaceCancel,"Pointer cancellation during Space-pan must clear the active pan baseline.");
  await desktop.keyboard.up("Space");

  // Leaving the board without capture invalidates the pending gesture. Choose
  // deltas toward the current camera-bounds midpoint so the test remains valid
  // at both fit zoom and enlarged zoom, regardless of prior pan history.
  const beforePointerLeave=await lifecycleStage.getAttribute("style");
  const leaveDelta=await lifecycleStage.evaluate(node=>{
    const viewport=node.closest(".strat-map-viewport"),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    const stageRect=node.getBoundingClientRect(),viewportRect=viewport.getBoundingClientRect();
    const centerX=stageRect.left-matrix.e+node.clientWidth*matrix.a/2-(viewportRect.left+viewport.clientWidth/2);
    const centerY=stageRect.top-matrix.f+node.clientHeight*matrix.a/2-(viewportRect.top+viewport.clientHeight/2);
    return {x:matrix.e>=-centerX?-22:22,y:matrix.f>=-centerY?-14:14};
  });
  await lifecycleStage.evaluate(node=>{node.setPointerCapture=()=>{throw new DOMException("test disables native capture for this pointer","NotFoundError");};});
  const leaveStart={x:lifecycleOrigin.x,y:lifecycleOrigin.y};
  const leaveEnd={x:leaveStart.x+leaveDelta.x,y:leaveStart.y+leaveDelta.y};
  await dispatchStagePointer("pointerdown",808,leaveStart);
  await dispatchStagePointer("pointermove",808,leaveEnd);
  await waitForCameraChange(beforePointerLeave,"Pointer-leave regression did not establish an active pan.");
  await dispatchStagePointer("pointerout",808,{x:leaveEnd.x+200,y:leaveEnd.y+150});
  // Camera writes are frame-coalesced; settle any already-scheduled paint
  // before taking the post-cancellation baseline.
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterPointerLeave=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",808,{x:leaveEnd.x+240,y:leaveEnd.y+190});
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await lifecycleStage.getAttribute("style"),afterPointerLeave,"Leaving the board without capture must invalidate the pending gesture.");
  await lifecycleStage.evaluate(node=>{delete node.setPointerCapture;});
  const leaveReuseStart={x:lifecycleOrigin.x+5,y:lifecycleOrigin.y+5};
  const leaveReuseDelta=await lifecycleStage.evaluate(node=>{
    const viewport=node.closest(".strat-map-viewport"),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
    const stageRect=node.getBoundingClientRect(),viewportRect=viewport.getBoundingClientRect();
    const centerX=stageRect.left-matrix.e+node.clientWidth*matrix.a/2-(viewportRect.left+viewport.clientWidth/2);
    const centerY=stageRect.top-matrix.f+node.clientHeight*matrix.a/2-(viewportRect.top+viewport.clientHeight/2);
    return {x:matrix.e>=-centerX?-22:22,y:matrix.f>=-centerY?-12:12};
  });
  const leaveReuseEnd={x:leaveReuseStart.x+leaveReuseDelta.x,y:leaveReuseStart.y+leaveReuseDelta.y};
  await dispatchStagePointer("pointerdown",808,leaveReuseStart);
  await dispatchStagePointer("pointermove",808,leaveReuseEnd);
  await waitForCameraChange(afterPointerLeave,"Reusing a pointer ID after uncaptured pointerleave must start a fresh pan.");
  await dispatchStagePointer("pointerup",808,leaveReuseEnd);

  const beforeLostCapture=await lifecycleStage.getAttribute("style");
  await lifecycleStage.evaluate(node=>{
    window.__stratMeetLostCapturePointer=null;
    node.addEventListener("pointerdown",event=>{window.__stratMeetLostCapturePointer=event.pointerId;},{capture:true,once:true});
    node.addEventListener("lostpointercapture",event=>{window.__stratMeetLostCaptureEvent={pointerId:event.pointerId,isTrusted:event.isTrusted};},{capture:true});
  });
  await desktop.mouse.move(lifecycleOrigin.x,lifecycleOrigin.y);
  await desktop.mouse.down({button:"middle"});
  const lostCapturePanEnd=await panEndFrom(lifecycleOrigin,29,18);
  await desktop.mouse.move(lostCapturePanEnd.x,lostCapturePanEnd.y,{steps:2});
  await waitForCameraChange(beforeLostCapture,"A real middle-button pointer sequence did not establish an active pan.");
  const capturedPointerId=await desktop.evaluate(()=>window.__stratMeetLostCapturePointer);
  assert.equal(typeof capturedPointerId,"number","The browser must expose the real mouse pointer ID.");
  assert.equal(await lifecycleStage.evaluate((node,id)=>node.hasPointerCapture(id),capturedPointerId),true,"The browser must establish native pointer capture for the active pan.");
  await lifecycleStage.evaluate((node,id)=>node.releasePointerCapture(id),capturedPointerId);
  // Pointer-capture override changes are processed before the next pointer event.
  await desktop.mouse.move(lostCapturePanEnd.x+7,lostCapturePanEnd.y+6);
  await desktop.waitForFunction(()=>window.__stratMeetLostCaptureEvent?.isTrusted===true);
  assert.equal(await desktop.evaluate(()=>window.__stratMeetLostCaptureEvent.pointerId),capturedPointerId,"Native lostpointercapture must belong to the active pointer.");
  await desktop.mouse.up({button:"middle"});
  const afterLostCapture=await lifecycleStage.getAttribute("style");
  await desktop.mouse.move(lostCapturePanEnd.x+160,lostCapturePanEnd.y+100);
  assert.equal(await lifecycleStage.getAttribute("style"),afterLostCapture,"Lost pointer capture must clear the old pan baseline.");
  await desktop.mouse.move(lifecycleOrigin.x+4,lifecycleOrigin.y+4);
  await desktop.mouse.down({button:"middle"});
  const reusedPanEnd=await panEndFrom(lifecycleOrigin,22,12);
  await desktop.mouse.move(reusedPanEnd.x,reusedPanEnd.y,{steps:2});
  await waitForCameraChange(afterLostCapture,"A new real pan after lost capture must use a fresh baseline.");
  const reusedPointerId=await desktop.evaluate(()=>window.__stratMeetLostCapturePointer);
  assert.equal(reusedPointerId,capturedPointerId,"The browser mouse pointer ID must be reused for the fresh gesture.");
  await desktop.mouse.up({button:"middle"});

  const beforeBlur=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointerdown",803,lifecycleOrigin);
  const blurPanEnd=await panEndFrom(lifecycleOrigin,24,15);
  await dispatchStagePointer("pointermove",803,blurPanEnd);
  await waitForCameraChange(beforeBlur,"Window-blur regression did not establish an active pan.");
  await desktop.evaluate(()=>window.dispatchEvent(new Event("blur")));
  // Blur may arrive between a pointer sample and its scheduled paint. Let the
  // cancellation boundary settle before taking the stable camera baseline.
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterBlur=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",803,{x:lifecycleOrigin.x+190,y:lifecycleOrigin.y+140});
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await lifecycleStage.getAttribute("style"),afterBlur,"Window blur must invalidate the active pointer sequence.");
  const blurRecoveryStart={x:lifecycleOrigin.x+5,y:lifecycleOrigin.y+5},blurRecoveryEnd=await panEndFrom(blurRecoveryStart,22,12);
  await dispatchStagePointer("pointerdown",803,blurRecoveryStart);
  await dispatchStagePointer("pointermove",803,blurRecoveryEnd);
  await waitForCameraChange(afterBlur,"A new gesture after window blur must use the current camera.");
  await dispatchStagePointer("pointerup",803,blurRecoveryEnd);

  const beforeHidden=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointerdown",805,lifecycleOrigin);
  const hiddenPanEnd=await panEndFrom(lifecycleOrigin,22,14);
  await dispatchStagePointer("pointermove",805,hiddenPanEnd);
  await waitForCameraChange(beforeHidden,"Visibility regression did not establish an active pan.");
  await desktop.evaluate(()=>{
    Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  // Visibility changes cancel input immediately, while any camera paint
  // queued before the transition still drains through the frame coalescer.
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterHidden=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",805,{x:lifecycleOrigin.x+170,y:lifecycleOrigin.y+120});
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await lifecycleStage.getAttribute("style"),afterHidden,"A hidden-tab transition must invalidate the active pointer sequence.");
  await desktop.evaluate(()=>{
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hiddenRecoveryStart={x:lifecycleOrigin.x+5,y:lifecycleOrigin.y+5},hiddenRecoveryEnd=await panEndFrom(hiddenRecoveryStart,22,12);
  await dispatchStagePointer("pointerdown",805,hiddenRecoveryStart);
  await dispatchStagePointer("pointermove",805,hiddenRecoveryEnd);
  await waitForCameraChange(afterHidden,"A new gesture after visibility recovery must use the current camera.");
  await dispatchStagePointer("pointerup",805,hiddenRecoveryEnd);

  // A viewport resize invalidates the old geometry and any active pointer baseline.
  await dispatchStagePointer("pointerdown",804,lifecycleOrigin);
  await desktop.setViewportSize({width:1280,height:800});
  await desktop.waitForFunction(()=>document.querySelector(".strat-map-viewport")?.clientWidth>0&&window.innerWidth===1280);
  // ResizeObserver updates camera bounds asynchronously; sample after its frame commits.
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterResizeCamera=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",804,{x:lifecycleOrigin.x+150,y:lifecycleOrigin.y+90});
  assert.equal(await lifecycleStage.getAttribute("style"),afterResizeCamera,"A resize must invalidate an in-flight pointer baseline.");
  const resizeRecoveryStart={x:lifecycleOrigin.x+5,y:lifecycleOrigin.y+5},resizeRecoveryEnd=await panEndFrom(resizeRecoveryStart,22,12);
  await dispatchStagePointer("pointerdown",804,resizeRecoveryStart);
  await dispatchStagePointer("pointermove",804,resizeRecoveryEnd);
  await waitForCameraChange(afterResizeCamera,"A gesture after resize must use refreshed viewport geometry.");
  await dispatchStagePointer("pointerup",804,resizeRecoveryEnd);

  // A late image-load event must invalidate active pointer state and retain a
  // centered/clamped camera; the next pointer sequence starts from that camera.
  const beforeLateImageLoad=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointerdown",806,lifecycleOrigin);
  const imageLoadPanEnd=await panEndFrom(lifecycleOrigin,24,16);
  await dispatchStagePointer("pointermove",806,imageLoadPanEnd);
  await waitForCameraChange(beforeLateImageLoad,"Image-load regression did not establish an active pan.");
  await desktop.locator('img[alt="Solara original full map"]').evaluate(node=>node.dispatchEvent(new Event("load")));
  // React schedules the image-load camera recalculation; observe the settled
  // geometry/camera before taking the post-load cancellation baseline.
  await desktop.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterLateImageLoad=await lifecycleStage.getAttribute("style");
  await dispatchStagePointer("pointermove",806,{x:lifecycleOrigin.x+180,y:lifecycleOrigin.y+120});
  assert.equal(await lifecycleStage.getAttribute("style"),afterLateImageLoad,"Map image completion must invalidate the old pointer baseline.");
  const imageRecoveryStart={x:lifecycleOrigin.x+5,y:lifecycleOrigin.y+5},imageRecoveryEnd=await panEndFrom(imageRecoveryStart,22,12);
  await dispatchStagePointer("pointerdown",806,imageRecoveryStart);
  await dispatchStagePointer("pointermove",806,imageRecoveryEnd);
  await waitForCameraChange(afterLateImageLoad,"A new gesture after image load must start from the refreshed camera.");
  await dispatchStagePointer("pointerup",806,imageRecoveryEnd);
  await desktop.setViewportSize({width:1440,height:900});

  const stageBox = await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().boundingBox();
  assert.ok(stageBox);
  await desktop.mouse.move(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(stageBox.x + stageBox.width / 2 + 36, stageBox.y + stageBox.height / 2 + 22, { steps: 3 });
  await desktop.mouse.up();
  assert.match(await desktop.locator(".strat-map-viewport:visible .strat-map-stage").first().getAttribute("style"), /translate\(/);
  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();

  const stage = desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const viewport = desktop.locator(".strat-map-viewport");
  const fitStyle = await stage.getAttribute("style");
  const gestureBox = await stage.boundingBox();
  assert.ok(gestureBox);
  await desktop.mouse.click(gestureBox.x+gestureBox.width/2,gestureBox.y+gestureBox.height/2);
  assert.equal(await stage.getAttribute("style"),fitStyle,"A normal left click in Select mode must not move the camera.");

  // Right-click must not be interpreted as a pan gesture.
  await desktop.mouse.move(gestureBox.x + gestureBox.width / 2, gestureBox.y + gestureBox.height / 2);
  await desktop.mouse.down({ button: "right" });
  await desktop.mouse.move(gestureBox.x + gestureBox.width / 2 + 42, gestureBox.y + gestureBox.height / 2 + 26, { steps: 3 });
  await desktop.mouse.up({ button: "right" });
  assert.equal(await stage.getAttribute("style"), fitStyle, "Right-click must never translate the map.");
  assert.equal(await desktop.locator(".strat-board-context-menu").count(),1,"Right-click must open the in-board context menu.");
  await desktop.locator('.strat-board-context-menu [role="menuitem"]').filter({hasText:"Cancel"}).click();
  assert.equal(await desktop.locator(".strat-board-context-menu").count(),0,"Cancel must dismiss the in-board context menu.");

  // Middle-button drag is a dedicated map-pan gesture regardless of selected tool.
  await desktop.mouse.move(gestureBox.x + gestureBox.width / 2, gestureBox.y + gestureBox.height / 2);
  await desktop.mouse.down({ button: "middle" });
  await desktop.mouse.move(gestureBox.x + gestureBox.width / 2 + 34, gestureBox.y + gestureBox.height / 2 + 18, { steps: 3 });
  await desktop.mouse.up({ button: "middle" });
  assert.notEqual(await stage.getAttribute("style"), fitStyle, "Middle-button drag must pan the map.");

  await desktop.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" }).click();
  const beforeSpacePan = await stage.getAttribute("style");
  const spaceBox = await stage.boundingBox();
  assert.ok(spaceBox);
  await desktop.mouse.move(spaceBox.x + spaceBox.width / 2, spaceBox.y + spaceBox.height / 2);
  await desktop.keyboard.down("Space");
  await desktop.mouse.down();
  await desktop.mouse.move(spaceBox.x + spaceBox.width / 2 + 31, spaceBox.y + spaceBox.height / 2 + 21, { steps: 3 });
  await desktop.mouse.up();
  await desktop.keyboard.up("Space");
  assert.notEqual(await stage.getAttribute("style"), beforeSpacePan, "Space + primary drag must pan the map.");

  // Releasing Space while the primary pointer remains down must not leave the
  // modifier latched for the next, ordinary primary-button gesture. Zoom in
  // first so the camera has travel available even if the preceding pan hit a clamp.
  await desktop.locator('[aria-label="Zoom in"]').click();
  const beforeSpaceRelease=await stage.getAttribute("style");
  const releaseBox=await stage.boundingBox();assert.ok(releaseBox);
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2,releaseBox.y+releaseBox.height/2);
  await desktop.keyboard.down("Space");
  await desktop.mouse.down();
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2+18,releaseBox.y+releaseBox.height/2+12,{steps:2});
  await waitForCameraChange(beforeSpaceRelease,"Space-release regression did not establish an active pan.");
  await desktop.keyboard.up("Space");
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2+34,releaseBox.y+releaseBox.height/2+24,{steps:2});
  await desktop.mouse.up();
  const afterSpaceRelease=await stage.getAttribute("style");
  assert.notEqual(afterSpaceRelease,beforeSpaceRelease,"The active Space-pan gesture must remain valid until its pointer is released.");

  // Losing window focus while Space is held must cancel the gesture and clear
  // the modifier; the captured pointer may still deliver moves, but cannot pan.
  const beforeSpaceBlur=await stage.getAttribute("style");
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2,releaseBox.y+releaseBox.height/2);
  await desktop.keyboard.down("Space");
  await desktop.mouse.down();
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2+20,releaseBox.y+releaseBox.height/2+14,{steps:2});
  await waitForCameraChange(beforeSpaceBlur,"Space-blur regression did not establish an active pan.");
  await desktop.evaluate(()=>window.dispatchEvent(new Event("blur")));
  const afterSpaceBlur=await stage.getAttribute("style");
  await desktop.mouse.move(releaseBox.x+releaseBox.width/2+110,releaseBox.y+releaseBox.height/2+100);
  assert.equal(await stage.getAttribute("style"),afterSpaceBlur,"Window blur while Space is held must terminate the active pan.");
  await desktop.mouse.up();
  await desktop.keyboard.up("Space");

  // Escape must abort an active pan even when Select is already the current tool.
  const beforeEscapePan=await stage.getAttribute("style");
  const escapeBox=await stage.boundingBox();assert.ok(escapeBox);
  await desktop.mouse.move(escapeBox.x+escapeBox.width/2,escapeBox.y+escapeBox.height/2);
  await desktop.mouse.down({button:"middle"});
  await desktop.mouse.move(escapeBox.x+escapeBox.width/2+20,escapeBox.y+escapeBox.height/2+12,{steps:2});
  await waitForCameraChange(beforeEscapePan,"Escape regression did not establish an active middle-button pan.");
  await desktop.locator(".strat-map-viewport").focus();
  await desktop.keyboard.press("Escape");
  const afterEscapePan=await stage.getAttribute("style");
  await desktop.mouse.move(escapeBox.x+escapeBox.width/2+100,escapeBox.y+escapeBox.height/2+90);
  assert.equal(await stage.getAttribute("style"),afterEscapePan,"Escape must terminate an active pan immediately.");
  await desktop.mouse.up({button:"middle"});


  const pinTool = desktop.locator('.strat-tool-rail button[title="Add pin"]');
  const pinToolHitTest = await pinTool.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return { toolZIndex: getComputedStyle(button.parentElement).zIndex, hitIsTool: hit === button || button.contains(hit) };
  });
  assert.equal(pinToolHitTest.hitIsTool, true, "The transformed canvas must never intercept map-tool clicks.");
  await pinTool.click();
  let box = await stage.boundingBox();
  await desktop.mouse.click(box.x + box.width * 0.32, box.y + box.height * 0.34);
  assert.equal(await desktop.locator(".strat-annotation-pin").count(), 1);
  const pinMarker = desktop.locator(".strat-annotation-pin").first();
  await pinMarker.click();
  assert.equal(await desktop.locator(".strat-selected-type").textContent(), "PIN", "Select must open the selected pin editor.");
  const pinBefore = await pinMarker.boundingBox();
  assert.ok(pinBefore);
  await desktop.mouse.move(pinBefore.x + pinBefore.width / 2, pinBefore.y + pinBefore.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(pinBefore.x + pinBefore.width / 2 + 28, pinBefore.y + pinBefore.height / 2 + 18, { steps: 3 });
  await desktop.mouse.up();
  const pinAfter = await pinMarker.boundingBox();
  assert.ok(pinAfter && (Math.abs(pinAfter.x - pinBefore.x) > 15 || Math.abs(pinAfter.y - pinBefore.y) > 10), "A selected pin must be draggable to a new map position.");

  // After Space keyup, a normal primary drag on a selected object must move the
  // object rather than being misclassified as a camera pan.
  const cameraBeforePlainDrag=await stage.getAttribute("style");
  const pinBeforePlainDrag=await pinMarker.boundingBox();assert.ok(pinBeforePlainDrag);
  await desktop.mouse.move(pinBeforePlainDrag.x+pinBeforePlainDrag.width/2,pinBeforePlainDrag.y+pinBeforePlainDrag.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(pinBeforePlainDrag.x+pinBeforePlainDrag.width/2+22,pinBeforePlainDrag.y+pinBeforePlainDrag.height/2+16,{steps:2});
  await desktop.mouse.up();
  const pinAfterPlainDrag=await pinMarker.boundingBox();
  assert.equal(await stage.getAttribute("style"),cameraBeforePlainDrag,"A released Space modifier must not turn a normal object drag into camera pan.");
  assert.ok(pinAfterPlainDrag&&Math.abs(pinAfterPlainDrag.x-pinBeforePlainDrag.x)>10,"The ordinary primary drag must remain an annotation edit after Space is released.");

  // A cancelled annotation drag is an abort, not a successful pointer-up.
  const cancelStart=await pinMarker.boundingBox();
  const cancelAnchor=await pinMarker.evaluate(node=>({left:node.style.left,top:node.style.top}));
  assert.ok(cancelStart);
  assert.ok(cancelAnchor.left&&cancelAnchor.top,"The annotation must expose its normalized anchor before cancellation.");
  const cancelCenter={x:cancelStart.x+cancelStart.width/2,y:cancelStart.y+cancelStart.height/2};
  await pinMarker.evaluate(node=>{
    node.addEventListener("pointerdown",event=>{window.__stratMeetCancelPointerId=event.pointerId;},{capture:true,once:true});
  });
  await desktop.mouse.move(cancelCenter.x,cancelCenter.y);
  await desktop.mouse.down();
  await desktop.mouse.move(cancelCenter.x+54,cancelCenter.y+32,{steps:4});
  await desktop.waitForFunction(({x,y})=>{
    const node=document.querySelector(".strat-annotation-pin");
    if(!node)return false;const rect=node.getBoundingClientRect();
    return Math.abs(rect.x-x)>20||Math.abs(rect.y-y)>15;
  },{x:cancelStart.x,y:cancelStart.y});
  const cancelledPointerId=await desktop.evaluate(()=>window.__stratMeetCancelPointerId);
  assert.equal(typeof cancelledPointerId,"number","The real pointer ID must be captured for cancellation recovery.");
  // Annotation drags capture on the annotation button itself. Deliver
  // pointercancel to that owner, then release capture so the browser's
  // lostpointercapture cleanup path is exercised as part of the same sequence.
  const ownsCancelledPointer=await pinMarker.evaluate((node,pointerId)=>node.hasPointerCapture(pointerId),cancelledPointerId);
  assert.equal(ownsCancelledPointer,true,"The dragged annotation must own native pointer capture before cancellation.");
  await pinMarker.evaluate((node,{pointerId,x,y})=>{
    node.dispatchEvent(new PointerEvent("pointercancel",{bubbles:true,cancelable:true,pointerId,pointerType:"mouse",button:0,buttons:0,clientX:x,clientY:y}));
    if(node.hasPointerCapture(pointerId))node.releasePointerCapture(pointerId);
  },{pointerId:cancelledPointerId,x:cancelCenter.x+54,y:cancelCenter.y+32});
  await desktop.mouse.up();
  await desktop.waitForFunction(({left,top})=>{
    const node=document.querySelector(".strat-annotation-pin");
    return !!node&&node.style.left===left&&node.style.top===top;
  },cancelAnchor);
  const afterCancelledAnchor=await pinMarker.evaluate(node=>({left:node.style.left,top:node.style.top}));
  assert.deepEqual(afterCancelledAnchor,cancelAnchor,"Pointer cancellation must roll back the normalized annotation anchor without committing it.");

  // Switching tools during an annotation drag must roll back only that gesture.
  // Compare the normalized map anchor, not the visual bounding box: compact pin
  // labels may expand on pointer-down without moving the underlying annotation.
  const beforeToolCancel=await pinMarker.evaluate(node=>({left:node.style.left,top:node.style.top}));
  const beforeToolCancelBox=await pinMarker.boundingBox();
  assert.ok(beforeToolCancelBox);
  await desktop.mouse.move(beforeToolCancelBox.x+beforeToolCancelBox.width/2,beforeToolCancelBox.y+beforeToolCancelBox.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(beforeToolCancelBox.x+beforeToolCancelBox.width/2+42,beforeToolCancelBox.y+beforeToolCancelBox.height/2+26,{steps:3});
  await desktop.waitForFunction(({left,top})=>{
    const node=document.querySelector(".strat-annotation-pin");if(!node)return false;
    return node.style.left!==left||node.style.top!==top;
  },beforeToolCancel);
  await desktop.locator('.strat-tool-rail button[title="More tools"]').evaluate(node=>node.click());
  const textToolInMore=desktop.locator(".strat-desktop-more-panel button").filter({hasText:"Text label"});
  await textToolInMore.waitFor({state:"visible"});
  await textToolInMore.evaluate(node=>node.click());
  await desktop.waitForSelector("#strat-text");
  await desktop.waitForFunction(({left,top})=>{
    const node=document.querySelector(".strat-annotation-pin");if(!node)return false;
    return node.style.left===left&&node.style.top===top;
  },beforeToolCancel);
  await desktop.mouse.up();
  await desktop.locator('.strat-tool-rail button[title="Select and move"]').click();

  await desktop.locator('.strat-tool-rail button[title="Assign player"]').click();
  await desktop.locator("#strat-player").selectOption("member-1");
  const playerStageBox=await stage.boundingBox();
  const playerViewportBox=await viewport.boundingBox();
  assert.ok(playerStageBox&&playerViewportBox);
  const visibleLeft=Math.max(playerStageBox.x,playerViewportBox.x);
  const visibleTop=Math.max(playerStageBox.y,playerViewportBox.y);
  const visibleRight=Math.min(playerStageBox.x+playerStageBox.width,playerViewportBox.x+playerViewportBox.width);
  const visibleBottom=Math.min(playerStageBox.y+playerStageBox.height,playerViewportBox.y+playerViewportBox.height);
  assert.ok(visibleRight>visibleLeft&&visibleBottom>visibleTop,"The map stage must intersect the visible viewport.");
  const playerCanvasPoint=await desktop.evaluate(({left,top,right,bottom})=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
    const image=stage?.querySelector("img");
    for(const [fx,fy] of [[.78,.78],[.78,.22],[.22,.78],[.22,.22],[.62,.82],[.82,.62]]){
      const x=left+(right-left)*fx,y=top+(bottom-top)*fy,target=document.elementFromPoint(x,y);
      if(target===stage||target===image)return{x,y};
    }
    return null;
  },{left:visibleLeft,top:visibleTop,right:visibleRight,bottom:visibleBottom});
  assert.ok(playerCanvasPoint,"The browser test must choose an unobstructed canvas point away from existing objects.");
  const playerSelection=await desktop.locator("#strat-player").inputValue();
  await desktop.mouse.click(playerCanvasPoint.x,playerCanvasPoint.y);
  const playerMarkerCount=await desktop.locator(".strat-annotation-player").count();
  const playerStatus=await desktop.locator(".strat-status").textContent().catch(()=> "");
  assert.equal(playerMarkerCount,1,`Player marker was not placed; selected player=${playerSelection}; status=${playerStatus}`);
  const playerMarker = desktop.locator(".strat-annotation-player").first();
  await playerMarker.click();
  const playerSize = desktop.getByLabel("Player marker size");
  assert.equal(await playerSize.inputValue(), "1");
  const playerBeforeSize = await playerMarker.boundingBox();
  const playerBeforeStyle = await playerMarker.getAttribute("style");
  await playerSize.focus();
  for (let step = 0; step < 6; step += 1) await playerSize.press("ArrowRight");
  await desktop.waitForFunction(() => document.querySelector('input[aria-label="Player marker size"]')?.value === "1.6");
  const playerAfterSize = await playerMarker.boundingBox();
  const playerAfterStyle = await playerMarker.getAttribute("style");
  const playerSizeDiagnostics=await playerMarker.evaluate(node=>({style:node.getAttribute("style"),rect:node.getBoundingClientRect().toJSON(),text:node.textContent}));
  const scaleFromStyle=(value)=>Number(value?.match(/scale\(([-\d.]+)/)?.[1]??0);
  const playerBeforeCenter=playerBeforeSize?{x:playerBeforeSize.x+playerBeforeSize.width/2,y:playerBeforeSize.y+playerBeforeSize.height/2}:null;
  const playerAfterCenter=playerAfterSize?{x:playerAfterSize.x+playerAfterSize.width/2,y:playerAfterSize.y+playerAfterSize.height/2}:null;
  assert.ok(playerBeforeCenter&&playerAfterCenter&&scaleFromStyle(playerAfterStyle)>scaleFromStyle(playerBeforeStyle)&&Math.hypot(playerAfterCenter.x-playerBeforeCenter.x,playerAfterCenter.y-playerBeforeCenter.y)<2, "Player marker scale must increase while its visual center remains fixed. "+JSON.stringify({before:playerBeforeSize,after:playerAfterSize,beforeStyle:playerBeforeStyle,afterStyle:playerAfterStyle,input:await playerSize.inputValue(),diagnostics:playerSizeDiagnostics}));

  // Secondary tools are intentionally grouped under the desktop More menu.
  await desktop.locator('.strat-tool-rail button[title="More tools"]').click();
  const addTextTool=desktop.locator('.strat-desktop-more-panel button').filter({hasText:"Text label"});
  await addTextTool.click();
  await desktop.waitForFunction(()=>document.querySelector("#strat-text")!==null);
  const textInput=desktop.locator("#strat-text");
  await textInput.fill("North Hold\nFallback Route");
  await desktop.waitForFunction(()=>document.querySelector("#strat-text")?.value==="North Hold\nFallback Route");
  const textStageBox=await stage.boundingBox(),textViewportBox=await viewport.boundingBox();
  assert.ok(textStageBox&&textViewportBox);
  const textVisible={left:Math.max(textStageBox.x,textViewportBox.x),top:Math.max(textStageBox.y,textViewportBox.y),right:Math.min(textStageBox.x+textStageBox.width,textViewportBox.x+textViewportBox.width),bottom:Math.min(textStageBox.y+textStageBox.height,textViewportBox.y+textViewportBox.height)};
  const textCanvasPoint=await desktop.evaluate(({left,top,right,bottom})=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null,image=stage?.querySelector("img");
    for(const [fx,fy] of [[.18,.18],[.82,.18],[.18,.82],[.82,.82],[.5,.15],[.15,.5]]){
      const x=left+(right-left)*fx,y=top+(bottom-top)*fy,target=document.elementFromPoint(x,y);
      if(target===stage||target===image)return{x,y};
    }
    return null;
  },textVisible);
  assert.ok(textCanvasPoint,"The browser test must choose an unobstructed text-placement canvas point.");
  await desktop.mouse.click(textCanvasPoint.x,textCanvasPoint.y);
  await desktop.waitForFunction(()=>document.querySelectorAll(".strat-text-marker").length===1);
  assert.equal(await desktop.locator(".strat-text-marker").count(), 1, await desktop.locator(".strat-status").textContent());
  const multilineMarker = desktop.locator(".strat-text-marker").first();
  assert.equal(await multilineMarker.evaluate((node) => getComputedStyle(node).whiteSpace), "pre-wrap", "Tactical labels must preserve user-entered line breaks.");
  assert.equal(await multilineMarker.innerText(), "North Hold\nFallback Route", "Multiline tactical labels must retain each line in the rendered object.");

  const draftKey = "squad-os:strat-meet:draft:v1:strat-meet-smoke-team:smoke-user:solara";
  await desktop.waitForFunction((key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    const annotations = Array.isArray(saved) ? saved : saved?.annotations;
    return Array.isArray(annotations) && annotations.length === 3;
  }, draftKey);

  // Layer selection, multi-object duplication, lock protection and collaborative undo/redo projection.
  await desktop.getByRole("button", { name: "Select all objects in Objects" }).click();
  assert.equal(await desktop.locator(".strat-annotation.is-selected").count(), 3, "Selecting a layer must select all its visible objects.");
  await desktop.getByLabel("Multi-select").check();
  const beforeMultiMove=await desktop.locator(".strat-annotation.is-selected").evaluateAll(nodes=>nodes.map(node=>({x:parseFloat(node.style.left),y:parseFloat(node.style.top)})));
  const multiDragTarget=desktop.locator(".strat-annotation-pin").first();
  const multiDragBox=await multiDragTarget.boundingBox();
  assert.ok(multiDragBox);
  await desktop.mouse.move(multiDragBox.x+multiDragBox.width/2,multiDragBox.y+multiDragBox.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(multiDragBox.x+multiDragBox.width/2+24,multiDragBox.y+multiDragBox.height/2+16,{steps:3});
  await desktop.mouse.up();
  const afterMultiMove=await desktop.locator(".strat-annotation.is-selected").evaluateAll(nodes=>nodes.map(node=>({x:parseFloat(node.style.left),y:parseFloat(node.style.top)})));
  assert.equal(afterMultiMove.length,3);
  const multiMoveDeltas=afterMultiMove.map((point,index)=>({x:point.x-beforeMultiMove[index].x,y:point.y-beforeMultiMove[index].y}));
  const referenceMultiDelta=multiMoveDeltas[0];
  assert.ok(Math.hypot(referenceMultiDelta.x,referenceMultiDelta.y)>.05&&multiMoveDeltas.every(delta=>Math.abs(delta.x-referenceMultiDelta.x)<.01&&Math.abs(delta.y-referenceMultiDelta.y)<.01),"Multi-select drag must apply one consistent non-zero normalized map-space delta to every selected object. "+JSON.stringify({before:beforeMultiMove,after:afterMultiMove,delta:multiMoveDeltas}));
  await desktop.getByRole("button", { name: "Duplicate", exact: true }).click();
  assert.equal(await desktop.locator(".strat-annotation").count(), 6, "Multi-object duplicate must preserve all selected objects.");
  assert.equal(await desktop.locator(".strat-annotation.is-selected").count(), 3, "Only the duplicated set should remain selected.");
  await desktop.getByRole("button", { name: "Lock selected" }).click();
  await desktop.getByRole("button", { name: "Unlock all" }).waitFor();
  const lockedCopies=desktop.locator(".strat-annotation[data-locked='true']");
  assert.equal(await lockedCopies.count(),3,"Lock selected must mark every duplicated object as locked.");
  const stageTransformBeforeLockedDrag=await desktop.locator(".strat-map-stage").getAttribute("style");
  for(let index=0;index<3;index++){
    const lockedCopy=lockedCopies.nth(index);
    const lockedBefore=await lockedCopy.evaluate(node=>({left:node.style.left,top:node.style.top,locked:node.getAttribute("data-locked")}));
    const lockedBox=await lockedCopy.boundingBox();
    assert.ok(lockedBox,"Each locked object must remain rendered and selectable.");
    assert.equal(lockedBefore.locked,"true");
    await desktop.mouse.move(lockedBox.x+lockedBox.width/2,lockedBox.y+lockedBox.height/2);
    await desktop.mouse.down();
    await desktop.mouse.move(lockedBox.x+lockedBox.width/2+35,lockedBox.y+lockedBox.height/2+25,{steps:3});
    await desktop.mouse.up();
    const lockedAfter=await lockedCopy.evaluate(node=>({left:node.style.left,top:node.style.top,locked:node.getAttribute("data-locked")}));
    assert.deepEqual(lockedAfter,lockedBefore,"Locked objects must preserve their normalized map anchor during pointer drag; compact labels may expand their visual bounding box.");
  }
  assert.equal(await desktop.locator(".strat-map-stage").getAttribute("style"),stageTransformBeforeLockedDrag,"Attempting to drag a locked object must not pan the map camera.");
  await desktop.locator(".strat-map-viewport").focus();
  await desktop.keyboard.press("Control+z");
  await desktop.getByRole("button", { name: "Lock selected" }).waitFor();
  await desktop.keyboard.press("Control+z");
  assert.equal(await desktop.locator(".strat-annotation").count(), 3, "Undo must remove the duplicate set without affecting original objects.");
  await desktop.keyboard.press("Control+y");
  assert.equal(await desktop.locator(".strat-annotation").count(), 6, "Redo must restore the duplicate set.");
  await desktop.keyboard.press("Control+y");
  await desktop.waitForFunction((key) => {
    const saved=JSON.parse(localStorage.getItem(key)||"{}");
    const rows=Array.isArray(saved)?saved:saved.annotations;
    return Array.isArray(rows)&&rows.filter(item=>item.label.endsWith(" copy")&&item.locked).length===3;
  },draftKey);
  await desktop.keyboard.press("Control+z");
  await desktop.keyboard.press("Control+z");
  assert.equal(await desktop.locator(".strat-annotation").count(), 3, "Undo after redo must return to the original object set.");

  await desktop.locator(".strat-export-button").click();
  await desktop.getByRole("button",{name:/Complete Image/}).click();
  await desktop.getByRole("button",{name:"Export Tactical Plan"}).click();
  const confirmExport=desktop.getByRole("button",{name:"Confirm & Export"});
  assert.equal(await confirmExport.isEnabled(),true,"A valid visible-map export must be confirmable.");
  await confirmExport.click();
  await desktop.waitForSelector(".strat-export-progress[aria-busy='false']",{timeout:120000});
  const exportTitle=await desktop.locator("#strat-export-progress-title").textContent();
  const exportFailure=await desktop.locator(".strat-export-progress-note").textContent().catch(()=>null);
  assert.equal(exportTitle,"Your export is ready",`Tactical export must finish before handoff: ${exportFailure??exportTitle}`);
  await desktop.evaluate(()=>Object.defineProperty(navigator,"share",{value:undefined,configurable:true}));
  const downloadPromise=desktop.waitForEvent("download");
  await desktop.getByRole("button",{name:"Save / Share Export"}).click();
  const download=await downloadPromise;
  const exportedPath = await download.path();
  assert.ok(exportedPath, "PNG export should create a downloadable file.");
  const png = await readFile(exportedPath);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 4096, "PNG export must retain the full original map width.");
  assert.ok(png.readUInt32BE(20) >= 4096, "Complete-image Smart layout must retain the full original map height while allowing additional tactical detail panels.");

  await desktop.reload({ waitUntil: "networkidle" });
  await desktop.locator(".strat-mode-full").click();
  await desktop.locator(".strat-map-card").filter({ hasText: "Solara" }).click();
  await desktop.locator(".strat-annotation").nth(2).waitFor();
  assert.equal(await desktop.locator(".strat-annotation").count(), 3, "Local draft must survive a page reload.");

  await desktop.goto(baseUrl + "?user=other-user", { waitUntil: "networkidle" });
  await desktop.locator(".strat-mode-full").click();
  await desktop.locator(".strat-map-card").filter({ hasText: "Solara" }).click();
  assert.equal(await desktop.locator(".strat-annotation").count(), 0, "A different signed-in user must not see another user's local draft.");

  await openGallery(desktop);
  await desktop.locator(".strat-map-card").filter({ hasText: "Kalahari" }).click();
  await desktop.waitForFunction(() => {
    const image = document.querySelector('img[alt="Kalahari original full map"]');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth === 1024;
  });
  const zoomIn = desktop.locator('[aria-label="Zoom in"]');
  for (let index = 0; index < 20 && !(await zoomIn.isDisabled()); index += 1) {
    await zoomIn.click();
  }
  assert.equal(await zoomIn.isDisabled(), true, "A 1024px source must stop zooming before the image is enlarged beyond its native pixel density.");
  const displayedZoom = Number((await desktop.locator(".strat-canvas-toolbar strong").textContent()).replace("%", "")) / 100;
  const nativeSourceWidth = await desktop.locator('img[alt="Kalahari original full map"]').evaluate(image => image.naturalWidth);
  const nativeSourceHeight = await desktop.locator('img[alt="Kalahari original full map"]').evaluate(image => image.naturalHeight);
  const renderedStageWidth = await desktop.locator(".strat-map-stage").first().evaluate(stage => stage.clientWidth);
  const sourceAwareCeiling = Math.max(1, Math.min(4, Math.min(nativeSourceWidth, nativeSourceHeight) / Math.max(1, renderedStageWidth)));
  assert.ok(
    displayedZoom >= 1 && displayedZoom <= sourceAwareCeiling + 0.03,
    `Kalahari zoom must respect its source-pixel ceiling (${sourceAwareCeiling.toFixed(2)}×); got ${displayedZoom.toFixed(2)}×.`
  );

  await desktop.locator(".strat-back-link").first().click();
  await desktop.locator(".strat-map-card").filter({ hasText: "Bermuda" }).last().click();
  assert.equal(await desktop.locator(".strat-annotation").count(), 0, "Different maps must not share local drafts.");

  // SVG route handles must be true pointer targets, remain Select-only, and
  // support freeform lasso selection using the same normalized geometry.
  const svgStage=desktop.locator(".strat-map-viewport:visible .strat-map-stage").first();
  const svgBounds=await svgStage.boundingBox();
  assert.ok(svgBounds);
  await desktop.locator('.strat-tool-rail button[title="Draw route"]').click();
  await desktop.mouse.click(svgBounds.x+svgBounds.width*.62,svgBounds.y+svgBounds.height*.62);
  await desktop.mouse.click(svgBounds.x+svgBounds.width*.78,svgBounds.y+svgBounds.height*.72);
  await desktop.getByRole("button",{name:"Finish route"}).click();
  const routePath=desktop.locator(".strat-annotation-layer svg g path").first();
  const routePathBounds=await routePath.boundingBox();
  assert.ok(routePathBounds);
  const routePanStart={x:routePathBounds.x+routePathBounds.width/2,y:routePathBounds.y+routePathBounds.height/2};
  const beforeSvgMiddlePan=await svgStage.getAttribute("style");
  await desktop.mouse.move(routePanStart.x,routePanStart.y);
  await desktop.mouse.down({button:"middle"});
  await desktop.mouse.move(routePanStart.x+28,routePanStart.y+17,{steps:3});
  await desktop.mouse.up({button:"middle"});
  assert.notEqual(await svgStage.getAttribute("style"),beforeSvgMiddlePan,"Middle-button pan must work when starting on an SVG route.");
  await desktop.locator(".strat-canvas-toolbar button").filter({hasText:"Fit"}).click();
  const routePathAfterFit=await routePath.boundingBox();
  assert.ok(routePathAfterFit);
  const spaceStart={x:routePathAfterFit.x+routePathAfterFit.width/2,y:routePathAfterFit.y+routePathAfterFit.height/2};
  const beforeSvgSpacePan=await svgStage.getAttribute("style");
  await desktop.locator(".strat-map-viewport").focus();
  await desktop.keyboard.down("Space");
  await desktop.mouse.move(spaceStart.x,spaceStart.y);
  await desktop.mouse.down();
  await desktop.mouse.move(spaceStart.x+26,spaceStart.y+16,{steps:3});
  await desktop.mouse.up();
  await desktop.keyboard.up("Space");
  assert.notEqual(await svgStage.getAttribute("style"),beforeSvgSpacePan,"Space+left pan must work when starting on an SVG route.");
  await desktop.locator(".strat-canvas-toolbar button").filter({hasText:"Fit"}).click();
  const routeHandles=desktop.locator(".strat-route-waypoint");
  await routeHandles.first().waitFor();
  assert.equal(await routeHandles.count(),2,"A two-point route must expose both editable waypoint handles in Select mode.");
  await desktop.locator('.strat-tool-rail button[title="Pen"]').click();
  assert.equal(await routeHandles.count(),0,"SVG route handles must not intercept drawing-tool gestures.");
  await desktop.locator('.strat-tool-rail button[title="Select and move"]').click();
  await routeHandles.first().waitFor();
  const firstHandle=routeHandles.first();
  const handleBefore={cx:Number(await firstHandle.getAttribute("cx")),cy:Number(await firstHandle.getAttribute("cy"))};
  const handleBounds=await firstHandle.boundingBox();
  assert.ok(handleBounds);
  await desktop.mouse.move(handleBounds.x+handleBounds.width/2,handleBounds.y+handleBounds.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(handleBounds.x+handleBounds.width/2+22,handleBounds.y+handleBounds.height/2+14,{steps:4});
  await desktop.mouse.up();
  await desktop.waitForFunction(({before})=>{
    const handle=document.querySelector(".strat-route-waypoint");
    return !!handle&&(Number(handle.getAttribute("cx"))!==before.cx||Number(handle.getAttribute("cy"))!==before.cy);
  },{before:handleBefore});
  const handleAfter={cx:Number(await firstHandle.getAttribute("cx")),cy:Number(await firstHandle.getAttribute("cy"))};
  assert.ok(handleAfter.cx!==handleBefore.cx||handleAfter.cy!==handleBefore.cy,"Dragging an SVG waypoint must update its normalized route geometry.");

  // Clear the current selection, then lasso the route from empty canvas.
  const emptyPoint={x:svgBounds.x+svgBounds.width*.48,y:svgBounds.y+svgBounds.height*.48};
  await desktop.mouse.click(emptyPoint.x,emptyPoint.y);
  await desktop.getByLabel("Multi-select").check();
  await desktop.getByLabel("Selection shape").selectOption("lasso");
  await desktop.mouse.move(svgBounds.x+svgBounds.width*.55,svgBounds.y+svgBounds.height*.55);
  await desktop.mouse.down();
  for(const point of [[.84,.55],[.84,.80],[.55,.80],[.55,.55]]){
    await desktop.mouse.move(svgBounds.x+svgBounds.width*point[0],svgBounds.y+svgBounds.height*point[1],{steps:4});
  }
  await desktop.mouse.up();
  await desktop.waitForFunction(()=>document.querySelector(".strat-annotation-layer svg g.is-selected")!==null);
  assert.equal(await desktop.locator(".strat-annotation-layer svg g.is-selected").count(),1,"Lasso selection must intersect and select the route geometry.");

  // Pointer cancellation and lost capture must release the transient lasso
  // overlay. Start with real browser pointer input, then dispatch the matching
  // cancellation event against the captured pointer id.
  const beginCapturedLasso=async()=>{
    const bounds=await svgStage.boundingBox();
    assert.ok(bounds);
    const start={x:bounds.x+bounds.width*.45,y:bounds.y+bounds.height*.45};
    await desktop.evaluate(()=>{
      const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
      if(stage){
        (window).__stratPointerId=null;
        stage.addEventListener("pointerdown",event=>{(window).__stratPointerId=event.pointerId;},{once:true});
      }
    });
    await desktop.mouse.move(start.x,start.y);
    await desktop.mouse.down();
    await desktop.mouse.move(start.x+28,start.y+18,{steps:3});
    await desktop.waitForFunction(()=>!!document.querySelector(".strat-selection-lasso"));
    const pointerId=await desktop.evaluate(()=> (window).__stratPointerId);
    assert.equal(typeof pointerId,"number","The real pointer id must be captured from the browser event.");
    return pointerId;
  };
  const cancelPointerId=await beginCapturedLasso();
  await desktop.evaluate(pointerId=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
    stage?.dispatchEvent(new PointerEvent("pointercancel",{bubbles:true,cancelable:true,pointerId,pointerType:"mouse",button:0}));
  },cancelPointerId);
  await desktop.mouse.up();
  await desktop.waitForFunction(()=>!document.querySelector(".strat-selection-lasso"));

  const lostPointerId=await beginCapturedLasso();
  await desktop.evaluate(pointerId=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0)??null;
    stage?.dispatchEvent(new PointerEvent("lostpointercapture",{bubbles:true,cancelable:false,pointerId,pointerType:"mouse",button:0}));
  },lostPointerId);
  await desktop.mouse.up();
  await desktop.waitForFunction(()=>!document.querySelector(".strat-selection-lasso"));

  // A tool switch during an active canvas pointer sequence must invalidate the
  // old gesture; pointer-up must not be reinterpreted as the new tool's action.
  await desktop.locator('.strat-tool-rail button[title="Add pin"]').click();
  const switchStage=await svgStage.boundingBox();
  assert.ok(switchStage);
  await desktop.locator(".strat-map-viewport").focus();
  await desktop.mouse.move(switchStage.x+switchStage.width*.9,switchStage.y+switchStage.height*.12);
  await desktop.mouse.down();
  await desktop.keyboard.press("r");
  await desktop.waitForFunction(()=>document.querySelector('.strat-tool-rail button[title="Draw route"]')?.classList.contains("active"));
  await desktop.mouse.up();
  assert.equal(await desktop.getByRole("button",{name:"Finish route"}).count(),0,"A pointer-down that began in Pin mode must not create a route point after switching tools.");
  assert.doesNotMatch(await desktop.locator(".strat-status").textContent(),/Route start set/,"Tool changes must cancel, not reinterpret, an in-flight canvas gesture.");

  // Point-like pins now participate in the shared transform system. Verify
  // both visible handles and real rendered resize/rotation behavior.
  await desktop.locator('.strat-tool-rail button[title="Select and move"]').click();
  await desktop.getByLabel("Multi-select").uncheck();
  const pinsBeforeTransform=await desktop.locator(".strat-annotation-pin").count();
  await desktop.locator('.strat-tool-rail button[title="Add pin"]').click();
  const transformStage=await svgStage.boundingBox();
  assert.ok(transformStage);
  await desktop.mouse.click(transformStage.x+transformStage.width*.34,transformStage.y+transformStage.height*.34);
  const transformPin=desktop.locator(".strat-annotation-pin").nth(pinsBeforeTransform);
  await transformPin.waitFor();
  await desktop.locator('.strat-tool-rail button[title="Select and move"]').click();
  await transformPin.click();
  await desktop.waitForFunction((index)=>document.querySelectorAll(".strat-annotation-pin")[index]?.classList.contains("is-selected"),pinsBeforeTransform);
  await desktop.locator(".strat-transform-handle-layer").waitFor();
  const pinBeforeResize=await transformPin.getAttribute("style");
  const pinResizeTarget=desktop.locator('.strat-transform-hit-target[aria-label="Resize selected object"]');
  const pinResize=await pinResizeTarget.boundingBox();assert.ok(pinResize);
  await desktop.mouse.move(pinResize.x+pinResize.width/2,pinResize.y+pinResize.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(pinResize.x+pinResize.width/2+42,pinResize.y+pinResize.height/2+32,{steps:5});
  await desktop.mouse.up();
  const pinAfterResize=await transformPin.getAttribute("style");
  const scaleFromPinStyle=value=>Number(value?.match(/scale\(([-\d.]+)/)?.[1]??0);
  assert.ok(scaleFromPinStyle(pinAfterResize)>scaleFromPinStyle(pinBeforeResize),"Dragging a pin resize handle must change its rendered scale. "+JSON.stringify({before:pinBeforeResize,after:pinAfterResize}));
  const pinRotateTarget=desktop.locator('.strat-transform-hit-target[aria-label="Rotate selected object"]');
  const pinRotate=await pinRotateTarget.boundingBox();assert.ok(pinRotate);
  const pinRotationBefore=Number((pinAfterResize??"").match(/rotate\(([-\d.]+)deg\)/)?.[1]??0);
  await desktop.mouse.move(pinRotate.x+pinRotate.width/2,pinRotate.y+pinRotate.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(pinRotate.x+pinRotate.width/2+52,pinRotate.y+pinRotate.height/2+38,{steps:6});
  await desktop.mouse.up();
  const pinAfterRotate=await transformPin.getAttribute("style");
  const pinRotationAfter=Number((pinAfterRotate??"").match(/rotate\(([-\d.]+)deg\)/)?.[1]??0);
  assert.ok(Math.abs(pinRotationAfter-pinRotationBefore)>2,"Dragging a pin rotation handle must update its rendered angle. "+JSON.stringify({before:pinAfterResize,after:pinAfterRotate}));
  // Mixed selections are not transformable as a group: point-like objects must
  // not become hidden behind a transform overlay for an adjacent text/shape.
  await desktop.getByLabel("Multi-select").check();
  const existingText=desktop.locator(".strat-annotation-text").first();
  if(await existingText.count()){
    await existingText.click();
    await desktop.waitForTimeout(80);
    assert.equal(await desktop.locator(".strat-transform-handle-layer").count(),0,"A mixed pin/text selection must not expose group transform handles.");
  }
  await desktop.getByLabel("Multi-select").uncheck();

  // A transformable text object exposes real resize/rotation handles.
  // Use a single pointer sequence so this acceptance focuses on transform input,
  // not the separate two-point shape-construction workflow.
  await desktop.locator('.strat-tool-rail button[title="More tools"]').click();
  const transformAddTextTool=desktop.locator(".strat-desktop-more-panel button").filter({hasText:"Text label"});
  await transformAddTextTool.waitFor({state:"visible"});
  await transformAddTextTool.click();
  await desktop.waitForFunction(()=>document.querySelector("#strat-text")!==null);
  await desktop.locator("#strat-text").fill("Resize acceptance object");
  const freeTextPoint=await desktop.evaluate(()=>{
    const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0);
    if(!stage)return null;
    const rect=stage.getBoundingClientRect(),free=[];
    for(let y=.16;y<=.84;y+=.035)for(let x=.16;x<=.84;x+=.035){
      const clientX=rect.left+rect.width*x,clientY=rect.top+rect.height*y;
      if(document.elementFromPoint(clientX,clientY)===stage)free.push({x:rect.width*x,y:rect.height*y,normalizedX:x,normalizedY:y});
    }
    free.sort((a,b)=>Math.hypot(a.normalizedX-.5,a.normalizedY-.5)-Math.hypot(b.normalizedX-.5,b.normalizedY-.5));
    if(!free.length)return null;
    return{x:free[0].x,y:free[0].y};
  });
  assert.ok(freeTextPoint,"Text transform fixture must find an unobstructed map point.");
  // Target the stage locator directly so Playwright performs its normal
  // actionability checks and dispatches the complete native pointer sequence.
  await desktop.locator(".strat-map-viewport .strat-map-stage").filter({visible:true}).first().click({position:freeTextPoint});
  await desktop.waitForFunction(()=>document.querySelectorAll('button[data-strat-annotation-id].strat-annotation-text').length>0,"Text fixture must be committed before transform acceptance begins.");
  const textObject=desktop.locator('button[data-strat-annotation-id].strat-annotation-text').last();
  await textObject.waitFor();
  const textObjectId=await textObject.getAttribute("data-strat-annotation-id");
  assert.ok(textObjectId,"New text object must expose its stable annotation ID.");
  const selectedText=desktop.locator('button[data-strat-annotation-id="'+textObjectId+'"]');
  await selectedText.click();
  await desktop.waitForFunction((id)=>document.querySelector('button[data-strat-annotation-id="'+id+'"]')?.classList.contains("is-selected"),textObjectId);
  await desktop.locator(".strat-transform-handle-layer").waitFor();
  const textBeforeResize=await selectedText.getAttribute("style");
  const textResizeTarget=desktop.locator('.strat-transform-hit-target[aria-label="Resize selected object"]');
  const textResize=await textResizeTarget.boundingBox();assert.ok(textResize);
  await desktop.mouse.move(textResize.x+textResize.width/2,textResize.y+textResize.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(textResize.x+textResize.width/2+54,textResize.y+textResize.height/2+42,{steps:5});
  await desktop.mouse.up();
  const textAfterResize=await selectedText.getAttribute("style");
  const scaleFromTextStyle=value=>Number(value?.match(/scale\(([-\d.]+)/)?.[1]??0);
  assert.ok(scaleFromTextStyle(textAfterResize)>scaleFromTextStyle(textBeforeResize),"Dragging a text resize hit target must change its actual rendered scale. "+JSON.stringify({before:textBeforeResize,after:textAfterResize,target:textResize}));
  const textRotateTarget=desktop.locator('.strat-transform-hit-target[aria-label="Rotate selected object"]');
  const textRotate=await textRotateTarget.boundingBox();assert.ok(textRotate);
  const textCenterBeforeRotate=await selectedText.evaluate(node=>{const rect=node.getBoundingClientRect();return{x:rect.left+rect.width/2,y:rect.top+rect.height/2};});
  await desktop.mouse.move(textRotate.x+textRotate.width/2,textRotate.y+textRotate.height/2);
  await desktop.mouse.down();
  await desktop.mouse.move(textRotate.x+textRotate.width/2+62,textRotate.y+textRotate.height/2+46,{steps:6});
  await desktop.mouse.up();
  const textAfterRotate=await selectedText.getAttribute("style");
  const rotationFromTextStyle=value=>Number(value?.match(/rotate\(([-\d.]+)deg\)/)?.[1]??0);
  assert.ok(Math.abs(rotationFromTextStyle(textAfterRotate)-rotationFromTextStyle(textAfterResize))>2,"Dragging a text rotation hit target must update the rendered angle. "+JSON.stringify({before:textAfterResize,after:textAfterRotate,target:textRotate}));
  const textCenterAfterRotate=await selectedText.evaluate(node=>{const rect=node.getBoundingClientRect();return{x:rect.left+rect.width/2,y:rect.top+rect.height/2};});
  assert.ok(Math.hypot(textCenterAfterRotate.x-textCenterBeforeRotate.x,textCenterAfterRotate.y-textCenterBeforeRotate.y)<3,"Text rotation must preserve the visual center.");

  for (const viewport of [
    { name: "compact Android phone", width: 360, height: 800 },
    { name: "android-sized phone", width: 390, height: 844 },
    { name: "small tablet", width: 768, height: 1024 },
    { name: "tablet", width: 820, height: 1180 },
    { name: "standard laptop", width: 1280, height: 800 },
    { name: "desktop", width: 1440, height: 900 },
    { name: "wide desktop", width: 1920, height: 1080 },
  ]) {
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.width < 600 ? 3 : 2, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await openGallery(page);
    assert.equal(await page.locator(".strat-map-card").count(), 7);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${viewport.name}: gallery must not overflow horizontally.`);
    await page.locator(".strat-map-card").filter({ hasText: viewport.width < 600 ? "Solara" : "Alpine" }).click();
    assert.equal(await page.locator(".strat-map-viewport").evaluate((node) => getComputedStyle(node).overflow), "hidden");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${viewport.name}: workstation must not overflow horizontally.`);
    if (viewport.width < 600) {
      assert.notEqual(await page.locator(".strat-mobile-tools").evaluate((node) => getComputedStyle(node).display), "none", "The dedicated touch-first mobile tool dock must remain visible.");
      assert.equal(await page.locator(".strat-tool-rail").evaluate((node) => getComputedStyle(node).display), "none", "The desktop tool rail must not duplicate the mobile dock.");
      const moreButton = page.locator(".strat-mobile-tools button").filter({ hasText: "More" });
      console.log("Mobile dock:", await moreButton.evaluate(node => { const dock=node.closest(".strat-mobile-tools"); const style=dock ? getComputedStyle(dock) : null; const rect=node.getBoundingClientRect(); const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2); return {parent:dock?.parentElement?.tagName,position:style?.position,zIndex:style?.zIndex,top:style?.top,bottom:style?.bottom,left:style?.left,right:style?.right,dockRect:dock?.getBoundingClientRect().toJSON(),rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},hit:hit?.outerHTML?.slice(0,180)}; }));
      await moreButton.click();
      await page.locator(".strat-mobile-more-panel").waitFor({ state: "visible" });
      assert.equal(await page.locator(".strat-mobile-more-panel button").count(), 9, "The More panel must expose every advanced secondary tool.");
      await page.locator(".strat-mobile-more-panel button").filter({ hasText: "highlighter" }).click();
      await page.locator(".strat-mobile-more-panel").waitFor({ state: "hidden" });
      assert.equal(await page.locator('[aria-label="Zoom in"]').isDisabled(), false, "The 4096px Solara original must retain useful zoom on a high-density phone viewport.");
      await page.locator('[aria-label="Zoom in"]').click();
      const beforePinch = Number((await page.locator(".strat-canvas-toolbar strong").textContent()).replace("%", ""));
      const mobileCanvas = await page.locator(".strat-map-stage").boundingBox();
      assert.ok(mobileCanvas);
      const cdp = await context.newCDPSession(page);
      const centerX = mobileCanvas.x + mobileCanvas.width / 2;
      const centerY = mobileCanvas.y + mobileCanvas.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: centerX - 22, y: centerY, id: 1 }, { x: centerX + 22, y: centerY, id: 2 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: centerX - 68, y: centerY, id: 1 }, { x: centerX + 68, y: centerY, id: 2 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
      const afterPinch = Number((await page.locator(".strat-canvas-toolbar strong").textContent()).replace("%", ""));
      assert.ok(afterPinch > beforePinch, "Two-finger pinch must zoom the map in on Android-sized touch viewports.");
      await page.locator(".strat-mobile-tools button").filter({ hasText: "pin" }).click();
      const mobileStage = await page.locator(".strat-map-stage").boundingBox();
      assert.ok(mobileStage);
      await page.touchscreen.tap(mobileStage.x + mobileStage.width * 0.4, mobileStage.y + mobileStage.height * 0.4);
      await page.locator(".strat-annotation-pin").waitFor();
      assert.equal(await page.locator(".strat-annotation-pin").count(), 1, "Touch input must place a marker on the mobile canvas.");
      await page.locator(".strat-mobile-tools button").filter({ hasText: "player" }).click();
      await page.locator("#strat-player").selectOption("member-1");
      assert.equal(await page.locator("#strat-player").inputValue(), "member-1", "The mobile player picker must retain the selected roster member.");
      const playerCanvasPoint = await page.evaluate(() => {
        const stage = document.querySelector(".strat-map-stage");
        const viewport = stage?.parentElement;
        if (!(stage instanceof HTMLElement) || !(viewport instanceof HTMLElement)) return null;
        const stageRect = stage.getBoundingClientRect();
        const viewportRect = viewport.getBoundingClientRect();
        const left = Math.max(stageRect.left, viewportRect.left + viewport.clientLeft);
        const top = Math.max(stageRect.top, viewportRect.top + viewport.clientTop);
        const right = Math.min(stageRect.right, viewportRect.left + viewport.clientLeft + viewport.clientWidth);
        const bottom = Math.min(stageRect.bottom, viewportRect.top + viewport.clientTop + viewport.clientHeight);
        if (right <= left || bottom <= top) return null;
        for (const [fx, fy] of [[.78,.78],[.78,.22],[.22,.78],[.22,.22],[.62,.82],[.82,.62],[.5,.5]]) {
          const x = left + (right-left)*fx;
          const y = top + (bottom-top)*fy;
          const hit = document.elementFromPoint(x,y);
          if (hit === stage || hit === stage.querySelector("img")) return {x,y};
        }
        return null;
      });
      assert.ok(playerCanvasPoint, "Mobile player placement must target an unobstructed point inside the visible map viewport, not a clipped part of the zoomed stage.");
      await page.touchscreen.tap(playerCanvasPoint.x, playerCanvasPoint.y);
      await page.locator(".strat-annotation-player").waitFor();
      assert.equal(await page.locator(".strat-annotation-player").count(), 1, "Mobile player selection and placement must work after choosing a roster member.");
      const mobilePin=page.locator(".strat-annotation-pin").first();
      const mobilePinBox=await mobilePin.boundingBox();
      assert.ok(mobilePinBox);
      await page.touchscreen.tap(mobilePinBox.x+mobilePinBox.width/2,mobilePinBox.y+mobilePinBox.height/2);
      assert.equal(await mobilePin.evaluate(node=>node.classList.contains("is-selected")),true,"Touch selection must open and highlight the tapped object.");
    }
    await context.close();
  }

  const readOnlyContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const readOnlyPage = await readOnlyContext.newPage();
  readOnlyPage.on("pageerror", (error) => pageErrors.push(error.message));
  await readOnlyPage.goto(baseUrl + "?readonly=1", { waitUntil: "networkidle" });
  await readOnlyPage.locator(".strat-mode-full").click();
  await readOnlyPage.locator(".strat-map-card").filter({ hasText: "Alpine" }).click();
  await readOnlyPage.locator(".strat-readonly-note").waitFor();
  await readOnlyPage.locator('.strat-tool-rail button[title="Add pin"]').click();
  const readOnlyStage = await readOnlyPage.locator(".strat-map-stage").boundingBox();
  assert.ok(readOnlyStage);
  await readOnlyPage.mouse.click(readOnlyStage.x + readOnlyStage.width / 2, readOnlyStage.y + readOnlyStage.height / 2);
  assert.equal(await readOnlyPage.locator(".strat-annotation").count(), 0, "Read-only members must not add annotations.");
  // Read-only members cannot create annotations, but can explicitly switch to Pan mode.
  await readOnlyPage.locator('.strat-tool-rail button[title="More tools"]').click();
  await readOnlyPage.locator(".strat-desktop-more-panel button").filter({hasText:"Pan map"}).click();
  await readOnlyPage.locator('[aria-label="Zoom in"]').click();
  assert.match(await readOnlyPage.locator(".strat-map-stage").getAttribute("style"), /scale\(1\.2\)/, "Read-only members must be able to zoom before panning.");
  const panStage = await readOnlyPage.locator(".strat-map-stage").boundingBox();
  await readOnlyPage.mouse.move(panStage.x + panStage.width / 2, panStage.y + panStage.height / 2);
  await readOnlyPage.mouse.down();
  await readOnlyPage.mouse.move(panStage.x + panStage.width / 2 + 30, panStage.y + panStage.height / 2 + 20, { steps: 3 });
  await readOnlyPage.mouse.up();
  assert.doesNotMatch(await readOnlyPage.locator(".strat-map-stage").getAttribute("style"), /translate\(0px, 0px\)/, "Read-only members must still be able to pan the map.");
  await readOnlyContext.close();

  // Mouse pan deltas are CSS-pixel based and must not be multiplied by DPR.
  const highDpiPanDeltas=[];
  for(const deviceScaleFactor of [1,3]){
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor});
    const page=await context.newPage();
    page.on("pageerror",error=>pageErrors.push(error.message));
    await openGallery(page);
    await page.locator(".strat-map-card").filter({hasText:"Solara"}).click();
    await page.waitForFunction(()=>{
      const image=document.querySelector('img[alt="Solara original full map"]');
      return image instanceof HTMLImageElement&&image.complete&&image.naturalWidth>0;
    });
    await page.locator('[aria-label="Zoom in"]').click();
    const box=await page.locator(".strat-map-stage").boundingBox();assert.ok(box);
    const start={x:box.x+box.width/2,y:box.y+box.height/2};
    const before=await page.locator(".strat-map-stage").evaluate(node=>{const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:matrix.e,y:matrix.f};});
    await page.mouse.move(start.x,start.y);
    await page.mouse.down({button:"middle"});
    await page.mouse.move(start.x+32,start.y+24,{steps:2});
    await page.mouse.up({button:"middle"});
    // Camera pan paints through a requestAnimationFrame coalescer. Wait for two
    // frames so the DPR comparison measures the committed CSS transform, not
    // whichever browser happened to flush its pending frame first.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const after=await page.locator(".strat-map-stage").evaluate(node=>{const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);return{x:matrix.e,y:matrix.f};});
    highDpiPanDeltas.push({deviceScaleFactor,x:after.x-before.x,y:after.y-before.y});
    await context.close();
  }
  assert.ok(highDpiPanDeltas.every(delta=>Math.abs(delta.x-32)<1.5&&Math.abs(delta.y-24)<1.5),"A 32×24 CSS-pixel mouse drag must commit the same pan at each DPR. Actual: "+JSON.stringify(highDpiPanDeltas));
  assert.ok(Math.abs(highDpiPanDeltas[0].x-highDpiPanDeltas[1].x)<1.5&&Math.abs(highDpiPanDeltas[0].y-highDpiPanDeltas[1].y)<1.5,"The same mouse movement must produce the same CSS-pixel pan at DPR 1 and DPR 3. Actual: "+JSON.stringify(highDpiPanDeltas));

  assert.deepEqual(pageErrors, [], "Browser pages should not throw runtime errors.");
  console.log("Strat Meet browser checks passed: entry, seven originals, mouse wheel zoom, select-mode drag pan, 400% zoom, local draft privacy, full-frame PNG, read-only access, tablet and phone touch layout.");
} finally {
  await browser.close();
}
