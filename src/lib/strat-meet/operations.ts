import { incrementStratMeetCounter } from "./performance.ts";
export type BoardObject = { id: string; [key: string]: unknown };
export type OperationType = "create"|"update"|"move"|"resize"|"rotate"|"delete"|"restore"|"reorder"|"group"|"ungroup"|"lock"|"unlock";
export type BoardOperation = {
  session_id: string; operation_sequence: number; op_id: string; actor_id: string;
  client_id: string; client_sequence: number; board_generation: number;
  schema_version: 1; operation_type: OperationType; object_id: string;
  object_revision: number; payload: Record<string, unknown>; accepted_at: string;
};
export type Projection = {
  objects: BoardObject[]; lastSequence: number; generation: number;
  revisions: Record<string, number>; tombstones: Record<string, number>;
};
export type ReplayResult = { projection: Projection; applied: number; ignored: number; buffered: BoardOperation[]; status: "complete"|"gap"|"generation_mismatch"|"revision_conflict" };

const clone = <T,>(value:T):T => JSON.parse(JSON.stringify(value)) as T;
const isRecord = (value:unknown):value is Record<string,unknown> => !!value && typeof value==="object" && !Array.isArray(value);

export function projectionFromSnapshot(snapshot: unknown, checkpointSequence=0, generation=1, revisions:Record<string,number>={}): Projection {
  const objects = Array.isArray(snapshot) ? snapshot.filter((item):item is BoardObject => isRecord(item) && typeof item.id==="string").map(item=>clone(item)) : [];
  const normalizedRevisions:Record<string,number>=Object.fromEntries(Object.entries(revisions).map(([id,value])=>[id,Number.isSafeInteger(value)?Math.max(0,Math.floor(value)):0]));
  for(const item of objects) if(!(item.id in normalizedRevisions)) normalizedRevisions[item.id]=0;
  const liveIds=new Set(objects.map(item=>item.id));
  const tombstones:Record<string,number>=Object.fromEntries(Object.entries(normalizedRevisions).filter(([id])=>!liveIds.has(id)));
  return { objects, lastSequence:Math.max(0,Math.floor(checkpointSequence)), generation:Math.max(1,Math.floor(generation)), revisions:normalizedRevisions, tombstones };
}

function applyOne(projection:Projection, op:BoardOperation):Projection {
  const currentRevision=projection.revisions[op.object_id]??projection.tombstones[op.object_id]??0;
  if (!Number.isSafeInteger(op.object_revision) || op.object_revision !== currentRevision+1) throw new Error("object_revision_conflict");
  const index=projection.objects.findIndex(item=>item.id===op.object_id);
  let objects=projection.objects;
  if (op.operation_type==="create" || op.operation_type==="restore") {
    if (index>=0 || !isRecord(op.payload) || op.payload.id!==op.object_id) throw new Error("object_revision_conflict");
    objects=[...objects,clone(op.payload) as BoardObject];
  } else if (op.operation_type==="delete") {
    if (index<0) throw new Error("object_revision_conflict");
    objects=objects.filter(item=>item.id!==op.object_id);
  } else if (op.operation_type==="reorder") {
    if(index<0 || !Number.isSafeInteger(op.payload.index)) throw new Error("object_revision_conflict");
    const next=[...objects];
    const [item]=next.splice(index,1);
    next.splice(Math.max(0,Math.min(next.length,Number(op.payload.index))),0,item);
    objects=next;
  } else {
    if (index<0 || !isRecord(op.payload)) throw new Error("object_revision_conflict");
    const next=[...objects];
    const patch={...clone(op.payload)};
    const unset=Array.isArray(patch.__unset)?patch.__unset.filter((key):key is string=>typeof key==="string"):[];
    delete patch.__unset;
    const updated:BoardObject={...next[index],...patch,id:op.object_id};
    for(const key of unset) delete updated[key];
    next[index]=updated;
    objects=next;
  }
  const revisions={...projection.revisions,[op.object_id]:op.object_revision};
  const tombstones={...projection.tombstones};
  if(op.operation_type==="delete") tombstones[op.object_id]=op.object_revision;
  else delete tombstones[op.object_id];
  return {...projection,objects,revisions,tombstones,lastSequence:op.operation_sequence};
}

