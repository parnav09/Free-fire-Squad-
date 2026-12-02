-- Retire the incompatible owner/coach/IGL Daily Evolution subsystem after the peer replacement is installed.
-- This is a forward migration; the historical 20261201150000 migration is intentionally preserved.
-- Never remove historical rows silently. If any legacy evaluation data appears before cutover, abort.

do $$
begin
  if exists(select 1 from public.daily_evolution_evaluations)
     or exists(select 1 from public.daily_evolution_ratings)
     or exists(select 1 from public.daily_evolution_reviews) then
    raise exception 'legacy_daily_evolution_contains_data_retirement_aborted';
  end if;
end;
$$;

-- Remove the old RPC entry points before their composite row type and tables.
drop function if exists public.save_daily_evolution_evaluation(uuid,uuid,date,jsonb,jsonb,jsonb,text);
drop function if exists public.review_daily_evolution_evaluation(uuid,text,text);

-- Dropping the old tables removes their RLS policies, indexes, constraints and triggers.
-- No CASCADE is used: an unexpected dependency must stop this migration for review.
drop table if exists public.daily_evolution_reviews;
drop table if exists public.daily_evolution_ratings;
drop table if exists public.daily_evolution_evaluations;

-- Remove only the helpers and trigger functions owned by the retired subsystem.
drop function if exists public.daily_evolution_can_review(uuid);
drop function if exists public.daily_evolution_can_view(uuid,uuid);
drop function if exists public.daily_evolution_guard_completed();
drop function if exists public.daily_evolution_guard_rating_mutation();
drop function if exists public.daily_evolution_reviews_immutable();

-- Rubric Studio, role assignments, Daily Scores and feedback are intentionally untouched.
