import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile("src/App.tsx", "utf8");

assert.doesNotMatch(app, /import\\s+RoleIntelligence\\s+from\\s+["'][^"']*RoleIntelligence["']/,
  "RoleIntelligence must not be imported into the app shell");
assert.doesNotMatch(app, /<RoleIntelligence\\b/,
  "RoleIntelligence must not be mounted in any Players workspace");
assert.doesNotMatch(app, /Manage base roles and IGL overlays in Players\\s*→\\s*Role Intelligence/i,
  "Profile must not direct users to the removed Players panel");
assert.match(app, /section===["']Players["']/,
  "Players section must remain available");
assert.match(app, /Players & squad identity/,
  "The existing Players roster workspace must remain intact");

console.log("Role Intelligence removal scope passed; Players roster remains present.");
