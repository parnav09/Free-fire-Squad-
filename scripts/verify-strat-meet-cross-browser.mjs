import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const baseUrl = "http://127.0.0.1:5173/tests/strat-meet-smoke.html";
const engines = [
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
];

for (const [name, engine] of engines) {
  const browser = await engine.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.locator(".strat-mode-full").click();
    await page.locator(".strat-map-card").filter({ hasText: "Solara" }).click();
    await page.waitForFunction(() => {
      const image = document.querySelector('img[alt="Solara original full map"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });
    // Wait for image-driven ResizeObserver and camera-centering work to settle
    // before measuring whether a click itself changes the camera.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const stage = page.locator(".strat-map-stage");
    const viewport = page.locator(".strat-map-viewport");
    const fit = page.locator(".strat-canvas-toolbar button").filter({ hasText: "Fit" });
    const zoomIn = page.getByRole("button", { name: "Zoom in" });
    const center = async () => {
      const box = await stage.boundingBox();
      assert.ok(box, name + ": map stage must be visible.");
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const camera = () => stage.getAttribute("style");
    const panDirection=async(dx=24,dy=16)=>stage.evaluate((node,{dx,dy})=>{
      const viewport=node.closest(".strat-map-viewport"),matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
      const rect=node.getBoundingClientRect(),view=viewport.getBoundingClientRect();
      const travelX=matrix.a>1.001&&node.clientWidth*matrix.a<viewport.clientWidth?(viewport.clientWidth-node.clientWidth*matrix.a)/2:Math.max(0,(node.clientWidth*matrix.a-viewport.clientWidth)/2);
      const travelY=matrix.a>1.001&&node.clientHeight*matrix.a<viewport.clientHeight?(viewport.clientHeight-node.clientHeight*matrix.a)/2:Math.max(0,(node.clientHeight*matrix.a-viewport.clientHeight)/2);
      const centerX=rect.left-matrix.e+node.clientWidth*matrix.a/2-(view.left+viewport.clientWidth/2);
      const centerY=rect.top-matrix.f+node.clientHeight*matrix.a/2-(view.top+viewport.clientHeight/2);
      const minX=-travelX-centerX,maxX=travelX-centerX,minY=-travelY-centerY,maxY=travelY-centerY;
      return {x:matrix.e>minX+1?-dx:matrix.e<maxX-1?dx:0,y:matrix.f>minY+1?-dy:matrix.f<maxY-1?dy:0,currentX:matrix.e,currentY:matrix.f,minX,maxX,minY,maxY,centerX,centerY,travelX,travelY};
    },{dx,dy});
    const panPoint=async(start,dx=24,dy=16)=>{
      const delta=await panDirection(dx,dy);
      if(!delta.x&&!delta.y)throw new Error(name+": camera has no legal pan travel; gesture test must start above fit zoom.");
      return {x:start.x+(delta.x?Math.sign(delta.x)*dx:0),y:start.y+(delta.y?Math.sign(delta.y)*dy:0)};
    };
    const wheelTowardPan=async(dx=24,dy=32)=>{
      const delta=await panDirection(dx,dy);
      const wheel={x:delta.x<0?dx:delta.x>0?-dx:0,y:delta.y<0?dy:delta.y>0?-dy:0};
      if(!wheel.x&&!wheel.y)throw new Error(name+": camera has no legal wheel-pan travel.");
      return wheel;
    };

    const cursorStyle = await stage.evaluate(node => {
      const pointer=document.createElement("div");
      pointer.className="strat-live-pointer strat-live-pointer-cursor";
      pointer.style.left="25%";pointer.style.top="40%";
      const label=document.createElement("span");label.className="strat-live-pointer-name";label.textContent="P1 · Oscar";
      pointer.append(label);node.append(pointer);
      const style=getComputedStyle(pointer);
      const result={transitionProperty:style.transitionProperty,transitionDuration:style.transitionDuration,label:label.textContent};
      pointer.style.left="30%";pointer.style.top="45%";
      const updated={left:pointer.style.left,top:pointer.style.top};
      pointer.remove();return {...result,...updated};
    });
    assert.match(cursorStyle.transitionProperty,/left/ ,name+": remote cursor must interpolate horizontal position.");
    assert.match(cursorStyle.transitionProperty,/top/,name+": remote cursor must interpolate vertical position.");
    assert.match(cursorStyle.transitionDuration,/0\.07s/,name+": remote cursor interpolation remains bounded at 70ms.");
    assert.equal(cursorStyle.label,"P1 · Oscar",name+": remote cursor exposes participant label.");
    assert.equal(cursorStyle.left,"30%");
    assert.equal(cursorStyle.top,"45%");
    await page.emulateMedia({reducedMotion:"reduce"});
    const reducedCursorMotion=await stage.evaluate(node=>{
      const pointer=document.createElement("div");pointer.className="strat-live-pointer strat-live-pointer-cursor";node.append(pointer);
      const style=getComputedStyle(pointer);const result={transition:style.transitionProperty,animation: getComputedStyle(pointer,"::before").animationName};pointer.remove();return result;
    });
    assert.equal(reducedCursorMotion.transition,"none",name+": reduced-motion disables cursor interpolation.");
    assert.equal(reducedCursorMotion.animation,"none",name+": reduced-motion disables cursor attention animation.");
    await page.emulateMedia({reducedMotion:"no-preference"});

    const initial = await camera();
    let point = await center();
    await page.mouse.click(point.x, point.y);
    assert.equal(await camera(), initial, name + ": left click must not pan.");
    for(let clickIndex=0;clickIndex<5;clickIndex++){
      point=await center();
      await page.mouse.click(point.x,point.y);
      assert.equal(await camera(),initial,name+": repeated left click "+(clickIndex+1)+" must not move the camera.");
    }
    // Movement below drag slop remains a click, not a camera gesture.
    point=await center();
    await page.mouse.move(point.x,point.y);
    await page.mouse.down();
    await page.mouse.move(point.x+2,point.y+2);
    await page.mouse.up();
    assert.equal(await camera(),initial,name+": sub-threshold primary movement must not pan.");
    // A released primary button must not leave a pan candidate active on hover.
    point=await center();
    await page.mouse.move(point.x,point.y);
    await page.mouse.down();
    await page.mouse.up();
    const afterReleasedClick=await camera();
    await page.mouse.move(point.x+18,point.y+14);
    assert.equal(await camera(),afterReleasedClick,name+": post-release hover movement must not pan.");

    await page.mouse.click(point.x, point.y, { button: "right" });
    assert.equal(await camera(), initial, name + ": right click must not pan.");
    assert.equal(await page.locator(".strat-board-context-menu").count(), 1, name + ": right click must open the board menu.");
    await page.locator('.strat-board-context-menu [role="menuitem"]').filter({ hasText: "Cancel" }).click();
    assert.equal(await page.locator(".strat-board-context-menu").count(),0,name+": closing the board menu must remove its stale menu surface.");
    const outsideDefaultPrevented=await page.evaluate(()=>{
      const outside=document.querySelector(".strat-canvas-toolbar");
      if(!outside)return true;
      const event=new MouseEvent("contextmenu",{bubbles:true,cancelable:true,button:2});
      outside.dispatchEvent(event);return event.defaultPrevented;
    });
    assert.equal(outsideDefaultPrevented,false,name+": right-click outside the board must retain browser context-menu behavior.");
    const afterMenuClose=await camera();
    await page.mouse.move(point.x+24,point.y+18);
    assert.equal(await camera(),afterMenuClose,name+": closing the menu must not leave a stale pan/pointer state.");

    const viewer=await browser.newPage({viewport:{width:1024,height:768}});
    await viewer.goto(baseUrl+"?user=readonly-viewer&readonly=1",{waitUntil:"networkidle"});
    await viewer.locator(".strat-mode-full").click();
    await viewer.locator(".strat-map-card").filter({hasText:"Solara"}).click();
    await viewer.waitForFunction(()=>{
      const image=document.querySelector('img[alt="Solara original full map"]');
      return image instanceof HTMLImageElement&&image.complete&&image.naturalWidth>0;
    });
    const viewerStage=viewer.locator(".strat-map-stage"),viewerBounds=await viewerStage.boundingBox();
    assert.ok(viewerBounds,name+": viewer map stage must be visible.");
    await viewer.mouse.click(viewerBounds.x+viewerBounds.width/2,viewerBounds.y+viewerBounds.height/2,{button:"right"});
    assert.equal(await viewer.locator(".strat-board-context-menu").count(),0,name+": viewers must never receive editor-only context actions.");
    const viewerOutsideDefaultPrevented=await viewer.evaluate(()=>{
      const outside=document.querySelector(".strat-canvas-toolbar");
      if(!outside)return true;
      const event=new MouseEvent("contextmenu",{bubbles:true,cancelable:true,button:2});
      outside.dispatchEvent(event);return event.defaultPrevented;
    });
    assert.equal(viewerOutsideDefaultPrevented,false,name+": viewer right-click outside the board must retain browser context-menu behavior.");
    await viewer.close();

    // Ensure meaningful travel on both axes in every browser engine before
    // testing pointer pan; 1.2x can be clamped by the responsive fit geometry.
    await zoomIn.click();
    await zoomIn.click();
    await zoomIn.click();
    const zoomed = await camera();
    point = await center();
    const middlePanDelta=await panDirection(28,18);
    const middlePanEnd={x:point.x+middlePanDelta.x,y:point.y+middlePanDelta.y};
    await stage.evaluate(node=>{
      window.__stratMeetMiddleButtonTrace=[];
      for(const type of ["pointerdown","pointermove","pointerup","lostpointercapture"]){
        node.addEventListener(type,event=>window.__stratMeetMiddleButtonTrace.push({
          type,button:event.button,buttons:event.buttons,pointerId:event.pointerId,
          pointerType:event.pointerType,isTrusted:event.isTrusted,clientX:event.clientX,clientY:event.clientY,target:event.target?.className?.baseVal??event.target?.className??""
        }),{capture:true});
      }
    });
    await page.mouse.move(point.x, point.y);
    await page.mouse.down({ button: "middle" });
    const middleDiagnostics=await panDirection(28,18);
    const middleEnd={x:point.x+(middleDiagnostics.x?Math.sign(middleDiagnostics.x)*28:0),y:point.y+(middleDiagnostics.y?Math.sign(middleDiagnostics.y)*18:0)};
    await page.mouse.move(middleEnd.x,middleEnd.y,{steps:3});
    await page.mouse.up({ button: "middle" });
    await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,zoomed,{timeout:3000});
    const middleCamera=await camera();
    const middleTrace=await page.evaluate(()=>window.__stratMeetMiddleButtonTrace);
    assert.notEqual(middleCamera, zoomed, name + ": middle-button drag must pan at enlarged zoom. Delta: "+JSON.stringify(middlePanDelta)+" point: "+JSON.stringify(point)+" end: "+JSON.stringify(middlePanEnd)+" before: "+JSON.stringify(zoomed)+" after: "+JSON.stringify(middleCamera)+" Trace: "+JSON.stringify(middleTrace));

    const beforeTrackpadPan=await camera();
    point=await center();
    await page.mouse.move(point.x,point.y);
    const trackpadDelta=await wheelTowardPan(24,32);
    await page.mouse.wheel(trackpadDelta.x,trackpadDelta.y);
    await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,beforeTrackpadPan);
    assert.notEqual(await camera(),beforeTrackpadPan,name+": horizontal and vertical trackpad deltas must translate the enlarged map.");

    // Fractional trackpad deltas and DOM_DELTA_LINE/PAGE are verified through
    // the real native non-passive wheel listener, not only pure unit helpers.
    const dispatchWheel=async({deltaX=0,deltaY=0,deltaMode=0,ctrlKey=false,metaKey=false,x,y})=>page.evaluate(args=>{
      const target=document.querySelector(".strat-map-viewport");
      const event=new WheelEvent("wheel",{bubbles:true,cancelable:true,deltaX:args.deltaX,deltaY:args.deltaY,deltaMode:args.deltaMode,ctrlKey:args.ctrlKey,metaKey:args.metaKey,clientX:args.x,clientY:args.y});
      target?.dispatchEvent(event);return event.defaultPrevented;
    },{deltaX,deltaY,deltaMode,ctrlKey,metaKey,x,y});
    let wheelBefore=await camera();
    point=await center();
    const fractionalDelta=await wheelTowardPan(12,8);
    const fractionalPrevented=await dispatchWheel({deltaX:fractionalDelta.x/4,deltaY:fractionalDelta.y/4,x:point.x,y:point.y});
    assert.equal(fractionalPrevented,true,name+": fractional trackpad deltas must be consumed while zoomed.");
    await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,wheelBefore);
    assert.notEqual(await camera(),wheelBefore,name+": fractional horizontal/vertical trackpad deltas must pan.");

    for(const [deltaMode,label] of [[1,"line"],[2,"page"]]){
      wheelBefore=await camera();point=await center();
      const direction=await wheelTowardPan(8,6);
      const prevented=await dispatchWheel({deltaX:direction.x?Math.sign(direction.x):0,deltaY:direction.y?Math.sign(direction.y):0,deltaMode,x:point.x,y:point.y});
      assert.equal(prevented,true,name+": "+label+" wheel input must be consumed while zoomed.");
      await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,wheelBefore);
      assert.notEqual(await camera(),wheelBefore,name+": "+label+" wheel deltas must pan after normalization.");
    }

    // Start from a centered, known camera state so the pointer-anchor check is
    // not invalidated by a previous pan reaching the map-bound clamp.
    await fit.click();await zoomIn.click();await zoomIn.click();await zoomIn.click();
    // Ctrl/Meta trackpad pinch must preserve the map coordinate under its pointer.
    for(const modifier of ["ctrlKey","metaKey"]){
      const viewBox=await viewport.boundingBox();assert.ok(viewBox,name+": viewport must be measurable for anchored zoom.");
      const anchor={x:viewBox.x+viewBox.width*.32,y:viewBox.y+viewBox.height*.38};
      const mapPointAtAnchor=async()=>stage.evaluate((node,p)=>{
        // getBoundingClientRect is already transformed. Relative to its visible
        // top-left, dividing by the current scale yields the same local map point.
        // Avoid subtracting the computed matrix translation twice (which caused
        // a false failure, especially on Meta-modified wheel events).
        const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform),rect=node.getBoundingClientRect();
        return{x:(p.x-rect.left)/matrix.a,y:(p.y-rect.top)/matrix.a};
      },anchor);
      const beforeAnchor=await mapPointAtAnchor();wheelBefore=await camera();
      const prevented=await dispatchWheel({deltaY:-18.5,[modifier]:true,x:anchor.x,y:anchor.y});
      assert.equal(prevented,true,name+": "+modifier+" trackpad pinch must prevent browser page zoom.");
      await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,wheelBefore);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const afterAnchor=await mapPointAtAnchor();
      assert.ok(Math.abs(afterAnchor.x-beforeAnchor.x)<2&&Math.abs(afterAnchor.y-beforeAnchor.y)<2,
        name+": "+modifier+" zoom must remain anchored to the pointer. before="+JSON.stringify(beforeAnchor)+
        " after="+JSON.stringify(afterAnchor)+" camera="+JSON.stringify(await camera())+" anchor="+JSON.stringify(anchor));

    }

    // A wheel pan followed immediately by a middle-button drag must not reuse
    // the wheel camera baseline or lose the next pointer gesture.
    const beforeWheelThenMouse=await camera();point=await center();
    const wheelThenMouseEnd=await panPoint(point,18,12);
    await page.mouse.move(point.x,point.y);await page.mouse.down({button:"middle"});
    await page.mouse.move(wheelThenMouseEnd.x,wheelThenMouseEnd.y,{steps:2});await page.mouse.up({button:"middle"});
    assert.notEqual(await camera(),beforeWheelThenMouse,name+": middle-button pan must remain usable after wheel/trackpad input.");

    // Burst input is coalesced into stable camera frames. A resize while wheel
    // samples are arriving must not leave stale geometry or poison the next pan.
    const beforeWheelBurst=await camera();point=await center();
    const burstDirection=await wheelTowardPan(6,5);
    for(let sample=0;sample<12;sample++){
      await dispatchWheel({deltaX:burstDirection.x/6,deltaY:burstDirection.y/6,x:point.x,y:point.y});
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.notEqual(await camera(),beforeWheelBurst,name+": a rapid trackpad wheel burst must produce a camera update.");
    await page.setViewportSize({width:1280,height:800});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const resizedMatrix=await stage.evaluate(node=>{
      const matrix=new DOMMatrixReadOnly(getComputedStyle(node).transform);
      return {a:matrix.a,e:matrix.e,f:matrix.f};
    });
    assert.ok(Number.isFinite(resizedMatrix.a)&&Number.isFinite(resizedMatrix.e)&&Number.isFinite(resizedMatrix.f)&&resizedMatrix.a>=1,name+": rapid wheel plus resize must leave finite, valid camera geometry.");
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const beforeResizeRecoveryPan=await camera();point=await center();
    const resizeRecoveryEnd=await panPoint(point,16,12);
    await page.mouse.move(point.x,point.y);await page.mouse.down({button:"middle"});
    await page.mouse.move(resizeRecoveryEnd.x,resizeRecoveryEnd.y,{steps:2});await page.mouse.up({button:"middle"});
    assert.notEqual(await camera(),beforeResizeRecoveryPan,name+": a fresh middle-button pan must work after resize during wheel activity.");

    // Exercise the actual React pointer handlers with touch PointerEvents in every engine.
    // Playwright's touchscreen API is single-contact only, so these deterministic
    // PointerEvents cover two-finger pinch/pan plus three-to-two-to-one rebasing.
    const waitForTouchCameraChange=async(previous,message)=>page.waitForFunction(
      value=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==value,
      previous,{timeout:3000},
    ).catch(()=>{throw new Error(name+": "+message);});
    const dispatchTouch=async(type,id,x,y)=>stage.evaluate((node,args)=>{
      node.dispatchEvent(new PointerEvent(args.type,{
        bubbles:true,cancelable:true,pointerId:args.id,pointerType:"touch",button:0,
        buttons:args.type==="pointerup"||args.type==="pointercancel"?0:1,
        clientX:args.x,clientY:args.y,pressure:args.type==="pointerup"?0:.5,
      }));
    },{type,id,x,y});
    // Let any coalesced wheel/trackpad paint settle before recording the
    // touch baseline. The second pointer intentionally flushes pending camera
    // work, so it must not be mistaken for a jump caused by pinch activation.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    point=await center();
    const touchA={x:point.x-42,y:point.y},touchB={x:point.x+42,y:point.y};
    const beforeFirstTouch=await camera();
    await dispatchTouch("pointerdown",811,touchA.x,touchA.y);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await camera(),beforeFirstTouch,name+": the first touch must not jump the camera.");
    // Isolate the second-pointer transition from any unrelated camera frame
    // that may have completed while the first pointer was being registered.
    const beforeSecondTouch=await camera();
    await dispatchTouch("pointerdown",812,touchB.x,touchB.y);
    assert.equal(await camera(),beforeSecondTouch,name+": adding the second touch must not jump the camera.");
    const beforeTouchStart=beforeSecondTouch;
    await dispatchTouch("pointermove",812,touchB.x+42,touchB.y+8);
    await waitForTouchCameraChange(beforeTouchStart,"two-finger pinch did not update the camera.");
    const afterPinch=await camera();
    assert.notEqual(afterPinch,beforeTouchStart,name+": two-finger pinch must zoom the map.");
    // Drain the scheduled pinch paint before testing pointer-membership rebasing.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const beforeTouchPan=await camera();
    await dispatchTouch("pointermove",811,touchA.x+16,touchA.y+12);
    await dispatchTouch("pointermove",812,touchB.x+58,touchB.y+20);
    await waitForTouchCameraChange(beforeTouchPan,"two-finger translation did not update the camera.");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const beforeThirdTouch=await camera();
    await dispatchTouch("pointerdown",813,point.x,point.y+80);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await camera(),beforeThirdTouch,name+": a third finger must rebase without a camera jump.");
    await dispatchTouch("pointerup",811,touchA.x+16,touchA.y+12);
    // Flush the pinch paint already queued by the preceding pointer moves before
    // measuring the pointer-membership change itself.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const afterThreeToTwo=await camera();
    assert.equal(afterThreeToTwo,beforeThirdTouch,name+": removing one finger from a three-touch gesture must not jump.");
    await dispatchTouch("pointermove",812,touchB.x+72,touchB.y+30);
    await dispatchTouch("pointermove",813,point.x+14,point.y+92);
    await waitForTouchCameraChange(afterThreeToTwo,"remaining two touches did not retain pinch control.");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const beforeTwoToOne=await camera();
    await dispatchTouch("pointerup",813,point.x+14,point.y+92);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await camera(),beforeTwoToOne,name+": transitioning from two touches to one must not jump.");
    await dispatchTouch("pointermove",812,touchB.x+94,touchB.y+44);
    await waitForTouchCameraChange(beforeTwoToOne,"the surviving touch did not receive a fresh single-pointer pan baseline.");
    await dispatchTouch("pointerup",812,touchB.x+94,touchB.y+44);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    // A fresh mouse pan immediately after pinch must not inherit retired touch state.
    const beforePostPinchMousePan=await camera();
    point=await center();
    const postPinchPanEnd=await panPoint(point,22,14);
    await page.mouse.move(point.x,point.y);
    await page.mouse.down({button:"middle"});
    await page.mouse.move(postPinchPanEnd.x,postPinchPanEnd.y,{steps:2});
    await page.mouse.up({button:"middle"});
    assert.notEqual(await camera(),beforePostPinchMousePan,name+": middle-button pan must work immediately after pinch ends.");
    // Let the mouse-pan frame fully settle before using it as the cancellation
    // baseline; otherwise the next pointerdown can flush that older frame and
    // make the cancellation assertion compare against a stale transform.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

    // A cancelled touch must not keep pinch ownership, and the surviving finger
    // must receive a fresh one-finger pan baseline without inheriting old deltas.
    point=await center();
    const cancelTouchA={x:point.x-34,y:point.y-18},cancelTouchB={x:point.x+34,y:point.y+18};
    const beforeTouchCancel=await camera();
    await dispatchTouch("pointerdown",821,cancelTouchA.x,cancelTouchA.y);
    await dispatchTouch("pointerdown",822,cancelTouchB.x,cancelTouchB.y);
    await dispatchTouch("pointermove",822,cancelTouchB.x+24,cancelTouchB.y+12);
    await waitForTouchCameraChange(beforeTouchCancel,"touch-cancel setup did not establish a pinch.");
    // Compare cancellation against the fully painted pinch state, not an
    // intermediate React transform while a coalesced RAF is still pending.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const afterTouchCancelSetup=await camera();
    await dispatchTouch("pointercancel",821,cancelTouchA.x,cancelTouchA.y);
    assert.equal(await camera(),afterTouchCancelSetup,name+": cancelling one touch must not jump the camera.");
    await dispatchTouch("pointermove",821,cancelTouchA.x+160,cancelTouchA.y+120);
    assert.equal(await camera(),afterTouchCancelSetup,name+": cancelled touch movement must not retain gesture ownership.");
    await dispatchTouch("pointermove",822,cancelTouchB.x+42,cancelTouchB.y+22);
    await waitForTouchCameraChange(afterTouchCancelSetup,"the surviving touch did not continue from a fresh pan baseline.");
    await dispatchTouch("pointerup",822,cancelTouchB.x+42,cancelTouchB.y+22);

    // Exercise native browser pointer capture and its real lostpointercapture event.
    point=await center();
    await stage.evaluate(node=>{
      window.__stratMeetCrossBrowserPointerId=null;
      window.__stratMeetCrossBrowserLostCapture=null;
      window.__stratMeetCaptureTrace=[];
      for(const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture"]){
        node.addEventListener(type,event=>{
          window.__stratMeetCaptureTrace.push({type,pointerId:event.pointerId,button:event.button,buttons:event.buttons,
            pointerType:event.pointerType,isTrusted:event.isTrusted,clientX:event.clientX,clientY:event.clientY});
          if(type==="pointerdown")window.__stratMeetCrossBrowserPointerId=event.pointerId;
          if(type==="lostpointercapture")window.__stratMeetCrossBrowserLostCapture={pointerId:event.pointerId,isTrusted:event.isTrusted};
        },{capture:true});
      }
    });
    await page.mouse.move(point.x,point.y);
    await page.mouse.down({button:"middle"});
    const capturePanEnd=await panPoint(point,22,14);
    await page.mouse.move(capturePanEnd.x,capturePanEnd.y,{steps:2});
    const capturedPointerId=await page.evaluate(()=>window.__stratMeetCrossBrowserPointerId);
    assert.equal(typeof capturedPointerId,"number",name+": browser pointer ID must be observable for capture recovery.");
    assert.equal(await stage.evaluate((node,id)=>node.hasPointerCapture(id),capturedPointerId),true,name+": middle-button pan must establish native pointer capture.");
    await stage.evaluate((node,id)=>node.releasePointerCapture(id),capturedPointerId);
    // Force the UA to process the pending capture override before waiting.
    await page.mouse.move(capturePanEnd.x+7,capturePanEnd.y+6);
    await page.waitForFunction(()=>window.__stratMeetCrossBrowserLostCapture?.isTrusted===true);
    assert.equal(await page.evaluate(()=>window.__stratMeetCrossBrowserLostCapture.pointerId),capturedPointerId,name+": native lostpointercapture must match the active pointer.");
    await page.mouse.up({button:"middle"});
    const afterLostCapture=await camera();
    // Try all cardinal/diagonal directions. A single guessed direction can be
    // clamped at a legal camera edge and would falsely report a capture-recovery bug.
    const recoveryDirections=[[28,0],[-28,0],[0,24],[0,-24],[22,16],[-22,16],[22,-16],[-22,-16]];
    let recovered=false;
    for(const [dx,dy] of recoveryDirections){
      point=await center();
      await page.mouse.move(point.x,point.y);
      await page.mouse.down({button:"middle"});
      await page.mouse.move(point.x+dx,point.y+dy,{steps:2});
      await page.mouse.up({button:"middle"});
      if(await camera()!==afterLostCapture){recovered=true;break;}
    }
    const reusedPointerIds=await page.evaluate(()=>window.__stratMeetCaptureTrace.filter(item=>item.type==="pointerdown"&&item.pointerType==="mouse").map(item=>item.pointerId));
    assert.ok(reusedPointerIds.length>=2,name+": the browser must deliver a fresh mouse pointerdown after capture loss.");
    assert.ok(reusedPointerIds.every(id=>id===capturedPointerId),name+": the browser must reuse the same mouse pointer ID.");
    const recoveryTrace=await page.evaluate(()=>window.__stratMeetCaptureTrace);
    assert.equal(recovered,true,name+": a new gesture after native lost pointer capture must pan in at least one unclamped direction. Trace: "+JSON.stringify(recoveryTrace));

    // Cross-browser cancellation fallbacks use untrusted PointerEvents by design;
    // the native capture/lost-capture assertions above remain real browser input.
    const dispatchLifecyclePointer=async(type,id,x,y,button=1)=>stage.evaluate((node,args)=>{
      node.dispatchEvent(new PointerEvent(args.type,{
        bubbles:true,cancelable:true,pointerId:args.id,pointerType:"mouse",button:args.button,
        buttons:["pointerup","pointercancel","lostpointercapture"].includes(args.type)?0:args.button===1?4:1,
        clientX:args.x,clientY:args.y,relatedTarget:args.type==="pointerout"?document.body:null,
      }));
    },{type,id,x,y,button});
    const waitForCameraChange=async(previous,message)=>page.waitForFunction(
      value=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==value,
      previous,{timeout:3000},
    ).catch(()=>{throw new Error(name+": "+message);});

    let lifecyclePoint=await center();
    let lifecycleBefore=await camera();
    let lifecyclePanEnd=await panPoint(lifecyclePoint,24,16);
    await dispatchLifecyclePointer("pointerdown",701,lifecyclePoint.x,lifecyclePoint.y);
    await dispatchLifecyclePointer("pointermove",701,lifecyclePanEnd.x,lifecyclePanEnd.y);
    await waitForCameraChange(lifecycleBefore,"pointercancel setup did not pan.");
    await dispatchLifecyclePointer("pointercancel",701,lifecyclePanEnd.x,lifecyclePanEnd.y);
    let lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",701,lifecyclePoint.x+160,lifecyclePoint.y+100);
    assert.equal(await camera(),lifecycleAfter,name+": pointercancel must invalidate the old pan baseline.");
    const cancelReuseStart={x:lifecyclePoint.x+4,y:lifecyclePoint.y+4},cancelReuseEnd=await panPoint(cancelReuseStart,18,12);
    await dispatchLifecyclePointer("pointerdown",701,cancelReuseStart.x,cancelReuseStart.y);
    await dispatchLifecyclePointer("pointermove",701,cancelReuseEnd.x,cancelReuseEnd.y);
    await waitForCameraChange(lifecycleAfter,"reused pointer ID after cancellation did not establish a fresh pan.");
    await dispatchLifecyclePointer("pointerup",701,cancelReuseEnd.x,cancelReuseEnd.y);

    // Uncaptured pointerleave, blur and hidden-tab transitions must all abort.
    lifecyclePoint=await center();
    lifecycleBefore=await camera();
    lifecyclePanEnd=await panPoint(lifecyclePoint,20,12);
    await dispatchLifecyclePointer("pointerdown",702,lifecyclePoint.x,lifecyclePoint.y);
    await dispatchLifecyclePointer("pointermove",702,lifecyclePanEnd.x,lifecyclePanEnd.y);
    await waitForCameraChange(lifecycleBefore,"pointerleave setup did not pan.");
    await dispatchLifecyclePointer("pointerout",702,lifecyclePoint.x+180,lifecyclePoint.y+120);
    lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",702,lifecyclePoint.x+220,lifecyclePoint.y+150);
    assert.equal(await camera(),lifecycleAfter,name+": uncaptured pointerleave must cancel the gesture.");

    lifecyclePoint=await center();
    lifecycleBefore=await camera();
    lifecyclePanEnd=await panPoint(lifecyclePoint,20,12);
    await dispatchLifecyclePointer("pointerdown",703,lifecyclePoint.x,lifecyclePoint.y);
    await dispatchLifecyclePointer("pointermove",703,lifecyclePanEnd.x,lifecyclePanEnd.y);
    await waitForCameraChange(lifecycleBefore,"window-blur setup did not pan.");
    await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
    lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",703,lifecyclePoint.x+180,lifecyclePoint.y+120);
    assert.equal(await camera(),lifecycleAfter,name+": window blur must cancel the gesture.");

    lifecyclePoint=await center();
    lifecycleBefore=await camera();
    lifecyclePanEnd=await panPoint(lifecyclePoint,20,12);
    await dispatchLifecyclePointer("pointerdown",704,lifecyclePoint.x,lifecyclePoint.y);
    await dispatchLifecyclePointer("pointermove",704,lifecyclePanEnd.x,lifecyclePanEnd.y);
    await waitForCameraChange(lifecycleBefore,"visibility-change setup did not pan.");
    await page.evaluate(()=>{
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",704,lifecyclePoint.x+180,lifecyclePoint.y+120);
    assert.equal(await camera(),lifecycleAfter,name+": hidden-tab transition must cancel the gesture.");
    await page.evaluate(()=>{
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });

    // ResizeObserver must invalidate an in-flight baseline after its geometry frame.
    lifecyclePoint=await center();
    await dispatchLifecyclePointer("pointerdown",705,lifecyclePoint.x,lifecyclePoint.y);
    await page.setViewportSize({width:1280,height:800});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",705,lifecyclePoint.x+180,lifecyclePoint.y+120);
    assert.equal(await camera(),lifecycleAfter,name+": resize must invalidate the active pointer baseline.");
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

    // A tool transition during a live pointer sequence must not leak the old pan.
    lifecyclePoint=await center();
    lifecycleBefore=await camera();
    lifecyclePanEnd=await panPoint(lifecyclePoint,20,12);
    await dispatchLifecyclePointer("pointerdown",706,lifecyclePoint.x,lifecyclePoint.y);
    await dispatchLifecyclePointer("pointermove",706,lifecyclePanEnd.x,lifecyclePanEnd.y);
    await waitForCameraChange(lifecycleBefore,"tool-change setup did not pan.");
    await page.locator('.strat-tool-rail button[title="Add pin"]').click();
    lifecycleAfter=await camera();
    await dispatchLifecyclePointer("pointermove",706,lifecyclePoint.x+180,lifecyclePoint.y+120);
    assert.equal(await camera(),lifecycleAfter,name+": changing tools must invalidate the old pan sequence.");
    await page.locator('.strat-tool-rail button[title="Select and move"]').click();

    // Reset the camera, then enlarge it until the selected pan direction has
    // enough legal travel for both pointer moves. Fit + a fixed number of zoom
    // clicks is not deterministic across viewport/browser geometry: at 1.2x
    // the map can still have less than 34px of horizontal travel.
    await fit.click();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

    // Space keyup does not reinterpret or prematurely terminate the active drag.
    await page.evaluate(()=>{
      const stage=Array.from(document.querySelectorAll(".strat-map-viewport .strat-map-stage")).find(node=>node.getClientRects().length>0);
      window.__stratSpacePanEvents=[];
      if(stage)for(const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture","pointerleave","pointerout"]){
        stage.addEventListener(type,event=>window.__stratSpacePanEvents.push({type,pointerId:event.pointerId,pointerType:event.pointerType,buttons:event.buttons,x:event.clientX,y:event.clientY,relatedTarget:event.relatedTarget?String(event.relatedTarget.className):""}),true);
      }
      window.addEventListener("blur",()=>window.__stratSpacePanEvents.push({type:"window-blur"}));
    });
    await viewport.focus();
    // Use a confirmed unobstructed stage pixel so this keyboard-modified pan
    // begins on the board background in every engine, not on an annotation.
    lifecyclePoint=await stage.evaluate(node=>{
      const rect=node.getBoundingClientRect();
      for(let y=.2;y<=.8;y+=.04)for(let x=.2;x<=.8;x+=.04){
        const clientX=rect.left+rect.width*x,clientY=rect.top+rect.height*y;
        if(document.elementFromPoint(clientX,clientY)===node)return{x:clientX,y:clientY};
      }
      return{x:rect.left+rect.width/2,y:rect.top+rect.height/2};
    });
    let spacePanDelta,spacePanSignX=0,spacePanSignY=0,remainingX=0,remainingY=0;
    for(let zoomAttempt=0;zoomAttempt<12;zoomAttempt++){
      spacePanDelta=await panDirection(18,12);
      spacePanSignX=Math.sign(spacePanDelta.x);spacePanSignY=Math.sign(spacePanDelta.y);
      remainingX=spacePanDelta.x<0?spacePanDelta.currentX-spacePanDelta.minX:spacePanDelta.x>0?spacePanDelta.maxX-spacePanDelta.currentX:0;
      remainingY=spacePanDelta.y<0?spacePanDelta.currentY-spacePanDelta.minY:spacePanDelta.y>0?spacePanDelta.maxY-spacePanDelta.currentY:0;
      if((spacePanSignX&&remainingX>=36)&&(spacePanSignY&&remainingY>=26))break;
      if(await zoomIn.isDisabled())break;
      await zoomIn.click();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    }
    if(!spacePanSignX||!spacePanSignY||remainingX<36||remainingY<26){
      throw new Error(name+": Space-pan regression could not establish 36px horizontal and 26px vertical travel after adaptive zoom. "+JSON.stringify({spacePanDelta,remainingX,remainingY}));
    }
    await page.keyboard.down("Space");
    await page.mouse.move(lifecyclePoint.x,lifecyclePoint.y);
    await page.mouse.down();
    await page.mouse.move(lifecyclePoint.x+spacePanSignX*18,lifecyclePoint.y+spacePanSignY*12,{steps:2});
    const afterSpaceStart=await camera();
    await page.keyboard.up("Space");
    await page.mouse.move(lifecyclePoint.x+spacePanSignX*34,lifecyclePoint.y+spacePanSignY*24,{steps:2});
    const afterSpaceReleaseMove=await camera();
    const spacePanEvents=await page.evaluate(()=>window.__stratSpacePanEvents??[]);
    assert.notEqual(afterSpaceReleaseMove,afterSpaceStart,name+": Space release while the pointer is down must preserve the active gesture baseline. "+JSON.stringify(spacePanEvents));
    await page.mouse.up();

    // Blur while Space is held cancels the active camera gesture.
    lifecyclePoint=await center();
    await page.keyboard.down("Space");
    await page.mouse.move(lifecyclePoint.x,lifecyclePoint.y);
    await page.mouse.down();
    await page.mouse.move(lifecyclePoint.x+18,lifecyclePoint.y+12,{steps:2});
    await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
    lifecycleAfter=await camera();
    await page.mouse.move(lifecyclePoint.x+100,lifecyclePoint.y+80);
    assert.equal(await camera(),lifecycleAfter,name+": blur while Space is held must cancel the gesture.");
    await page.mouse.up();
    await page.keyboard.up("Space");

    // Escape cancels a real middle-button pan without a later move continuing it.
    lifecyclePoint=await center();
    await page.mouse.move(lifecyclePoint.x,lifecyclePoint.y);
    await page.mouse.down({button:"middle"});
    await page.mouse.move(lifecyclePoint.x+20,lifecyclePoint.y+12,{steps:2});
    await page.keyboard.press("Escape");
    lifecycleAfter=await camera();
    await page.mouse.move(lifecyclePoint.x+120,lifecyclePoint.y+90);
    assert.equal(await camera(),lifecycleAfter,name+": Escape must cancel the active pan.");
    await page.mouse.up({button:"middle"});

    await fit.click();
    await zoomIn.click();
    const beforeSpace = await camera();
    point = await center();
    await page.mouse.move(point.x, point.y);
    await page.keyboard.down("Space");
    await page.mouse.down();
    await page.mouse.move(point.x + 25, point.y + 17, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up("Space");
    assert.notEqual(await camera(), beforeSpace, name + ": Space+primary drag must pan.");

    await fit.click();
    const fitCamera = await camera();
    const wheelPrevented = await page.evaluate(() => {
      const target = document.querySelector(".strat-map-viewport");
      const event = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
      target?.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(wheelPrevented, false, name + ": ordinary wheel at 1x must remain page scrolling.");
    assert.equal(await camera(), fitCamera, name + ": ordinary wheel at 1x must not move the camera.");

    const ctrlWheelResult=await page.evaluate(()=>{
      const target=document.querySelector(".strat-map-viewport");
      const event=new WheelEvent("wheel",{deltaY:-120,bubbles:true,cancelable:true,ctrlKey:true});
      target?.dispatchEvent(event);
      return {prevented:event.defaultPrevented};
    });
    assert.equal(ctrlWheelResult.prevented,true,name+": Ctrl+wheel zoom must cancel the browser's native page-zoom gesture.");
    const metaWheelResult=await page.evaluate(()=>{
      const target=document.querySelector(".strat-map-viewport");
      const event=new WheelEvent("wheel",{deltaY:-80,bubbles:true,cancelable:true,metaKey:true});
      target?.dispatchEvent(event);
      return {prevented:event.defaultPrevented};
    });
    assert.equal(metaWheelResult.prevented,true,name+": Meta+wheel zoom must cancel the browser's native page-zoom gesture.");

    // Repeat real middle-button pan at several zoom levels. Try all directions
    // so camera-bound clamping cannot turn a valid gesture into a false failure.
    for(const zoomClicks of [1,2,4]){
      await fit.click();
      for(let index=0;index<zoomClicks;index++)await zoomIn.click();
      const beforeZoomLevelPan=await camera();
      let movedAtThisZoom=false;
      for(const [dx,dy] of [[24,0],[-24,0],[0,20],[0,-20],[20,14],[-20,14],[20,-14],[-20,-14]]){
        point=await center();
        await page.mouse.move(point.x,point.y);
        await page.mouse.down({button:"middle"});
        await page.mouse.move(point.x+dx,point.y+dy,{steps:2});
        await page.mouse.up({button:"middle"});
        if(await camera()!==beforeZoomLevelPan){movedAtThisZoom=true;break;}
      }
      assert.equal(movedAtThisZoom,true,name+": middle-button pan must remain usable at zoom level "+zoomClicks+".");
    }

    await page.keyboard.down("Control");
    point = await center();
    await page.mouse.move(point.x + 20, point.y + 12);
    await page.mouse.wheel(0, -300);
    await page.keyboard.up("Control");
    await page.waitForFunction(() => Number(document.querySelector(".strat-canvas-toolbar strong")?.textContent?.replace("%", "")) > 100);
    assert.ok(Number((await page.locator(".strat-canvas-toolbar strong").textContent()).replace("%", "")) > 100, name + ": Ctrl+wheel must zoom.");

    assert.deepEqual(errors, [], name + ": no browser runtime errors.");
    console.log(name + " desktop gesture smoke passed.");
  } finally {
    await browser.close();
  }
}