/** Deterministic, contiguous replay. Out-of-order rows are buffered, never applied early. */
export function replayBoardOperations(base:Projection, incoming:BoardOperation[]):ReplayResult {
  const projection=clone(base), seen=new Set<string>(), bySequence=new Map<number,BoardOperation>();
  let ignored=0, applied=0;
  for(const op of incoming) {
    if(!op || !Number.isSafeInteger(op.operation_sequence) || op.operation_sequence<1 || !op.op_id) continue;
    if(op.operation_sequence<=projection.lastSequence || seen.has(op.op_id)){ignored++;continue;}
    seen.add(op.op_id);
    if(op.board_generation!==projection.generation) return {projection:base,applied:0,ignored,buffered:incoming,status:"generation_mismatch"};
    const previous=bySequence.get(op.operation_sequence);
    if(previous && previous.op_id!==op.op_id) return {projection:base,applied:0,ignored,buffered:incoming,status:"revision_conflict"};
    bySequence.set(op.operation_sequence,op);
  }
  while(bySequence.has(projection.lastSequence+1)) {
    const op=bySequence.get(projection.lastSequence+1)!;
    try { const next=applyOne(projection,op); Object.assign(projection,next); applied++; bySequence.delete(op.operation_sequence); }
    catch { return {projection:base,applied:0,ignored,buffered:incoming,status:"revision_conflict"}; }
  }
  const buffered=[...bySequence.values()].sort((a,b)=>a.operation_sequence-b.operation_sequence);
  return {projection,applied,ignored,buffered,status:buffered.length?"gap":"complete"};
}

export type PendingOperation = { operation: Omit<BoardOperation,"operation_sequence"|"object_revision"|"accepted_at"> & { base_revision:number; history_before_payload?:Record<string,unknown>|null; history_before_index?:number }; created_at:number; attempts?:number; coalesced_through_revision?:number };
export function enqueuePendingOperation(queue:PendingOperation[], operation:PendingOperation):PendingOperation[] {
  if(queue.some(item=>item.operation.op_id===operation.operation.op_id)) return queue;
  return [...queue,clone(operation)].sort((a,b)=>a.operation.client_sequence-b.operation.client_sequence);
}

/**
 * Collapse only adjacent, unaccepted geometry patches for the same object and
 * operation identity. Semantic edits (grouping, locks, labels, deletes, creates,
 * reorder/history operations) are deliberately never coalesced.
 *
 * The first operation keeps its stable ID and client sequence; the latest
 * geometry values win. Sequence gaps are valid and preserve ordering with later
 * queued operations. Accepted IDs are immutable and excluded from consolidation.
 */
export function consolidatePendingOperations(queue:PendingOperation[], acceptedIds:Set<string>=new Set()):PendingOperation[] {
  const result:PendingOperation[]=[];
  const geometryKeys=new Set(["x","y","width","height","size","rotation"]);
  const isGeometryPatch=(item:PendingOperation):boolean=>{
    const op=item.operation;
    if(!["update","move","resize"].includes(op.operation_type))return false;
    const keys=Object.keys(op.payload).filter(key=>key!=="__unset");
    if(!keys.length||keys.some(key=>!geometryKeys.has(key)))return false;
    if(Array.isArray(op.payload.__unset)&&op.payload.__unset.length)return false;
    return true;
  };
  for(const current of queue){
    const previous=result[result.length-1];
    if(!previous){result.push(clone(current));continue;}
    const a=previous.operation,b=current.operation;
    const canMerge=!acceptedIds.has(a.op_id)&&!acceptedIds.has(b.op_id)&&
      isGeometryPatch(previous)&&isGeometryPatch(current)&&
      a.session_id===b.session_id&&a.actor_id===b.actor_id&&a.client_id===b.client_id&&
      a.board_generation===b.board_generation&&a.object_id===b.object_id&&
      a.operation_type===b.operation_type&&
      b.client_sequence>a.client_sequence&&
      (previous.attempts??0)===0&&(current.attempts??0)===0&&
      b.base_revision===(previous.coalesced_through_revision??a.base_revision)+1;
    if(!canMerge){result.push(clone(current));continue;}
    previous.operation={...previous.operation,payload:{...previous.operation.payload,...clone(current.operation.payload)}};
    previous.coalesced_through_revision=b.base_revision;
  }
  return result;
}
export function reconcilePendingOperations(queue:PendingOperation[], acceptedIds:Set<string>, generation:number):{ready:PendingOperation[];stale:PendingOperation[]} {
  const ready:PendingOperation[]=[], stale:PendingOperation[]=[];
  for(const item of queue) {
    if(acceptedIds.has(item.operation.op_id))continue;
    (item.operation.board_generation===generation?ready:stale).push(item);
  }
  return {ready,stale};
}
export function replaceProjectionFromCheckpoint(snapshot:unknown, checkpointSequence:number, generation:number, revisions:Record<string,number>={}):Projection {
  return projectionFromSnapshot(snapshot,checkpointSequence,generation,revisions);
}

