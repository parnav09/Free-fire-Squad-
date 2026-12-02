import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const migration=readFileSync("supabase/migrations/20261202140000_peer_daily_evolution_web_push.sql","utf8");
const edge=readFileSync("supabase/functions/peer-evolution-push/index.ts","utf8");
const operations=readFileSync("src/components/PeerDailyEvaluationOperations.tsx","utf8");
const serviceWorker=readFileSync("public/sw.js","utf8");
const config=readFileSync("supabase/config.toml","utf8");
const database=readFileSync("scripts/verify-peer-evolution-part-one-db.sh","utf8");
const reminderMigration=readFileSync("supabase/migrations/20261202120000_peer_daily_evolution_reminders_activity.sql","utf8");
const forwardFixMigration=readFileSync("supabase/migrations/20261202170000_peer_daily_evolution_forward_fixes.sql","utf8");

test("Web Push subscriptions are private, RLS-protected and ownership-validated",()=>{
  assert.match(migration,/create table peer_private\.peer_evolution_push_subscriptions/);
  assert.match(migration,/enable row level security/);
  assert.match(migration,/revoke all on schema peer_private from public, anon, authenticated, service_role/);
  assert.doesNotMatch(migration,/grant (?:usage|select|insert|update|delete)[^;]*peer_private/i);
  assert.match(migration,/revoke all on peer_private\.peer_evolution_push_subscriptions from public,anon,authenticated,service_role/);
  assert.match(migration,/active_player_membership_required/);
  assert.match(migration,/push_endpoint_owned_by_another_user/);
  assert.match(migration,/on conflict\(team_id,user_id\) do update/);
  assert.match(migration,/peer_evolution_unregister_push_subscription/);
  assert.match(migration,/user_id=auth\(\)\.uid\(\)|user_id=auth\.uid\(\)/);
});

test("push queue is idempotent, team-scoped, completion-gated and concurrency-safe",()=>{
  assert.match(reminderMigration,/unique\(day_id,evaluator_user_id,slot_key\)/);
  assert.match(migration,/for update of rd skip locked/);
  assert.match(migration,/jsonb_array_length\(d\.roster_snapshot\)-1/);
  assert.match(migration,/push_status='cancelled'/);
  assert.match(migration,/push_status='sending'/);
  assert.match(migration,/peer_evolution_claim_push_deliveries/);
  assert.match(migration,/peer_evolution_record_push_result/);
  assert.match(migration,/push_attempts>=4/);
  assert.match(migration,/interval '1 minute'/);
  assert.match(migration,/interval '5 minutes'/);
  assert.match(migration,/interval '15 minutes'/);
  assert.match(migration,/push_status='fallback'/);
  assert.match(migration,/on conflict\(delivery_id\) do nothing/);
});

test("IST reminders queue push only while at least one N-1 rating remains",()=>{
  assert.match(migration,/v_expected:=jsonb_array_length\(v_day\.roster_snapshot\)-1/);
  assert.match(migration,/v_assigned<>v_expected or v_expected=0 or v_completed>=v_expected/);
  assert.match(migration,/Asia\/Kolkata/);
  assert.match(reminderMigration,/slot_1_time time not null default time '12:00'/);
  assert.match(reminderMigration,/slot_2_time time not null default time '15:00'/);
  assert.match(reminderMigration,/slot_3_time time not null default time '21:00'/);
  assert.match(migration,/peer-evolution-push-delivery/);
  assert.match(migration,/\* \* \* \* \*/);
  assert.match(database,/20261202140000_peer_daily_evolution_web_push\.sql/);
  assert.match(database,/transient push failure must be scheduled for retry/);
  assert.match(database,/exhausted push delivery must create exactly one in-app fallback/);
});

test("Edge Function authenticates users, verifies scheduler secret and sends VAPID Web Push",()=>{
  assert.match(edge,/npm:web-push@3\.6\.7/);
  assert.match(edge,/setVapidDetails/);
  assert.match(edge,/sendNotification/);
  assert.match(edge,/peer_evolution_get_push_runtime_config/);
  assert.doesNotMatch(edge,/Deno\.env\.get\("PEER_EVOLUTION_VAPID_(?:PUBLIC|PRIVATE)_KEY"\)/);
  assert.doesNotMatch(edge,/Deno\.env\.get\("PEER_EVOLUTION_PUSH_CRON_SECRET"\)/);
  assert.match(edge,/constantTimeEquals/);
  assert.match(edge,/auth\.getUser\(token\)/);
  assert.match(edge,/peer_evolution_register_push_subscription/);
  assert.match(edge,/peer_evolution_unregister_push_subscription/);
  assert.match(edge,/peer_evolution_claim_push_deliveries/);
  assert.match(edge,/peer_evolution_record_push_result/);
  assert.ok(edge.indexOf("peer_evolution_claim_push_deliveries") < edge.indexOf("vapid_configuration_missing"),"worker must claim due deliveries before recording missing-VAPID failures for retry/fallback");
  assert.match(edge,/statusCode === 404 \|\| statusCode === 410/);
  assert.doesNotMatch(edge,/VITE_WEB_PUSH_VAPID_PRIVATE_KEY/);
});

