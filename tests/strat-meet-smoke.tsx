import React from "react";
import ReactDOM from "react-dom/client";
import StratMeet from "../src/components/StratMeet";

const members = [
  { user_id: "member-1", display_name: "Player One", player_number: 1, assigned_role: "Primary Rusher" },
  { user_id: "member-2", display_name: "Player Two", player_number: 2, assigned_role: "Secondary Rusher" },
  { user_id: "member-3", display_name: "Player Three", player_number: 3, assigned_role: "Third Rusher" },
  { user_id: "member-4", display_name: "Player Four", player_number: 4, assigned_role: "Sniper" },
];

const root = document.getElementById("smoke-root");
const params = new URLSearchParams(window.location.search);
const userId = params.get("user") || "smoke-user";
const canEdit = params.get("readonly") !== "1";
if (!root) throw new Error("Smoke test mount is missing.");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <StratMeet teamId="strat-meet-smoke-team" userId={userId} members={members} canEdit={canEdit} />
  </React.StrictMode>,
);
