-- Restrict helper RPC execution to signed-in users only.
-- These SECURITY DEFINER helpers are used by authenticated RLS policies.
revoke all on function public.rubric_editor_is_member(uuid) from public, anon;
revoke all on function public.rubric_editor_can_manage(uuid) from public, anon;
grant execute on function public.rubric_editor_is_member(uuid) to authenticated;
grant execute on function public.rubric_editor_can_manage(uuid) to authenticated;