test("browser push permission, subscribe/unsubscribe and service-worker display are wired",()=>{
  assert.match(operations,/Notification\.requestPermission/);
  assert.match(operations,/pushManager\.subscribe/);
  assert.match(operations,/pushManager\.getSubscription/);
  assert.match(operations,/peer-evolution-push/);
  assert.match(operations,/action:"unsubscribe"/);
  assert.match(serviceWorker,/addEventListener\("push"/);
  assert.match(serviceWorker,/showNotification/);
  assert.match(serviceWorker,/renotify: false/);
  assert.match(serviceWorker,/addEventListener\("notificationclick"/);
  assert.match(serviceWorker,/peer-evolution/);
  assert.match(config,/\[functions\.peer-evolution-push\]/);
  assert.match(config,/verify_jwt = false/);
});


test("edited or disabled reminder slots cancel queued push work before delivery",()=>{
  assert.match(forwardFixMigration,/not exists\(\s*select 1\s*from public\.peer_evolution_reminder_settings rs[\s\S]*?when 'slot_1' then rs\.slot_1_enabled and rs\.slot_1_time=rd\.scheduled_local_time[\s\S]*?when 'slot_2' then rs\.slot_2_enabled and rs\.slot_2_time=rd\.scheduled_local_time[\s\S]*?when 'slot_3' then rs\.slot_3_enabled and rs\.slot_3_time=rd\.scheduled_local_time/i);
  assert.match(forwardFixMigration,/set push_status='cancelled',push_next_attempt_at=null,push_claimed_at=null/i);
  assert.match(reminderMigration,/timezone text not null default 'Asia\/Kolkata' check\(timezone='Asia\/Kolkata'\)/);
  assert.match(reminderMigration,/unique\(day_id,evaluator_user_id,slot_key\)/);
  assert.match(reminderMigration,/v_now_local time := coalesce\(p_now_local,date_trunc\('minute',now\(\) at time zone 'Asia\/Kolkata'\)::time\)/);
});

test("expired Web Push endpoints are removed and fall back to one in-app reminder",()=>{
  assert.match(edge,/statusCode === 404 \|\| statusCode === 410/);
  assert.match(edge,/p_permanent_failure: permanent/);
  assert.match(migration,/if p_permanent_failure then[\s\S]*?delete from peer_private\.peer_evolution_push_subscriptions[\s\S]*?if p_permanent_failure or v_delivery\.push_attempts>=4 then[\s\S]*?push_status='fallback'/);
  assert.match(migration,/on conflict\(delivery_id\) do nothing/);
});

test("private VAPID credentials are not present in frontend or checked-in environment files",()=>{
  assert.match(operations,/VITE_WEB_PUSH_VAPID_PUBLIC_KEY/);
  assert.doesNotMatch(operations,/VAPID_PRIVATE_KEY|CRON_SECRET|SERVICE_ROLE_KEY/);
  assert.doesNotMatch(serviceWorker,/VAPID_PRIVATE_KEY|CRON_SECRET|SERVICE_ROLE_KEY/);
});


test("scheduled push worker retrieves secrets from Vault through a service-role-only RPC",()=>{
  assert.match(edge,/peer_evolution_get_push_runtime_config/);
  assert.doesNotMatch(edge,/Deno\.env\.get\("PEER_EVOLUTION_PUSH_CRON_SECRET"\)/);
  assert.doesNotMatch(edge,/Deno\.env\.get\("PEER_EVOLUTION_VAPID_(?:PUBLIC|PRIVATE)_KEY"\)/);
  assert.match(forwardFixMigration,/vault\.decrypted_secrets/);
  assert.match(forwardFixMigration,/peer_evolution_push_cron_secret/);
  assert.match(forwardFixMigration,/peer_evolution_vapid_private_key/);
  assert.match(forwardFixMigration,/grant execute on function public\.peer_evolution_get_push_runtime_config\(\) to service_role/i);
});
