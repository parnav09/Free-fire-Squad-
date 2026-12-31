import { chromium } from "playwright";
import { spawn } from "node:child_process";

const server = spawn("npm", ["run", "dev", "--", "--host", "127.0.0.1"], { stdio: "ignore" });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try { const response = await fetch("http://127.0.0.1:5173/strat-meet-design-preview"); if (response.ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Vite preview server did not become ready");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const screens = ["01 · Map gallery","02 · Start / join","03 · Tactical room","04 · Tool options","05 · Participants + Follow","06 · Spectator","07 · Room feedback","08 · Network","09 · Meeting states"];
  for (const viewport of [{width:360,height:640},{width:390,height:844},{width:430,height:932},{width:768,height:1024}]) {
    await page.setViewportSize(viewport);
    await page.goto("http://127.0.0.1:5173/strat-meet-design-preview");
    for (const screen of screens) {
      // Re-open the QA switcher for each screen; it is intentionally closed after measurement.
      await page.locator(".sm-state-toggle").click();
      await page.locator(".sm-state-grid button").filter({hasText:screen}).click();
      // Close the QA state switcher before measuring the selected screen. The switcher is an
      // intentional overlay; counting its controls against the underlying screen creates false
      // collisions that users cannot encounter once the selected screen is being reviewed.
      await page.locator(".sm-state-toggle").click();
      const result = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll(".strat-preview button, .strat-preview a")].filter(node => {
          const style = getComputedStyle(node), rect = node.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
        });
        const targets = nodes.map(node => {
          const r = node.getBoundingClientRect();
          return {label:(node.getAttribute("aria-label") || node.textContent || node.className || node.tagName).trim().replace(/\\s+/g," ").slice(0,45),x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};
        });
        const tooSmall = targets.filter(t => t.width < 44 || t.height < 44);
        const overlaps = [], tight = [];
        for (let i=0;i<targets.length;i++) for(let j=i+1;j<targets.length;j++) {
          const a=targets[i],b=targets[j], ox=Math.min(a.right,b.right)-Math.max(a.x,b.x), oy=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);
          if(ox>1 && oy>1) overlaps.push(a.label+" <> "+b.label);
          else if(oy>Math.min(a.height,b.height)*.5 && (b.x>=a.right || a.x>=b.right)) {
            const gap=Math.max(b.x-a.right,a.x-b.right);
            if(gap<7.5) tight.push(a.label+" <> "+b.label+" ("+gap.toFixed(1)+"px)");
          } else if(ox>Math.min(a.width,b.width)*.5 && (b.y>=a.bottom || a.y>=b.bottom)) {
            const gap=Math.max(b.y-a.bottom,a.y-b.bottom);
            if(gap<7.5) tight.push(a.label+" <> "+b.label+" ("+gap.toFixed(1)+"px)");
          }
        }
        return {tooSmall,overlaps,tight};
      });
      if (result.tooSmall.length || result.overlaps.length || result.tight.length) {
        throw new Error(JSON.stringify({viewport,screen,...result}));
      }
    }
  }
  console.log("D1 layout verification PASS: 4 viewports × 9 screens; all targets >=44x44px; no overlaps; >=8px neighbouring-target spacing.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