export type RebaseBoardResult = { objects:BoardObject[]; conflicts:string[] };

/** Three-way merge local board edits onto the latest confirmed projection. */
export function rebaseBoardObjects(baseObjects:BoardObject[],localObjects:BoardObject[],remoteObjects:BoardObject[]):RebaseBoardResult {
  const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
  const base=new Map(baseObjects.map(item=>[item.id,item]));
  const local=new Map(localObjects.map(item=>[item.id,item]));
  const remote=new Map(remoteObjects.map(item=>[item.id,item]));
  const merged=new Map(remoteObjects.map(item=>[item.id,clone(item)]));
  const conflicts:string[]=[];
  for(const [id,original] of base){
    const localItem=local.get(id),remoteItem=remote.get(id);
    if(!localItem){
      if(!remoteItem)continue;
      if(!equal(original,remoteItem))conflicts.push(id+":delete-vs-update");
      else merged.delete(id);
      continue;
    }
    if(!remoteItem){
      if(!equal(original,localItem))conflicts.push(id+":update-vs-delete");
      continue;
    }
    const keys=new Set([...Object.keys(original),...Object.keys(localItem),...Object.keys(remoteItem)]);
    keys.delete("id");
    const next={...remoteItem};
    for(const key of keys){
      const localHas=Object.prototype.hasOwnProperty.call(localItem,key);
      const baseHas=Object.prototype.hasOwnProperty.call(original,key);
      const remoteHas=Object.prototype.hasOwnProperty.call(remoteItem,key);
      const localValue=localHas?localItem[key]:undefined;
      const baseValue=baseHas?original[key]:undefined;
      const remoteValue=remoteHas?remoteItem[key]:undefined;
      const localChanged=localHas!==baseHas||!equal(localValue,baseValue);
      const remoteChanged=remoteHas!==baseHas||!equal(remoteValue,baseValue);
      if(localChanged&&remoteChanged&&(localHas!==remoteHas||!equal(localValue,remoteValue))){
        conflicts.push(id+":"+key);
      }else if(localChanged){
        if(localHas)next[key]=clone(localValue);
        else delete next[key];
      }
    }
    merged.set(id,next);
  }
  for(const [id,item] of local){
    if(base.has(id))continue;
    const remoteItem=remote.get(id);
    if(remoteItem&&!equal(remoteItem,item))conflicts.push(id+":create-collision");
    else if(!remoteItem)merged.set(id,clone(item));
  }
  const baseOrder=baseObjects.map(item=>item.id);
  const localOrder=localObjects.map(item=>item.id);
  const remoteOrder=remoteObjects.map(item=>item.id);
  const localCommon=localOrder.filter(id=>base.has(id));
  const remoteCommon=remoteOrder.filter(id=>base.has(id));
  const baseLocal=baseOrder.filter(id=>local.has(id));
  const baseRemote=baseOrder.filter(id=>remote.has(id));
  const localOrderChanged=!equal(localCommon,baseLocal);
  const remoteOrderChanged=!equal(remoteCommon,baseRemote);
  if(localOrderChanged&&remoteOrderChanged){
    const localShared=localOrder.filter(id=>remote.has(id));
    const remoteShared=remoteOrder.filter(id=>local.has(id));
    if(!equal(localShared,remoteShared))conflicts.push("board:order");
  }
  if(conflicts.length)return {objects:remoteObjects.map(item=>clone(item)),conflicts:[...new Set(conflicts)]};
  const preferred=localOrderChanged&&!remoteOrderChanged?localOrder:remoteOrder;
  const orderedIds=[...preferred.filter(id=>merged.has(id)),...remoteOrder.filter(id=>merged.has(id)&&!preferred.includes(id)),...localOrder.filter(id=>merged.has(id)&&!preferred.includes(id)&&!remoteOrder.includes(id))];
  return {objects:orderedIds.map(id=>merged.get(id)!),conflicts:[]};
}

