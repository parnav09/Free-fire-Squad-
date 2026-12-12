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

    const initial = await camera();
    let point = await center();
    await page.mouse.click(point.x, point.y);
    assert.equal(await camera(), initial, name + ": left click must not pan.");

    await page.mouse.click(point.x, point.y, { button: "right" });
    assert.equal(await camera(), initial, name + ": right click must not pan.");
    assert.equal(await page.locator(".strat-board-context-menu").count(), 1, name + ": right click must open the board menu.");
    await page.locator('.strat-board-context-menu [role="menuitem"]').filter({ hasText: "Cancel" }).click();

    await zoomIn.click();
    const zoomed = await camera();
    point = await center();
    await page.mouse.move(point.x, point.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(point.x + 28, point.y + 18, { steps: 3 });
    await page.mouse.up({ button: "middle" });
    assert.notEqual(await camera(), zoomed, name + ": middle-button drag must pan at enlarged zoom.");

    const beforeTrackpadPan=await camera();
    point=await center();
    await page.mouse.move(point.x,point.y);
    await page.mouse.wheel(24,32);
    await page.waitForFunction(previous=>document.querySelector(".strat-map-stage")?.getAttribute("style")!==previous,beforeTrackpadPan);
    assert.notEqual(await camera(),beforeTrackpadPan,name+": horizontal and vertical trackpad deltas must translate the enlarged map.");

    // Exercise the engine's pointer-capture loss path with a real pointer ID,
    // then start another pan after the browser releases the original capture.
    point=await center();
    await page.locator(".strat-map-stage").evaluate(node=>{
      node.addEventListener("pointerdown",event=>{window.__stratMeetCrossBrowserPointerId=event.pointerId;},{capture:true,once:true});
    });
    await page.mouse.move(point.x,point.y);
    await page.mouse.down({button:"middle"});
    await page.mouse.move(point.x+22,point.y+14,{steps:2});
    const capturedPointerId=await page.evaluate(()=>window.__stratMeetCrossBrowserPointerId);
    assert.equal(typeof capturedPointerId,"number",name+": browser pointer ID must be observable for capture recovery.");
    await stage.evaluate((node,pointerId)=>node.dispatchEvent(new PointerEvent("lostpointercapture",{bubbles:true,cancelable:false,pointerId,pointerType:"mouse",button:1,buttons:0})),capturedPointerId);
    await page.mouse.up({button:"middle"});
    const afterLostCapture=await camera();
    point=await center();
    await page.mouse.move(point.x,point.y);
    await page.mouse.down({button:"middle"});
    await page.mouse.move(point.x-18,point.y-12,{steps:2});
    await page.mouse.up({button:"middle"});
    assert.notEqual(await camera(),afterLostCapture,name+": a new gesture after lost pointer capture must use a fresh baseline.");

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
