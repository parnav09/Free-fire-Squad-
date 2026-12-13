import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const databaseUrl=process.env.DATABASE_URL;
if(!databaseUrl)throw new Error("DATABASE_URL is required for PostgreSQL-backed multi-client verification.");
const psql=(sql)=>execFileSync("psql",[databaseUrl,"-XqAt","-v","ON_ERROR_STOP=1","-c",sql],{encoding:"utf8"}).trim();
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
const owner=randomUUID(),igl=randomUUID(),playerA=randomUUID(),playerB=randomUUID(),team=randomUUID(),clientA=randomUUID(),clientB=randomUUID(),clientC=randomUUID(),clientD=randomUUID();
const baseUrl="http://127.0.0.1:5173/tests/strat-meet-smoke.html";
const runAs=(actor,sql)=>psql(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub',${quote(actor)},false); ${sql}`);
const lastJson=output=>JSON.parse(output.split("\n").at(-1));
const rpcAppend=(actor,op)=>lastJson(runAs(actor,`SELECT public.strat_meet_append_operation_v2(${quote(op.session_id)},${quote(op.op_id)},${quote(op.client_id)},${op.client_sequence},${op.board_generation},${op.base_revision},${quote(op.operation_type)},${quote(op.object_id)},${quote(JSON.stringify(op.payload))}::jsonb);`));
const readJournal=(actor,session)=>lastJson(runAs(actor,`SELECT COALESCE(jsonb_agg(to_jsonb(o) ORDER BY operation_sequence),'[]'::jsonb) FROM public.strat_meet_operations o WHERE session_id=${quote(session)};`));
const mkOp=(session,actor,client,sequence,generation,revision,type,object,payload)=>({session_id:session,op_id:randomUUID(),actor_id:actor,client_id:client,client_sequence:sequence,board_generation:generation,base_revision:revision,operation_type:type,object_id:object,payload});
psql(`INSERT INTO auth.users(id) VALUES (${quote(owner)}),(${quote(igl)}) ON CONFLICT(id) DO NOTHING;
INSERT INTO public.teams(id,owner_id) VALUES (${quote(team)},${quote(owner)});
INSERT INTO public.team_members(team_id,user_id,status,display_name,player_number)
VALUES (${quote(team)},${quote(igl)},'active','Section Twelve IGL',4);\nINSERT INTO auth.users(id) VALUES (${quote(playerA)}),(${quote(playerB)}) ON CONFLICT(id) DO NOTHING;\nINSERT INTO public.team_members(team_id,user_id,status,display_name,player_number) VALUES (${quote(team)},${quote(playerA)},'active','Granted Player A',2),(${quote(team)},${quote(playerB)},'active','Granted Player B',3);
INSERT INTO public.team_settings(team_id,setting_key,setting_value)
VALUES (${quote(team)},'igl_user_id',to_jsonb(${quote(igl)}::text));`);
const session=runAs(owner,`SELECT (public.strat_meet_create_session(${quote(team)},'bermuda')).id;`).split("\n").at(-1);
assert.match(session,/^[0-9a-f-]{36}$/,"A real server-backed meeting must be created.");
const browser=await chromium.launch({headless:true});
let contextA,contextB,pageA,pageB;
try{
  const seedA=mkOp(session,owner,clientA,1,1,0,"create","db-pin-a",{id:"db-pin-a",kind:"pin",x:.2,y:.2,label:"A"});
  const seedB=mkOp(session,owner,clientA,2,1,0,"create","db-pin-b",{id:"db-pin-b",kind:"pin",x:.7,y:.7,label:"B"});
  assert.equal(rpcAppend(owner,seedA).accepted,true);
  assert.equal(rpcAppend(owner,seedB).accepted,true);
  contextA=await browser.newContext();contextB=await browser.newContext();
  pageA=await contextA.newPage();pageB=await contextB.newPage();
  await Promise.all([pageA.goto(baseUrl),pageB.goto(baseUrl)]);
  await Promise.all([
    pageA.evaluate(()=>localStorage.setItem("section-seven-device","A")),
    pageB.evaluate(()=>localStorage.setItem("section-seven-device","B"))
  ]);
  await pageA.exposeFunction("appendToPostgres",op=>rpcAppend(owner,op));
  await pageB.exposeFunction("appendToPostgres",op=>rpcAppend(igl,op));
  await pageA.exposeFunction("readPostgresJournal",()=>readJournal(owner,session));
  await pageB.exposeFunction("readPostgresJournal",()=>readJournal(igl,session));
  const [localA,localB]=await Promise.all([pageA.evaluate(()=>localStorage.getItem("section-seven-device")),pageB.evaluate(()=>localStorage.getItem("section-seven-device"))]);
  assert.equal(localA,"A");assert.equal(localB,"B","Browser contexts must have independent persistent storage.");

  // Independent objects are committed by two browser clients into the same PostgreSQL journal.
  const opA=mkOp(session,owner,clientA,3,1,1,"update","db-pin-a",{label:"Edited by browser A"});
  const opB=mkOp(session,igl,clientB,1,1,1,"update","db-pin-b",{label:"Edited by browser B"});
  const [ackA,ackB]=await Promise.all([
    pageA.evaluate(op=>window.appendToPostgres(op),opA),
    pageB.evaluate(op=>window.appendToPostgres(op),opB)
  ]);
  assert.equal(ackA.accepted,true);assert.equal(ackB.accepted,true);
  assert.notEqual(ackA.operation_sequence,ackB.operation_sequence);
  const [journalA,journalB]=await Promise.all([pageA.evaluate(()=>window.readPostgresJournal()),pageB.evaluate(()=>window.readPostgresJournal())]);
  assert.deepEqual(journalA.map(x=>x.op_id).sort(),journalB.map(x=>x.op_id).sort());
  assert.ok(journalA.some(x=>x.op_id===opA.op_id)&&journalA.some(x=>x.op_id===opB.op_id));

  // Same-object stale writers: one server transaction wins; the other retains a conflict.
  const sameA=mkOp(session,owner,clientA,4,1,2,"update","db-pin-a",{label:"Same object A"});
  const sameB=mkOp(session,igl,clientB,2,1,2,"update","db-pin-a",{label:"Same object B"});
  const sameResults=await Promise.allSettled([
    pageA.evaluate(op=>window.appendToPostgres(op),sameA),
    pageB.evaluate(op=>window.appendToPostgres(op),sameB)
  ]);
  assert.equal(sameResults.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(sameResults.filter(x=>x.status==="rejected").length,1,"Database revision lock must reject one stale same-object write.");

  // Simulate a committed write whose acknowledgement is lost, then retry its stable op_id.
  const latest=readJournal(owner,session).filter(x=>x.object_id==="db-pin-b").at(-1);
  const lostAck=mkOp(session,owner,clientA,5,1,Number(latest.object_revision),"update","db-pin-b",{label:"Committed before lost ack"});
  const committed=pageA.evaluate(op=>window.appendToPostgres(op),lostAck);
  const firstAck=await committed;
  assert.equal(firstAck.accepted,true);
  const retry=await pageA.evaluate(op=>window.appendToPostgres(op),lostAck);
  assert.equal(retry.duplicate,true);
  assert.equal(retry.operation_sequence,firstAck.operation_sequence);
  assert.equal(readJournal(owner,session).filter(x=>x.op_id===lostAck.op_id).length,1);

  // Delete/update conflict is checked in both arrival orders against real object revisions.
  const deleteFirstSeed=mkOp(session,owner,clientA,6,1,0,"create","delete-first",{id:"delete-first",kind:"pin",label:"base"});
  const updateFirstSeed=mkOp(session,owner,clientA,7,1,0,"create","update-first",{id:"update-first",kind:"pin",label:"base"});
  await pageA.evaluate(op=>window.appendToPostgres(op),deleteFirstSeed);
  await pageA.evaluate(op=>window.appendToPostgres(op),updateFirstSeed);
  const deleteFirst=mkOp(session,owner,clientA,8,1,1,"delete","delete-first",{});
  const staleUpdate=mkOp(session,igl,clientB,3,1,1,"update","delete-first",{label:"must not resurrect"});
  await pageA.evaluate(op=>window.appendToPostgres(op),deleteFirst);
  await assert.rejects(pageB.evaluate(op=>window.appendToPostgres(op),staleUpdate),/object_missing_conflict/);
  const updateFirst=mkOp(session,owner,clientA,9,1,1,"update","update-first",{label:"updated first"});
  const staleDelete=mkOp(session,igl,clientB,4,1,1,"delete","update-first",{});
  await pageA.evaluate(op=>window.appendToPostgres(op),updateFirst);
  await assert.rejects(pageB.evaluate(op=>window.appendToPostgres(op),staleDelete),/object_revision_conflict/);

  // Two separately granted players commit distinct objects concurrently through real PostgreSQL RPCs.
  const grantA=lastJson(runAs(owner, "SELECT public.strat_meet_set_tool_access("+quote(session)+","+quote(playerA)+",true);"));
  const grantB=lastJson(runAs(owner, "SELECT public.strat_meet_set_tool_access("+quote(session)+","+quote(playerB)+",true);"));
  assert.equal(grantA.granted,true);assert.equal(grantB.granted,true);
  await pageA.exposeFunction("appendAsPlayerA",op=>rpcAppend(playerA,op));
  await pageB.exposeFunction("appendAsPlayerB",op=>rpcAppend(playerB,op));
  const grantCreateA=mkOp(session,playerA,clientC,1,1,0,"create","grant-pin-a",{id:"grant-pin-a",kind:"pin",label:"Granted A"});
  const grantCreateB=mkOp(session,playerB,clientD,1,1,0,"create","grant-pin-b",{id:"grant-pin-b",kind:"pin",label:"Granted B"});
  const [grantAckA,grantAckB]=await Promise.all([
    pageA.evaluate(op=>window.appendAsPlayerA(op),grantCreateA),
    pageB.evaluate(op=>window.appendAsPlayerB(op),grantCreateB)
  ]);
  assert.equal(grantAckA.accepted,true);assert.equal(grantAckB.accepted,true);
  const grantEditA=mkOp(session,playerA,clientC,2,1,1,"update","grant-pin-a",{label:"Concurrent grant A"});
  const grantEditB=mkOp(session,playerB,clientD,2,1,1,"update","grant-pin-b",{label:"Concurrent grant B"});
  const [grantEditAckA,grantEditAckB]=await Promise.all([
    pageA.evaluate(op=>window.appendAsPlayerA(op),grantEditA),
    pageB.evaluate(op=>window.appendAsPlayerB(op),grantEditB)
  ]);
  assert.equal(grantEditAckA.accepted,true);assert.equal(grantEditAckB.accepted,true,
    "Two granted players must edit different objects concurrently in the server journal.");
  assert.ok(readJournal(owner,session).some(row=>row.op_id===grantEditA.op_id));
  assert.ok(readJournal(owner,session).some(row=>row.op_id===grantEditB.op_id));
  // Keep browser A online while browser B is genuinely offline; Owner Clear must invalidate its queued generation.
  await contextB.setOffline(true);
  assert.equal(await pageA.evaluate(()=>navigator.onLine),true);
  assert.equal(await pageB.evaluate(()=>navigator.onLine),false);
  const oldGenerationOp=mkOp(session,igl,clientB,3,1,0,"create","offline-old-epoch",{id:"offline-old-epoch",kind:"pin"});
  await pageB.evaluate(op=>localStorage.setItem("section-seven-recovery",JSON.stringify([op])),oldGenerationOp);
  const clear=lastJson(runAs(owner,`SELECT public.strat_meet_clear_board(${quote(session)},'bermuda',1);`));
  assert.equal(Number(clear.board_generation),2);
  await contextB.setOffline(false);
  assert.equal(await pageB.evaluate(()=>navigator.onLine),true);
  const clearRetry=lastJson(runAs(owner,`SELECT public.strat_meet_clear_board(${quote(session)},'bermuda',1);`));
  assert.equal(clearRetry.duplicate,true,"Retrying the same clear generation must be idempotent.");
  assert.equal(Number(clearRetry.board_generation),2);
  await assert.rejects(pageB.evaluate(op=>window.appendToPostgres(op),oldGenerationOp),/board_generation_conflict/);
  assert.equal(await pageB.evaluate(()=>JSON.parse(localStorage.getItem("section-seven-recovery")).length),1,
    "A stale operation is rejected without deleting its local recovery copy.");
  const afterClear=readJournal(owner,session);
  assert.equal(afterClear.length,0,"Atomic clear must leave the shared operation journal empty.");
  const state=lastJson(runAs(owner,`SELECT to_jsonb(s) FROM public.strat_meet_live_state s WHERE session_id=${quote(session)};`));
  assert.equal(Number(state.board_generation),2);
  assert.deepEqual(state.snapshot,[]);

  console.log("PASS: two independent Playwright contexts used real PostgreSQL RPCs/journal; concurrent distinct/same-object writes, idempotent lost-ack retry, atomic Owner Clear, stale-generation rejection and local recovery preservation verified.");
}finally{
  await contextA?.close();await contextB?.close();await browser.close();
  psql(`DELETE FROM public.strat_meet_sessions WHERE id=${quote(session)};
DELETE FROM public.team_members WHERE team_id=${quote(team)};
DELETE FROM public.team_settings WHERE team_id=${quote(team)};
DELETE FROM public.teams WHERE id=${quote(team)};
DELETE FROM auth.users WHERE id IN (${quote(owner)},${quote(igl)},${quote(playerA)},${quote(playerB)});`);
}