export interface KeyValueStorage { getItem(key:string):string|null; setItem(key:string,value:string):void; removeItem(key:string):void }
export const PENDING_QUEUE_LIMITS = Object.freeze({maxOperations:500,maxSerializedBytes:2*1024*1024});
export class PendingQueueCapacityError extends Error {
  readonly code="pending_queue_capacity_exceeded";
  readonly operationCount:number;
  readonly serializedBytes:number;
  constructor(operationCount:number,serializedBytes:number){
    super(`Pending edit queue is full (${operationCount} operations, ${serializedBytes} bytes). Existing edits were preserved; sync or export recovery before continuing.`);
    this.name="PendingQueueCapacityError";
    this.operationCount=operationCount;
    this.serializedBytes=serializedBytes;
  }
}
export function pendingQueueSize(queue:PendingOperation[]):{operationCount:number;serializedBytes:number}{
  return {operationCount:queue.length,serializedBytes:new TextEncoder().encode(JSON.stringify(queue)).byteLength};
}
export function admitPendingOperations(existing:PendingOperation[],incoming:PendingOperation[],inFlightIds:Set<string>=new Set()):{accepted:boolean;queue:PendingOperation[];reason?:"capacity"}{
  const merged=consolidatePendingOperations([...existing,...incoming],inFlightIds);
  const size=pendingQueueSize(merged);
  return size.operationCount>PENDING_QUEUE_LIMITS.maxOperations||size.serializedBytes>PENDING_QUEUE_LIMITS.maxSerializedBytes
    ?{accepted:false,queue:existing,reason:"capacity"}:{accepted:true,queue:merged};
}
export function writePendingOperationQueue(storage:KeyValueStorage,key:string,queue:PendingOperation[]):void{
  const size=pendingQueueSize(queue);
  if(size.operationCount>PENDING_QUEUE_LIMITS.maxOperations||size.serializedBytes>PENDING_QUEUE_LIMITS.maxSerializedBytes)
    throw new PendingQueueCapacityError(size.operationCount,size.serializedBytes);
  const previous=storage.getItem(key);
  if(previous!==null)storage.setItem(key+":last-known-good",previous);
  storage.setItem(key,JSON.stringify(queue));
}
export function readPendingOperationQueue(storage:KeyValueStorage,key:string):PendingOperation[] {
  const read=(candidate:string):{queue:PendingOperation[];valid:boolean}=>{
    const raw=storage.getItem(candidate);
    if(raw===null)return {queue:[],valid:true};
    const parsed:unknown=JSON.parse(raw);
    if(!Array.isArray(parsed))return {queue:[],valid:false};
    const valid=parsed.filter((item):item is PendingOperation => !!item && typeof item==="object" &&
      typeof (item as PendingOperation).created_at==="number" &&
      typeof (item as PendingOperation).operation?.op_id==="string" &&
      Number.isSafeInteger((item as PendingOperation).operation?.client_sequence));
    if(valid.length!==parsed.length)return {queue:valid,valid:false};
    return {queue:valid,valid:true};
  };
  let primary:{queue:PendingOperation[];valid:boolean};
  let primaryOverflow=false;
  try{primary=read(key);}catch{primary={queue:[],valid:false};}
  if(primary.valid){
    const size=pendingQueueSize(primary.queue);
    if(size.operationCount<=PENDING_QUEUE_LIMITS.maxOperations&&size.serializedBytes<=PENDING_QUEUE_LIMITS.maxSerializedBytes)return primary.queue;
    primaryOverflow=true;
    try{storage.setItem(key+":overflow",storage.getItem(key)??"");storage.setItem(key+":needs-manual-recovery","queue-capacity-exceeded");}catch{}
    incrementStratMeetCounter("dropped_operations",primary.queue.length);
  }else{
    try{
      const raw=storage.getItem(key)??"";
      const parsed:unknown=JSON.parse(raw);
      if(Array.isArray(parsed)){
        const invalid=parsed.filter(item=>{
          const candidate=item as PendingOperation;
          return !item||typeof item!=="object"||typeof candidate.created_at!=="number"||
            typeof candidate.operation?.op_id!=="string"||!Number.isSafeInteger(candidate.operation?.client_sequence);
        });
        if(invalid.length)storage.setItem(key+":invalid",JSON.stringify(invalid));
      }else storage.setItem(key+":corrupt",raw);
    }catch{try{storage.setItem(key+":corrupt",storage.getItem(key)??"");}catch{}}
    incrementStratMeetCounter("dropped_operations");
  }
  // Recover from the last committed checkpoint only when one actually exists.
  // Never replace an original corrupt queue with an empty synthetic checkpoint.
  try{
    if(storage.getItem(key+":last-known-good")!==null){
      const backup=read(key+":last-known-good");
      if(backup.valid){
        const size=pendingQueueSize(backup.queue);
        if(size.operationCount<=PENDING_QUEUE_LIMITS.maxOperations&&size.serializedBytes<=PENDING_QUEUE_LIMITS.maxSerializedBytes){
          try{storage.setItem(key,JSON.stringify(backup.queue));}catch{}
          return backup.queue;
        }
      }
      if(!backup.valid)try{storage.setItem(key+":last-known-good:corrupt",storage.getItem(key+":last-known-good")??"");}catch{}
    }
  }catch{
    try{storage.setItem(key+":last-known-good:corrupt",storage.getItem(key+":last-known-good")??"");}catch{}
  }
  return primaryOverflow?[]:primary.queue;
}
export function removeAcceptedPendingOperations(queue:PendingOperation[],acceptedIds:Set<string>):PendingOperation[] {
  return queue.filter(item=>!acceptedIds.has(item.operation.op_id));
}

