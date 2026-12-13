import { createClient } from "npm:@supabase/supabase-js@2.117.1";

function constantTimeEquals(left:string,right:string):boolean {
  if(left.length!==right.length)return false;
  let diff=0;for(let i=0;i<left.length;i++)diff|=left.charCodeAt(i)^right.charCodeAt(i);
  return diff===0;
}
function json(status:number,body:Record<string,unknown>){
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
}
function adminClient(){
  const url=Deno.env.get("SUPABASE_URL");
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")??JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")??"{}").default;
  if(!url||!key)throw new Error("Supabase service credentials are not configured.");
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
Deno.serve(async(req)=>{
  if(req.method!=="POST")return json(405,{error:"method_not_allowed"});
  const expected=Deno.env.get("STRAT_MEET_STORAGE_CLEANUP_SECRET")??"";
  const supplied=req.headers.get("x-strat-meet-cleanup-secret")??"";
  if(expected.length<32)return json(500,{error:"scheduler_secret_not_configured"});
  if(!constantTimeEquals(expected,supplied))return json(401,{error:"invalid_scheduler_credential"});
  try{
    const admin=adminClient();
    const {data:expiry,error:expiryError}=await admin.rpc("strat_meet_expire_ended_boards",{p_limit:20});
    if(expiryError)return json(500,{error:"expired_board_cleanup_claim_failed"});
    const {data:pruned,error:pruneError}=await admin.rpc("strat_meet_prune_storage_cleanup_metadata",{p_limit:500});
    if(pruneError)return json(500,{error:"cleanup_metadata_prune_failed"});
    const {data:items,error:claimError}=await admin.rpc("strat_meet_claim_storage_cleanup",{p_limit:20});
    if(claimError)return json(500,{error:"cleanup_claim_failed"});
    let completed=0,retried=0,failed=0;
    for(const item of Array.isArray(items)?items:[]){
      let errorMessage:string|null=null;
      // Never permit a database row to redirect cleanup into another bucket
      // or another session's keyspace.
      if(item.bucket_id!=="strat-meet-assets"||typeof item.session_id!=="string"
        ||typeof item.object_path!=="string"||!item.object_path.startsWith("strat-meet/"+item.session_id+"/")
        ||!/^strat-meet\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z0-9._-]{1,120}$/i.test(item.object_path)){
        errorMessage="cleanup_path_scope_invalid";
      }else{
        try{
          const {error}=await admin.storage.from("strat-meet-assets").remove([item.object_path]);
          if(error&&!(String(error.statusCode??"")==="404"||/not found/i.test(error.message)))errorMessage=error.message;
        }catch(error){errorMessage=error instanceof Error?error.message:"storage_remove_failed";}
      }
      const {data:result,error:completeError}=await admin.rpc("strat_meet_complete_storage_cleanup",{
        p_id:item.id,p_error:errorMessage,
      });
      if(completeError){failed++;continue;}
      const status=(result as {status?:string}|null)?.status;
      if(status==="completed")completed++;else if(status==="pending")retried++;else failed++;
    }
    const {data:queue,error:statsError}=await admin.rpc("strat_meet_storage_cleanup_stats");
    if(statsError)return json(500,{error:"cleanup_queue_stats_failed"});
    return json(200,{ok:true,expiry,pruned,queue,claimed:Array.isArray(items)?items.length:0,completed,retried,failed});
  }catch(error){return json(500,{error:error instanceof Error?error.message:"cleanup_worker_failed"});}
});
