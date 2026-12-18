-- Prevent the legacy one-click end RPC from bypassing the member vote flow.
revoke all on function public.strat_meet_end_v2(uuid) from public, anon, authenticated;
revoke all on function private.strat_meet_end_v2(uuid) from public, anon, authenticated;
