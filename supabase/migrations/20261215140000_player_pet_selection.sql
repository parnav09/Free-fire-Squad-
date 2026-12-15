alter table public.player_character_loadouts
  add column if not exists pet_id text;

create index if not exists player_character_loadouts_pet_idx
  on public.player_character_loadouts(pet_id)
  where pet_id is not null;
