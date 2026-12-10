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
  return { objects, lastSequence:Math.max(0,Math.floor(checkpointSequence)), generation:Math.max(1,Math.floor(generation)), revisions:Object.fromEntries(objects.map(item=>[item.id,Math.max(0,Math.floor(revisions[item.id]??0))])), tombstones:{} };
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
  } else {
    if (index<0 || !isRecord(op.payload)) throw new Error("object_revision_conflict");
    const next=[...objects];
    next[index]={...next[index],...clone(op.payload),id:op.object_id};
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

export type PendingOperation = { operation: Omit<BoardOperation,"operation_sequence"|"object_revision"|"accepted_at"> & { base_revision:number }; created_at:number };
export function enqueuePendingOperation(queue:PendingOperation[], operation:PendingOperation):PendingOperation[] {
  if(queue.some(item=>item.operation.op_id===operation.operation.op_id)) return queue;
  return [...queue,clone(operation)].sort((a,b)=>a.operation.client_sequence-b.operation.client_sequence);
}
export function reconcilePendingOperations(queue:PendingOperation[], acceptedIds:Set<string>, generation:number):{ready:PendingOperation[];stale:PendingOperation[]} {
  const ready:PendingOperation[]=[], stale:PendingOperation[]=[];
  for(const item of queue) (item.operation.board_generation===generation && !acceptedIds.has(item.operation.op_id)?ready:stale).push(item);
  return {ready,stale};
}
export function replaceProjectionFromCheckpoint(snapshot:unknown, checkpointSequence:number, generation:number, revisions:Record<string,number>={}):Projection {
  return projectionFromSnapshot(snapshot,checkpointSequence,generation,revisions);
}

export interface KeyValueStorage { getItem(key:string):string|null; setItem(key:string,value:string):void; removeItem(key:string):void }
export function readPendingOperationQueue(storage:KeyValueStorage,key:string):PendingOperation[] {
  try {
    const parsed:unknown=JSON.parse(storage.getItem(key)??"[]");
    if(!Array.isArray(parsed)) return [];
    return parsed.filter((item):item is PendingOperation => !!item && typeof item==="object" &&
      typeof (item as PendingOperation).created_at==="number" &&
      typeof (item as PendingOperation).operation?.op_id==="string" &&
      Number.isSafeInteger((item as PendingOperation).operation?.client_sequence));
  } catch { return []; }
}
export function writePendingOperationQueue(storage:KeyValueStorage,key:string,queue:PendingOperation[]):void {
  storage.setItem(key,JSON.stringify(queue));
}
export function removeAcceptedPendingOperations(queue:PendingOperation[],acceptedIds:Set<string>):PendingOperation[] {
  return queue.filter(item=>!acceptedIds.has(item.operation.op_id));
}
export function applyOptimisticOperation(base:Projection,operation:PendingOperation):Projection {
  const op={...operation.operation,operation_sequence:base.lastSequence+1,
    object_revision:operation.operation.base_revision+1,accepted_at:new Date(operation.created_at).toISOString()} as BoardOperation;
  return applyOne(base,op);
}
