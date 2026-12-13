import type { SupabaseClient } from "@supabase/supabase-js";

export type StratMeetExportJobStatus = "queued"|"processing"|"complete"|"failed"|"cancelled";
export type StratMeetExportJob = {
  id:string;
  session_id:string|null;
  map_id:string;
  format:"pdf"|"png-pages"|"complete-image";
  layout:"smart"|"overview"|"current";
  status:StratMeetExportJobStatus;
  progress:number;
  stage:string;
  file_name:string;
  content_type:string|null;
  artifact_path:string|null;
  artifact_size:number|null;
  error_message:string|null;
  snapshot?:Record<string,unknown>;
  created_at:string;
  completed_at:string|null;
};

export async function createStratMeetExportJob(
  client:SupabaseClient,
  input:{
    id:string;sessionId:string|null;teamId:string;actorId:string;mapId:string;
    format:StratMeetExportJob["format"];layout:StratMeetExportJob["layout"];
    fileName:string;snapshot:Record<string,unknown>;
  }
):Promise<void>{
  const {error}=await client.from("strat_meet_export_jobs").insert({
    id:input.id,session_id:input.sessionId,team_id:input.teamId,actor_id:input.actorId,
    map_id:input.mapId,format:input.format,layout:input.layout,file_name:input.fileName,
    snapshot:input.snapshot,status:"queued",progress:0,stage:"Queued",
  });
  if(error)throw new Error("The export job could not be saved for recovery: "+error.message);
}

export async function updateStratMeetExportJob(
  client:SupabaseClient,id:string,actorId:string,
  patch:Partial<Pick<StratMeetExportJob,"status"|"progress"|"stage"|"error_message"|"completed_at">>
):Promise<void>{
  const {error}=await client.from("strat_meet_export_jobs").update({...patch,updated_at:new Date().toISOString()})
    .eq("id",id).eq("actor_id",actorId);
  if(error)throw new Error("Export recovery state could not be updated: "+error.message);
}

export async function persistStratMeetExportArtifact(
  client:SupabaseClient,id:string,actorId:string,file:Blob,fileName:string,contentType:string
):Promise<{path:string;size:number}>{
  const path=actorId+"/"+id+"/"+fileName.replace(/[^a-zA-Z0-9._-]/g,"-");
  const {error:uploadError}=await client.storage.from("strat-meet-exports").upload(path,file,{
    contentType,cacheControl:"3600",upsert:false,
  });
  if(uploadError)throw new Error("The validated export could not be saved to secure export history: "+uploadError.message);
  const {error:updateError}=await client.from("strat_meet_export_jobs").update({
    status:"complete",progress:100,stage:"Export saved",file_name:fileName,artifact_path:path,
    content_type:contentType,artifact_size:file.size,error_message:null,
    completed_at:new Date().toISOString(),updated_at:new Date().toISOString(),
  }).eq("id",id).eq("actor_id",actorId);
  if(updateError){
    await client.storage.from("strat-meet-exports").remove([path]);
    throw new Error("The export artifact was uploaded but its recovery record could not be finalized.");
  }
  return {path,size:file.size};
}

export async function cleanupExpiredStratMeetExportJobs(client:SupabaseClient,sessionId:string|null,teamId:string):Promise<void>{
  let query=client.from("strat_meet_export_jobs").select("id,artifact_path");
  query=sessionId?query.eq("session_id",sessionId):query.is("session_id",null).eq("team_id",teamId);
  const {data,error}=await query.lt("expires_at",new Date().toISOString());
  if(error)throw new Error("Expired export history could not be cleaned up: "+error.message);
  const paths=(data??[]).map((row:{artifact_path?:string|null})=>row.artifact_path).filter((path):path is string=>Boolean(path));
  if(paths.length){const {error:storageError}=await client.storage.from("strat-meet-exports").remove(paths);if(storageError)throw new Error("Expired export files could not be removed: "+storageError.message);}
  if(data?.length){
    const {error:deleteError}=await client.from("strat_meet_export_jobs").delete().in("id",data.map((row:{id:string})=>row.id));
    if(deleteError)throw new Error("Expired export records could not be cleaned up: "+deleteError.message);
  }
}

export async function listStratMeetExportJobs(
  client:SupabaseClient,sessionId:string|null,teamId:string
):Promise<StratMeetExportJob[]>{
  await cleanupExpiredStratMeetExportJobs(client,sessionId,teamId);
  let query=client.from("strat_meet_export_jobs")
    .select("id,session_id,map_id,format,layout,status,progress,stage,file_name,content_type,artifact_path,artifact_size,error_message,created_at,completed_at");
  query=sessionId?query.eq("session_id",sessionId):query.is("session_id",null).eq("team_id",teamId);
  const {data,error}=await query.order("created_at",{ascending:false}).limit(8);
  if(error)throw new Error("Export history is unavailable: "+error.message);
  return (data??[]) as StratMeetExportJob[];
}

export async function getStratMeetExportJobSnapshot(
  client:SupabaseClient,id:string,actorId:string
):Promise<StratMeetExportJob>{
  const {data,error}=await client.from("strat_meet_export_jobs")
    .select("id,session_id,map_id,format,layout,status,progress,stage,file_name,content_type,artifact_path,artifact_size,error_message,snapshot,created_at,completed_at")
    .eq("id",id).eq("actor_id",actorId).single();
  if(error||!data)throw new Error("The saved export snapshot could not be loaded. "+(error?.message??""));
  return data as StratMeetExportJob;
}

export async function getStratMeetExportDownloadUrl(
  client:SupabaseClient,path:string
):Promise<string>{
  const {data,error}=await client.storage.from("strat-meet-exports").createSignedUrl(path,300);
  if(error||!data?.signedUrl)throw new Error("The saved export could not be opened. "+(error?.message??""));
  return data.signedUrl;
}
