-- Guided Rubric Studio: add two distinct team-development dimensions.
-- Existing rubric versions and evaluations are not rewritten.
insert into public.rubric_editor_dimensions
(dimension_key,label,description,applicable_roles,definition_version,active,sort_order)
values
('adaptability_response','Adaptability & Response','Ability to adjust responsibly when plans, assignments or match conditions change.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,7),
('team_discipline_review','Team Discipline & Review','Reliability, constructive conduct, accountability and use of review feedback.',array['primary_rusher','secondary_rusher','third_rusher_flanker','sniper_igl','substitute_flex','other'],1,true,8)
on conflict (dimension_key) do nothing;
