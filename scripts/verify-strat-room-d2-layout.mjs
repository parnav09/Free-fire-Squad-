import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
const server=spawn("npm",["run","dev","--","--host","127.0.0.1"],{stdio:"ignore"});
let browser;
try{
 mkdirSync("artifacts",{recursive:true});
 let ready=false;for(let i=0;i<60;i++){try{const r=await fetch("http://127.0.0.1:5173/strat-room-design-preview");if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
 if(!ready)throw new Error("Vite server did not become ready");
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();
 const viewports=[{width:360,height:640},{width:390,height:844},{width:430,height:932},{width:768,height:1024},{width:1280,height:720},{width:1920,height:1080}];
 for(const viewport of viewports){
  await page.setViewportSize(viewport);await page.goto("http://127.0.0.1:5173/strat-room-design-preview");await page.waitForSelector(".sr-map-stage");
  const geometry=await page.evaluate(()=>{const visible=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,display:getComputedStyle(e).display};};const controls=[...document.querySelectorAll(".sr-d2 button,.sr-d2 a")].filter(e=>getComputedStyle(e).display!=="none"&&e.getBoundingClientRect().width>0);return {rail:visible(".sr-toolrail"),panel:visible(".sr-sidepanel"),canvas:visible(".sr-canvas-column"),stage:visible(".sr-map-stage"),small:innerWidth<=768?controls.filter(e=>e.getBoundingClientRect().width<44||e.getBoundingClientRect().height<44).map(e=>e.textContent.trim()||e.getAttribute("aria-label")):[]};});
  if(!geometry.stage||geometry.stage.width<160||geometry.stage.height<180)throw new Error("Map stage collapsed at "+JSON.stringify(viewport));
  if(geometry.small.length)throw new Error("Undersized targets at "+JSON.stringify(viewport)+": "+geometry.small.join(", "));
  if(viewport.width>=768&&(!geometry.rail||!geometry.panel||geometry.rail.width===0||geometry.panel.width===0))throw new Error("Desktop/tablet rail or panel missing at "+JSON.stringify(viewport));
  await page.screenshot({path:"artifacts/strat-room-d2-"+viewport.width+"x"+viewport.height+".png",fullPage:true});
 }
 await page.setViewportSize({width:1280,height:720});await page.goto("http://127.0.0.1:5173/strat-room-design-preview");
 await page.locator(".sr-map-stage").click();await page.keyboard.press("p");if(!(await page.locator(".sr-toolrail button").nth(1).getAttribute("class")).includes("active"))throw new Error("P shortcut did not select Pen");
 await page.keyboard.press("f");await page.waitForSelector(".sr-follow-popover");await page.keyboard.press("Escape");if(await page.locator(".sr-follow-popover").count())throw new Error("Escape did not close Follow");
 console.log("D2 browser checks PASS: 6 viewport layouts, screenshots captured, keyboard shortcuts verified.");
}finally{if(browser)await browser.close();server.kill("SIGTERM");}
