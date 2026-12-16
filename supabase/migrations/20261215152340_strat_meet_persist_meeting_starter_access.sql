-- Retired Strat Meet migration.
-- This no-op preserves the exact applied Supabase migration version/name so
-- existing databases remain in sync, while fresh databases never recreate
-- the legacy Strat Meet schema.
select 1;
