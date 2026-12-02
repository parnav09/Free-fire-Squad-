import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const root=process.cwd();
const vite=spawn(process.execPath,[resolve(root,"node_modules/vite/bin/vite.js"),"--config","scripts/peer-daily-evolution-visual/vite.config.ts"],{cwd:root,stdio:["ignore","pipe","pipe"]});
let output="";
vite.stdout.on("data",chunk=>output+=chunk.toString());
vite.stderr.on("data",chunk=>output+=chunk.toString());
const base="http://127.0.0.1:4180/";
const ready=async()=>{
  for(let i=0;i<80;i++){
    try{const response=await fetch(base);if(response.ok)return;}
    catch{}
    if(vite.exitCode!==null)throw new Error("Peer Daily Evolution visual harness exited early:\n"+output);
    await delay(500);
  }
  throw new Error("Peer Daily Evolution visual harness did not start:\n"+output);
};
let browser;
try{
  await ready();
  browser=await chromium.launch({headless:true});
  mkdirSync(resolve(root,"test-results/peer-daily-evolution"),{recursive:true});
  const viewports=[{name:"phone-320",width:320,height:760},{name:"phone-360",width:360,height:800},{name:"phone-390",width:390,height:844},{name:"phone-412",width:412,height:915},{name:"phone-430",width:430,height:932},{name:"phone-landscape",width:844,height:390},{name:"tablet-portrait",width:768,height:1024},{name:"tablet-landscape",width:1024,height:768},{name:"laptop",width:1280,height:800},{name:"desktop",width:1440,height:900}];
  for(const viewport of viewports){
    const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:viewport.width<=640?2:1});
    const pageErrors=[];
    page.on("pageerror",error=>pageErrors.push(error.message));
    await page.goto(base,{waitUntil:"networkidle"});
    await page.locator(".peer-evolution-shell").waitFor({state:"visible"});
    await page.locator(".peer-my-evolution").waitFor({state:"visible"});
    await page.locator(".peer-my-evolution-chart svg").waitFor({state:"visible"});
    const statusGrid=page.locator(".peer-operations-aggregate-grid");
    await statusGrid.waitFor({state:"visible"});
    const statusCards=await statusGrid.locator(":scope > *").count();
    assert.equal(statusCards,4,viewport.name+" Activity Board must contain exactly four status cards");
    const statusLabels=await statusGrid.locator(":scope > * span").allTextContents();
    assert.deepEqual(statusLabels.map(label=>label.trim()),["Completed","In Progress","Not Started","Not Completed"],viewport.name+" status card labels/order must remain canonical");
    const statusGridText=await statusGrid.textContent()??"";
    assert.equal(statusGridText.includes("\\n"),false,viewport.name+" status grid must not render a literal backslash-n");
    const statusColumns=await statusGrid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(Boolean).length);
    assert.equal(statusColumns,viewport.width<=640?2:4,viewport.name+" Activity Board status grid column count");
    const metrics=await page.evaluate(()=>({
      width:window.innerWidth,
      documentWidth:document.documentElement.scrollWidth,
      bodyWidth:document.body.scrollWidth,
      shortButtons:[...document.querySelectorAll(".peer-evolution-shell button,.peer-evolution-operations button,.peer-my-evolution button")].filter(el=>getComputedStyle(el).display!=="none").map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})).filter(rect=>rect.width<44||rect.height<44),
      clippedButtons:[...document.querySelectorAll(".peer-evolution-shell button,.peer-evolution-operations button,.peer-my-evolution button")].filter(el=>getComputedStyle(el).display!=="none").filter(el=>el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2).map(el=>({text:(el.innerText||"").trim(),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight})),
      overlappingButtons:(()=>{const buttons=[...document.querySelectorAll(".peer-evolution-shell button,.peer-evolution-operations button,.peer-my-evolution button")].filter(el=>getComputedStyle(el).display!=="none").map(el=>({text:(el.innerText||"").trim(),r:el.getBoundingClientRect()}));const overlaps=[];for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++){const a=buttons[i].r,b=buttons[j].r;const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(w>1&&h>1)overlaps.push([buttons[i].text,buttons[j].text]);}return overlaps;})(),
      ratingRails:[...document.querySelectorAll(".peer-evolution-dimension .mhre-rail[role=slider]")].map(el=>({min:el.getAttribute("aria-valuemin"),max:el.getAttribute("aria-valuemax"),width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})),
      shortRatingCells:[...document.querySelectorAll(".mhre-number")].map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})).filter(rect=>rect.width<44||rect.height<44),
      overlappingRatingCells:(()=>{const rails=[...document.querySelectorAll(".mhre-rail-items")];const overlaps=[];for(const rail of rails){const cells=[...rail.querySelectorAll(".mhre-number")].map(el=>({text:el.textContent,r:el.getBoundingClientRect()}));for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){const a=cells[i].r,b=cells[j].r;const w=Math.min(a.right,b.right)-Math.max(a.left,b.left),h=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(w>1&&h>1)overlaps.push([cells[i].text,cells[j].text]);}}return overlaps;})(),
      clippedRatingReadouts:[...document.querySelectorAll(".mhre-value-readout")].filter(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1).length,
      shortFields:[...document.querySelectorAll(".peer-evolution-shell select,.peer-evolution-shell textarea,.peer-evolution-operations input[type=time],.peer-my-evolution input,.peer-my-evolution select,.peer-my-evolution textarea")].filter(el=>getComputedStyle(el).display!=="none").map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})).filter(rect=>rect.width<44||rect.height<44)
    }));
    assert.ok(metrics.documentWidth<=metrics.width+1,viewport.name+" horizontal document overflow: "+JSON.stringify(metrics));
    assert.ok(metrics.bodyWidth<=metrics.width+1,viewport.name+" horizontal body overflow: "+JSON.stringify(metrics));
    assert.equal(metrics.shortButtons.length,0,viewport.name+" has undersized button hitboxes: "+JSON.stringify(metrics.shortButtons));
    assert.equal(metrics.clippedButtons.length,0,viewport.name+" has clipped or colliding button text: "+JSON.stringify(metrics.clippedButtons));
    assert.equal(metrics.overlappingButtons.length,0,viewport.name+" has overlapping button hitboxes: "+JSON.stringify(metrics.overlappingButtons));
    assert.equal(metrics.shortFields.length,0,viewport.name+" has undersized fields: "+JSON.stringify(metrics.shortFields));
    assert.equal(metrics.ratingRails.length,8,viewport.name+" must render all eight canonical rating rails");
    assert.ok(metrics.ratingRails.every(rail=>rail.min==="0"&&rail.max==="10"&&rail.height>=44),viewport.name+" rating rail scale or hit area is incorrect: "+JSON.stringify(metrics.ratingRails));
    assert.equal(metrics.shortRatingCells.length,0,viewport.name+" has undersized rating number targets: "+JSON.stringify(metrics.shortRatingCells));
    assert.equal(metrics.overlappingRatingCells.length,0,viewport.name+" has overlapping rating number cells: "+JSON.stringify(metrics.overlappingRatingCells));
    assert.equal(metrics.clippedRatingReadouts,0,viewport.name+" has clipped selected rating readouts");
    const firstRatingRail=page.locator(".peer-evolution-dimension .mhre-rail[role=slider]").first();
    assert.equal(await firstRatingRail.getAttribute("aria-valuenow"),null,viewport.name+" unanswered rating must remain unselected");
    assert.equal(await firstRatingRail.locator('[data-rating-index="5"].is-preview').count(),1,viewport.name+" midpoint must carry the centered visual state");
    assert.equal(await firstRatingRail.locator(".is-selected").count(),0,viewport.name+" must not show a stale selected-number style");
    assert.equal(await firstRatingRail.locator(".mhre-rail-track,.mhre-rail-progress").count(),0,viewport.name+" must not render the horizontal blue progress line");
    assert.equal(await firstRatingRail.locator('[data-rating-index="0"]').evaluate(el=>getComputedStyle(el).scrollSnapStop),"always",viewport.name+" zero boundary must use mandatory snap-stop");
    await firstRatingRail.locator('[data-rating-index="0"]').click();
    assert.equal(await firstRatingRail.getAttribute("aria-valuenow"),"0",viewport.name+" selecting zero must commit only after direct interaction");
    assert.equal(await firstRatingRail.locator('[data-rating-index="0"].is-preview').count(),1,viewport.name+" zero must be visually centered after selection");
    await firstRatingRail.locator('[data-rating-index="10"]').click();
    assert.equal(await firstRatingRail.getAttribute("aria-valuenow"),"10",viewport.name+" selecting ten must commit at the upper boundary");
    await page.waitForFunction(()=>{const rail=document.querySelector(".peer-evolution-dimension .mhre-rail[role=slider]");const cell=rail?.querySelector('[data-rating-index="10"]');return !!rail&&!!cell&&Math.abs((cell.getBoundingClientRect().left+cell.getBoundingClientRect().width/2)-(rail.getBoundingClientRect().left+rail.clientWidth/2))<=2;});
    const tenCenter=await firstRatingRail.evaluate(rail=>{const cell=rail.querySelector('[data-rating-index="10"]');if(!cell)return Number.POSITIVE_INFINITY;return Math.abs((cell.getBoundingClientRect().left+cell.getBoundingClientRect().width/2)-(rail.getBoundingClientRect().left+rail.clientWidth/2));});
    assert.ok(tenCenter<=2,viewport.name+" ten must physically reach the rail center: "+tenCenter);
    await firstRatingRail.locator('[data-rating-index="0"]').click();
    await page.waitForFunction(()=>{const rail=document.querySelector(".peer-evolution-dimension .mhre-rail[role=slider]");const cell=rail?.querySelector('[data-rating-index="0"]');return !!rail&&!!cell&&Math.abs((cell.getBoundingClientRect().left+cell.getBoundingClientRect().width/2)-(rail.getBoundingClientRect().left+rail.clientWidth/2))<=2;});
    const zeroCenter=await firstRatingRail.evaluate(rail=>{const cell=rail.querySelector('[data-rating-index="0"]');if(!cell)return Number.POSITIVE_INFINITY;return Math.abs((cell.getBoundingClientRect().left+cell.getBoundingClientRect().width/2)-(rail.getBoundingClientRect().left+rail.clientWidth/2));});
    assert.ok(zeroCenter<=2,viewport.name+" zero must physically reach the rail center: "+zeroCenter);
    await page.keyboard.press("Tab");
    const focus=await page.evaluate(()=>({outline:getComputedStyle(document.activeElement).outlineStyle,width:getComputedStyle(document.activeElement).outlineWidth}));
    assert.notEqual(focus.outline,"none",viewport.name+" keyboard focus outline missing");
    await page.screenshot({path:resolve(root,"test-results/peer-daily-evolution/"+viewport.name+".png"),fullPage:true});
    assert.deepEqual(pageErrors,[],viewport.name+" runtime errors");
    await page.close();
  }

  for(const rosterSize of [4,5,10]){
    const rosterPage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
    await rosterPage.goto(base+"?roster="+rosterSize,{waitUntil:"networkidle"});
    await rosterPage.locator(".peer-evolution-shell").waitFor({state:"visible"});
    assert.equal(await rosterPage.locator(".peer-evolution-roster button").count(),rosterSize-1,rosterSize+"-player team must show exactly N-1 teammate targets");
    assert.equal(await rosterPage.locator(".peer-evolution-dimension .mhre-rail[role=slider]").count(),8,rosterSize+"-player team must retain all eight magnetic rating controls");
    const rosterMetrics=await rosterPage.evaluate(()=>({width:window.innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,shortButtons:[...document.querySelectorAll(".peer-evolution-shell button")].filter(el=>el.getBoundingClientRect().width<44||el.getBoundingClientRect().height<44).length}));
    assert.ok(rosterMetrics.documentWidth<=rosterMetrics.width+1&&rosterMetrics.bodyWidth<=rosterMetrics.width+1,rosterSize+"-player roster overflows on Android-width screen: "+JSON.stringify(rosterMetrics));
    assert.equal(rosterMetrics.shortButtons,0,rosterSize+"-player roster has undersized target buttons");
    await rosterPage.screenshot({path:resolve(root,"test-results/peer-daily-evolution/roster-"+rosterSize+".png"),fullPage:true});
    await rosterPage.close();
  }

  // Dedicated IGL Criteria Studio acceptance: the previous harness only mounted
  // the evaluator and My Evolution screens, so this covers the new version editor too.
  for(const viewport of [{name:"igl-phone-320",width:320,height:760},{name:"igl-phone-360",width:360,height:800},{name:"igl-phone-390",width:390,height:844},{name:"igl-phone-412",width:412,height:915},{name:"igl-phone-430",width:430,height:932},{name:"igl-tablet-portrait",width:768,height:1024},{name:"igl-laptop",width:1280,height:800},{name:"igl-desktop",width:1440,height:900}]){
    const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:viewport.width<=640?2:1});
    const pageErrors=[];page.on("pageerror",error=>pageErrors.push(error.message));
    await page.goto(base+"?igl=1",{waitUntil:"networkidle"});
    const studio=page.locator(".peer-igl-studio");
    await studio.waitFor({state:"visible"});
    assert.equal(await studio.locator(".peer-igl-criterion").count(),3,viewport.name+" must show all three versioned IGL criteria");
    assert.equal(await studio.locator(".peer-igl-anchors textarea").evaluateAll(nodes=>nodes.filter(node=>node.closest("details")?.open).length),0,viewport.name+" anchors must remain collapsed until requested");
    await studio.locator("details summary").first().click();
    assert.equal(await studio.locator(".peer-igl-anchors textarea").evaluateAll(nodes=>nodes.filter(node=>node.closest("details")?.open).length),11,viewport.name+" expanded criterion must expose 11 rating anchors");
    const metrics=await page.evaluate(()=>({
      width:window.innerWidth,documentWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,
      shortButtons:[...document.querySelectorAll(".peer-igl-studio button")].map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})).filter(x=>x.w<44||x.h<44),
      clippedText:[...document.querySelectorAll(".peer-igl-studio button,.peer-igl-studio h3,.peer-igl-studio h4,.peer-igl-studio label")].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>(el.textContent||"").trim()),
      shortFields:[...document.querySelectorAll(".peer-igl-studio input,.peer-igl-studio textarea,.peer-igl-studio select")].map(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height})).filter(x=>x.w<44||x.h<44)
    }));
    assert.ok(metrics.documentWidth<=metrics.width+1&&metrics.bodyWidth<=metrics.width+1,viewport.name+" IGL studio horizontal overflow: "+JSON.stringify(metrics));
    assert.equal(metrics.shortButtons.length,0,viewport.name+" IGL studio buttons below 44px: "+JSON.stringify(metrics.shortButtons));
    assert.equal(metrics.shortFields.length,0,viewport.name+" IGL studio fields below 44px: "+JSON.stringify(metrics.shortFields));
    assert.deepEqual(pageErrors,[],viewport.name+" IGL studio runtime errors");
    await page.screenshot({path:resolve(root,"test-results/peer-daily-evolution/"+viewport.name+".png"),fullPage:true});
    await page.close();
  }

  const owner=await browser.newPage({viewport:{width:1280,height:800}});
  await owner.goto(base,{waitUntil:"networkidle"});
  await owner.locator(".peer-evolution-roster .peer-evolution-player").first().click();
  for(let i=0;i<8;i++)await owner.locator(".peer-evolution-dimension .mhre-rail").nth(i).locator('[data-rating-index="8"]').click();
  await owner.getByRole("button",{name:/Submit rating/}).click();
  await owner.getByText("Rating submitted. This teammate has moved to your completed list.").waitFor({state:"visible"});
  assert.equal(await owner.locator(".peer-evolution-completed-heading span").innerText(),"1","submitted teammate must move into completed list");
  const saveCalls=await owner.evaluate(()=>(window.__peerCalls??[]).filter((call)=>call.name==="peer_evolution_save_submission").length);
  assert.equal(saveCalls,1,"rating submit must call its owned RPC exactly once");
  await owner.getByRole("button",{name:/View today's report/}).click();
  await owner.getByText("ROLE & RUBRIC SNAPSHOT").waitFor({state:"visible"});
  await owner.getByText("AUTOMATIC COACHING").waitFor({state:"visible"});
  await owner.getByRole("button",{name:"Back to My Evolution"}).click();
  await owner.getByRole("button",{name:"30D"}).click();
  await owner.getByText("Sustained improvement").waitFor({state:"visible"});
  await owner.evaluate(()=>window.__peerRemoveDimension("communication"));
  await owner.locator(".peer-my-evolution-header > button").click();
  assert.equal(await owner.locator(".peer-my-evolution-dimensions > div").first().locator("strong").innerText(),"—","missing current dimension must render as unavailable, never zero");
  assert.equal(await owner.locator(".peer-my-evolution-dimension-trends > div").first().locator("strong").innerText(),"—","missing trend dimension must remain a gap, never zero");
  await owner.locator(".peer-my-evolution-today > button").click();
  assert.equal(await owner.locator(".peer-my-evolution-detail-page .peer-my-evolution-dimensions > div").first().locator("strong").innerText(),"—","historical report must not fabricate a zero for missing dimensions");
  await owner.close();
  for(const viewport of viewports){
    const settings=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:viewport.width<=640?2:1});
    await settings.goto(base+"?ops=1",{waitUntil:"networkidle"});
    await settings.locator(".peer-evolution-operations").waitFor({state:"visible"});
    const slots=settings.locator(".peer-operations-slot");
    assert.equal(await slots.count(),3,viewport.name+" reminder schedule must keep exactly three slots");
    assert.equal(await settings.locator(".peer-operations-aggregate-grid > *").count(),4,viewport.name+" activity board must keep four aggregate cards");
    const overflow=await settings.evaluate(()=>({doc:document.documentElement.scrollWidth,body:document.body.scrollWidth,width:innerWidth}));
    assert.ok(overflow.doc<=overflow.width+1&&overflow.body<=overflow.width+1,viewport.name+" reminder settings overflow: "+JSON.stringify(overflow));
    await settings.close();
  }
  const member=await browser.newPage({viewport:{width:1280,height:800}});
  await member.goto(base+"?ops=1&role=member",{waitUntil:"networkidle"});
  await member.locator(".peer-evolution-operations").waitFor({state:"visible"});
  assert.equal(await member.locator(".peer-operations-save").count(),0,"non-owner must not receive the schedule save action");
  assert.equal(await member.locator(".peer-operations-slot input").first().isDisabled(),true,"non-owner reminder controls must be read-only");
  await member.close();
  console.log("Peer Daily Evolution responsive acceptance PASS: 320, 360, 390, 412, 430, landscape 844, 768, 1024, 1280, 1440; 4/5/10-player UI rosters; button hitboxes, text clipping/overlap, no horizontal overflow, rating submission, privacy, report detail, trends and keyboard focus. Reminder Settings: three slots, 10 responsive viewports, owner/member permission states.");
}finally{ 320, 360, 390, 412, 430, landscape 844, 768, 1024, 1280, 1440; 4/5/10-player UI rosters; button hitboxes, text clipping/overlap, no horizontal overflow, rating submission, privacy, report detail, trends and keyboard focus.");
}finally{
  if(browser)await browser.close();
  vite.kill("SIGTERM");
}
