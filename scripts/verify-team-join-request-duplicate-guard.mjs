import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile("src/App.tsx", "utf8");
const migration = await readFile(
  "supabase/migrations/20261214160000_prevent_duplicate_pending_team_join_requests.sql",
  "utf8"
);

assert.match(app, /joinRequestInFlightRef\s*=\s*useRef\(false\)/,
  "Client must synchronously block repeated clicks while a request is in flight");
assert.match(app, /JOIN_REQUEST_ALREADY_PENDING/,
  "Client must recognize the server's already-pending response");
assert.match(app, /Request already sent\. Waiting for team owner approval\./,
  "Client must show a clear already-sent status");
assert.match(app, /role="status"/,
  "Join request feedback must be announced as status text");
assert.match(migration, /pg_advisory_xact_lock/,
  "Database must serialize concurrent submissions for the same team and user");
assert.match(migration, /JOIN_REQUEST_ALREADY_PENDING/,
  "Database must return a stable duplicate-pending signal");
assert.match(migration, /where public\.team_join_requests\.status <> 'pending'/,
  "A retry may reopen a rejected request but must not refresh an existing pending request");

console.log("Duplicate team join request safeguards passed.");