export function partitionPendingOperationsBySession(queue:PendingOperation[],sessionId:string):{current:PendingOperation[];otherSessions:PendingOperation[]} {
  const current:PendingOperation[]=[],otherSessions:PendingOperation[]=[];
  for(const item of queue) (item.operation.session_id===sessionId?current:otherSessions).push(item);
  return {current,otherSessions};
}
export function applyOptimisticOperation(base:Projection,operation:PendingOperation):Projection {
  const op={...operation.operation,operation_sequence:base.lastSequence+1,
    object_revision:operation.operation.base_revision+1,accepted_at:new Date(operation.created_at).toISOString()} as BoardOperation;
  return applyOne(base,op);
}

export type DiffContext = {sessionId:string; actorId:string; clientId:string; firstClientSequence:number; boardGeneration:number; createdAt?:number};
export function diffBoardObjects(before:BoardObject[],after:BoardObject[],revisions:Record<string,number>,context:DiffContext):PendingOperation[] {
  const oldById=new Map(before.map(item=>[item.id,item]));
  const newById=new Map(after.map(item=>[item.id,item]));
  const result:PendingOperation[]=[];
  let clientSequence=context.firstClientSequence;
  const make=(type:OperationType,id:string,baseRevision:number,payload:Record<string,unknown>,beforePayload:Record<string,unknown>|null=null,beforeIndex?:number):void=>{
    result.push({created_at:context.createdAt??Date.now(),operation:{
      session_id:context.sessionId,op_id:crypto.randomUUID(),actor_id:context.actorId,client_id:context.clientId,
      client_sequence:clientSequence++,board_generation:context.boardGeneration,schema_version:1,
      operation_type:type,object_id:id,base_revision:baseRevision,payload,history_before_payload:beforePayload,history_before_index:beforeIndex,
    }});
  };
  for(const old of before) if(!newById.has(old.id)) make("delete",old.id,revisions[old.id]??0,{},old);
  for(let index=0;index<after.length;index++){
    const next=after[index], old=oldById.get(next.id);
    if(!old){make("create",next.id,revisions[next.id]??0,next,null);continue;}
    const patch:Record<string,unknown>={}, beforePatch:Record<string,unknown>={};
    const keys=new Set([...Object.keys(old),...Object.keys(next)]);
    keys.delete("id");
    const unsetAfter:string[]=[],unsetBefore:string[]=[];
    for(const key of keys){
      const existedBefore=Object.prototype.hasOwnProperty.call(old,key);
      const existsAfter=Object.prototype.hasOwnProperty.call(next,key);
      if(!existsAfter){
        if(existedBefore){unsetAfter.push(key);beforePatch[key]=old[key];}
        continue;
      }
      if(!existedBefore){
        patch[key]=next[key];unsetBefore.push(key);continue;
      }
      if(JSON.stringify(old[key])!==JSON.stringify(next[key])){patch[key]=next[key];beforePatch[key]=old[key];}
    }
    if(unsetAfter.length)patch.__unset=unsetAfter;
    if(unsetBefore.length)beforePatch.__unset=unsetBefore;
    if(Object.keys(patch).length) make("update",next.id,revisions[next.id]??0,patch,beforePatch);
  }
  const oldOrder=before.map(item=>item.id).join("|"), newOrder=after.map(item=>item.id).join("|");
  if(oldOrder!==newOrder){
    for(let index=0;index<after.length;index++){
      const id=after[index].id;
      if(before[index]?.id!==id) make("reorder",id,(revisions[id]??0)+result.filter(item=>item.operation.object_id===id).length,{index},null,Math.max(0,before.findIndex(item=>item.id===id)));
    }
  }
  return result;
}
export function applyOptimisticOperations(base:Projection,operations:PendingOperation[]):Projection {
  return operations.reduce((projection,item)=>applyOptimisticOperation(projection,item),clone(base));
}
export function retryDelayMs(attempt:number,random=Math.random):number {
  const exponent=Math.min(8,Math.max(0,attempt));
  const base=Math.min(30000,500*2**exponent);
  return Math.min(30000,Math.round(base*(0.75+random()*0.5)));
}
