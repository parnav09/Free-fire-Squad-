import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const endpoint=process.env.STRAT_MEET_ANDROID_CDP_URL;
if(!endpoint){console.log(JSON.stringify({status:"SKIPPED",reason:"Connect a physical Android Chrome debugging endpoint to collect device-specific frame data."}));process.exit(0);}
const browser=await chromium.connectOverCDP(endpoint);
try{
 const context=browser.contexts()[0];
 if(!context)throw new Error("No debuggable Android browser context found.");
 let page=context.pages()[0];
 if(!page)page=await context.newPage();
 if(process.env.STRAT_MEET_DEVICE_URL){
  const target=new URL(process.env.STRAT_MEET_DEVICE_URL);
  if(target.protocol!=="https:"&&target.hostname!=="localhost"&&target.hostname!=="127.0.0.1")throw new Error("Device profiling target must use HTTPS or localhost.");
  await page.goto(target.toString(),{waitUntil:"domcontentloaded",timeout:30000});
 }
 const result=await page.evaluate(async()=>{
  const frameIntervals=[];const longTasks=[];let previous=0;let frameCount=0;
  const observer=typeof PerformanceObserver!=="undefined"?new PerformanceObserver(list=>{
   for(const entry of list.getEntries())longTasks.push({duration_ms:entry.duration,start_ms:entry.startTime});
  }):null;
  try{observer?.observe({type:"longtask",buffered:true});}catch{}
  const started=performance.now();
  await new Promise(resolve=>{
   const sample=now=>{
    if(previous)frameIntervals.push(now-previous);
    previous=now;frameCount++;
    if(now-started<15000)requestAnimationFrame(sample);else resolve();
   };
   requestAnimationFrame(sample);
  });
  observer?.disconnect();
  const sorted=[...frameIntervals].sort((a,b)=>a-b);
  const pct=p=>sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]:null;
  const longTaskDurations=longTasks.map(item=>item.duration_ms).sort((a,b)=>a-b);
  const longTaskP95=longTaskDurations.length?longTaskDurations[Math.min(longTaskDurations.length-1,Math.ceil(longTaskDurations.length*.95)-1)]:null;
  const nav=navigator,elapsed=performance.now()-started;
  const memory=(performance as Performance & {memory?:{usedJSHeapSize:number;totalJSHeapSize:number;jsHeapSizeLimit:number}}).memory;
  const longTaskTotal=longTasks.reduce((sum,item)=>sum+item.duration_ms,0);
  return {
   user_agent:nav.userAgent,viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},
   hardware_concurrency:nav.hardwareConcurrency??null,device_memory_gb:nav.deviceMemory??null,
   duration_ms:elapsed,frames:frameCount,
   frame_interval_ms:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:sorted.at(-1)??null},
   estimated_dropped_frames:frameIntervals.filter(value=>value>25).length,
   long_tasks:{count:longTasks.length,total_ms:longTaskTotal,p95_ms:longTaskP95,max_ms:Math.max(0,...longTaskDurations),main_thread_long_task_occupancy_percent:elapsed>0?Math.min(100,longTaskTotal/elapsed*100):0},
   js_heap:{used_mb:memory?Math.round(memory.usedJSHeapSize/1048576*100)/100:null,total_mb:memory?Math.round(memory.totalJSHeapSize/1048576*100)/100:null,limit_mb:memory?Math.round(memory.jsHeapSizeLimit/1048576*100)/100:null},
   measured_at:new Date().toISOString()
  };
 });
 await writeFile(process.env.STRAT_MEET_DEVICE_REPORT_PATH??"strat-meet-android-device-profile.json",JSON.stringify(result,null,2)+"\n");
 console.log("STRAT_MEET_ANDROID_DEVICE_PROFILE "+JSON.stringify(result));
}finally{await browser.close();}
