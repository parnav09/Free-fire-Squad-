import { writeFile } from "node:fs/promises";
const required=["SUPABASE_ACCESS_TOKEN","SUPABASE_PROJECT_REF","VERCEL_TOKEN","VERCEL_PROJECT_ID"];
const missing=required.filter(key=>!process.env[key]);
if(missing.length){console.log(JSON.stringify({status:"SKIPPED",reason:"Management API credentials are not configured",missing}));process.exit(0);}
const headers={Authorization:"Bearer "+process.env.SUPABASE_ACCESS_TOKEN};
const vercelHeaders={Authorization:"Bearer "+process.env.VERCEL_TOKEN};
async function get(url,headers){
 const response=await fetch(url,{headers});
 if(!response.ok)throw new Error("Management API request failed ("+response.status+") for "+new URL(url).host);
 return response.json();
}
const supabase=await get("https://api.supabase.com/v1/projects/"+encodeURIComponent(process.env.SUPABASE_PROJECT_REF),headers);
const teamQuery=process.env.VERCEL_TEAM_ID?"?teamId="+encodeURIComponent(process.env.VERCEL_TEAM_ID):"";
const project=await get("https://api.vercel.com/v9/projects/"+encodeURIComponent(process.env.VERCEL_PROJECT_ID)+teamQuery,vercelHeaders);
let deployment=null;
if(process.env.VERCEL_DEPLOYMENT_ID){
 deployment=await get("https://api.vercel.com/v13/deployments/"+encodeURIComponent(process.env.VERCEL_DEPLOYMENT_ID)+teamQuery,vercelHeaders);
}
const supabaseRegion=supabase.region??null;
const vercelRegions=deployment?.regions??project.regions??[];
const normalized=Array.isArray(vercelRegions)?vercelRegions:[];
const nearestCloudRegion={
 bom1:"ap-south-1",bom1a:"ap-south-1",sin1:"ap-southeast-1",hkg1:"ap-east-1",
 syd1:"ap-southeast-2",sfo1:"us-west-1",pdx1:"us-west-2",iad1:"us-east-1",
 cle1:"us-east-2",dub1:"eu-west-1",lhr1:"eu-west-2",fra1:"eu-central-1",
 arn1:"eu-north-1",gru1:"sa-east-1"
};
const matched=normalized.some(region=>nearestCloudRegion[String(region).toLowerCase()]===supabaseRegion);
const report={
 status:supabaseRegion&&normalized.length?(matched?"ALIGNED":"REVIEW_REQUIRED"):"INSUFFICIENT_REGION_METADATA",
 supabase:{project_ref:supabase.ref??process.env.SUPABASE_PROJECT_REF,region:supabaseRegion},
 vercel:{project_id:project.id??process.env.VERCEL_PROJECT_ID,project_name:project.name??null,configured_regions:normalized,deployment_id:deployment?.id??null,deployment_checked:Boolean(deployment),project_configured_regions:project.regions??[]},
 region_mapping:"Known Vercel region codes only; configured deployment/project regions are not proof of runtime placement or measured user-to-function RTT.",
 measured_at:new Date().toISOString()
};
await writeFile(process.env.STRAT_MEET_REGION_REPORT_PATH??"strat-meet-region-audit-report.json",JSON.stringify(report,null,2)+"\n");
console.log("STRAT_MEET_REGION_AUDIT "+JSON.stringify(report));
if(report.status==="REVIEW_REQUIRED")process.exitCode=2;
