-- Generated curated library seed: 8 canonical dimensions × 11 anchors = 88 unique entries.
-- All entries contain improvement/maintenance, rationale, next-match action and practice drill.
-- Anonymous peer reports, immutable history, deterministic coaching and trends.
-- Extends only the new peer_evolution namespace; Rubric Studio remains authoritative.

create table public.peer_evolution_coaching_library (
  dimension_key text not null references public.rubric_editor_dimensions(dimension_key),
  rating_anchor smallint not null check (rating_anchor between 0 and 10),
  what_to_improve text not null,
  why_it_matters text not null,
  next_match_action text not null,
  practice_drill text not null,
  primary key (dimension_key, rating_anchor),
  check (char_length(what_to_improve) between 12 and 500),
  check (char_length(why_it_matters) between 12 and 500),
  check (char_length(next_match_action) between 12 and 500),
  check (char_length(practice_drill) between 12 and 500)
);

insert into public.peer_evolution_coaching_library
  (dimension_key,rating_anchor,what_to_improve,why_it_matters,next_match_action,practice_drill)
select dimension_key,rating_anchor,what_to_improve,why_it_matters,next_match_action,practice_drill
from jsonb_to_recordset($seed$[{"dimension_key":"communication","rating_anchor":0,"what_to_improve":"Rebuild the foundation of clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. name the location, situation and intended action in one short call.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. record five short scenario callouts and check that each includes location and action."},{"dimension_key":"communication","rating_anchor":1,"what_to_improve":"Start with one repeatable step for clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. give the key information first, then add only the detail teammates need.","practice_drill":"Practise the same cue across three short repetitions. run a two-player information relay with one sentence per update."},{"dimension_key":"communication","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. acknowledge an important teammate call before adding your own.","practice_drill":"Replay one common scenario and practise the correction five times. practise acknowledge-then-add communication during a timed review."},{"dimension_key":"communication","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. call the next move before the squad reaches the decision point.","practice_drill":"Run a short repetition set and check the routine after each attempt. replay a rotation and call the next decision five seconds before the turn."},{"dimension_key":"communication","rating_anchor":4,"what_to_improve":"Improve timing and consistency in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. replace repeated chatter with one clear update when the situation changes.","practice_drill":"Repeat the scenario with a teammate and compare timing. run a low-noise comms round where only changed information is repeated."},{"dimension_key":"communication","rating_anchor":5,"what_to_improve":"Strengthen the link between clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. use consistent location names so every teammate understands the same call.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. use a shared map-location vocabulary during a short team review."},{"dimension_key":"communication","rating_anchor":6,"what_to_improve":"Refine decision quality in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. pair each warning with a specific action the squad can take.","practice_drill":"Run three timed scenarios and explain the choice afterward. convert five vague warnings into clear action-led callouts."},{"dimension_key":"communication","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. keep callouts calm and concise during a fast rotation.","practice_drill":"Repeat the best-performing routine under two different scenarios. run a timed rotation simulation while keeping each call under one sentence."},{"dimension_key":"communication","rating_anchor":8,"what_to_improve":"Polish advanced consistency in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. confirm that the key teammate heard the plan before moving.","practice_drill":"Review a strong replay and practise the one adjustment. practise closed-loop acknowledgement for every important team call."},{"dimension_key":"communication","rating_anchor":9,"what_to_improve":"Sustain the strong standard in clear, timely callouts and acknowledgements.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one unclear call and practise a shorter replacement.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. review one scrim clip and rewrite three unclear callouts."},{"dimension_key":"communication","rating_anchor":10,"what_to_improve":"Maintain clear, timely callouts and acknowledgements and model the habit for the squad.","why_it_matters":"Concise information helps teammates coordinate, react to changes and avoid split decisions. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain concise calls and help the squad adopt the same communication standard.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a short comms review and model the team's best concise callouts."},{"dimension_key":"coordination_trade_support","rating_anchor":0,"what_to_improve":"Rebuild the foundation of shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. stay within the agreed support distance before taking an angle.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. run a two-player spacing drill and keep the support partner in view."},{"dimension_key":"coordination_trade_support","rating_anchor":1,"what_to_improve":"Start with one repeatable step for shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. wait for the teammate's cue before committing to a shared play.","practice_drill":"Practise the same cue across three short repetitions. practise a cue-and-response sequence with a teammate."},{"dimension_key":"coordination_trade_support","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. call who is ready to support before the squad changes position.","practice_drill":"Replay one common scenario and practise the correction five times. rehearse a three-person support rotation with clear readiness calls."},{"dimension_key":"coordination_trade_support","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. match your timing to the teammate creating the opening.","practice_drill":"Run a short repetition set and check the routine after each attempt. repeat a coordinated entry simulation with one shared timing cue."},{"dimension_key":"coordination_trade_support","rating_anchor":4,"what_to_improve":"Improve timing and consistency in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. identify the trade partner before the team enters a new area.","practice_drill":"Repeat the scenario with a teammate and compare timing. identify a trade partner in five replay situations before moving."},{"dimension_key":"coordination_trade_support","rating_anchor":5,"what_to_improve":"Strengthen the link between shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. avoid taking a second angle until the first teammate is supported.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. run a paired-angle drill where the second player moves only after support is set."},{"dimension_key":"coordination_trade_support","rating_anchor":6,"what_to_improve":"Refine decision quality in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. synchronise utility and movement with the teammate's planned action.","practice_drill":"Run three timed scenarios and explain the choice afterward. practise utility timing with a teammate in a controlled custom-room scenario."},{"dimension_key":"coordination_trade_support","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. check that the squad is grouped before starting a rotation.","practice_drill":"Repeat the best-performing routine under two different scenarios. rotate as a group through three map checkpoints without splitting."},{"dimension_key":"coordination_trade_support","rating_anchor":8,"what_to_improve":"Polish advanced consistency in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. use a clear ready call before a coordinated team move.","practice_drill":"Review a strong replay and practise the one adjustment. repeat a ready-check sequence before every team movement."},{"dimension_key":"coordination_trade_support","rating_anchor":9,"what_to_improve":"Sustain the strong standard in shared timing, trade support and teammate spacing.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one missed support moment and agree on a shared cue.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. review a replay and mark one missed support cue for practice."},{"dimension_key":"coordination_trade_support","rating_anchor":10,"what_to_improve":"Maintain shared timing, trade support and teammate spacing and model the habit for the squad.","why_it_matters":"Coordinated timing lets teammates support one another and prevents isolated actions. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain reliable trade timing and help teammates coordinate their support roles.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. run a team coordination review and rotate the support caller role."},{"dimension_key":"decision_making","rating_anchor":0,"what_to_improve":"Rebuild the foundation of choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. choose one simple next action from the information already available.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. solve five short map scenarios with one action and one reason each."},{"dimension_key":"decision_making","rating_anchor":1,"what_to_improve":"Start with one repeatable step for choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. state the reason for the decision in one short phrase.","practice_drill":"Practise the same cue across three short repetitions. practise a decision summary in under five seconds."},{"dimension_key":"decision_making","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. set a clear fallback before committing to a risky rotation.","practice_drill":"Replay one common scenario and practise the correction five times. rehearse a primary plan and fallback for three rotation situations."},{"dimension_key":"decision_making","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. compare the team's position and available time before changing plans.","practice_drill":"Run a short repetition set and check the routine after each attempt. review zone timing and choose a route before the next checkpoint."},{"dimension_key":"decision_making","rating_anchor":4,"what_to_improve":"Improve timing and consistency in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. avoid reopening a settled decision unless new information changes it.","practice_drill":"Repeat the scenario with a teammate and compare timing. run a scenario where the team commits unless new information appears."},{"dimension_key":"decision_making","rating_anchor":5,"what_to_improve":"Strengthen the link between choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. name the decision owner when several teammates suggest different plans.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. rotate the decision owner across three practice rounds."},{"dimension_key":"decision_making","rating_anchor":6,"what_to_improve":"Refine decision quality in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. choose the option that keeps the squad together when information is incomplete.","practice_drill":"Run three timed scenarios and explain the choice afterward. play a scenario with incomplete information and prioritise squad cohesion."},{"dimension_key":"decision_making","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. set a decision deadline so the team does not hesitate too long.","practice_drill":"Repeat the best-performing routine under two different scenarios. run a timed decision drill with a fixed call deadline."},{"dimension_key":"decision_making","rating_anchor":8,"what_to_improve":"Polish advanced consistency in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. explain what new information would make the squad change its plan.","practice_drill":"Review a strong replay and practise the one adjustment. list the information that would change a chosen plan in five scenarios."},{"dimension_key":"decision_making","rating_anchor":9,"what_to_improve":"Sustain the strong standard in choosing a clear team action using available information.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one delayed decision and identify the earlier decision cue.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. review a replay and identify the earliest useful decision point."},{"dimension_key":"decision_making","rating_anchor":10,"what_to_improve":"Maintain choosing a clear team action using available information and model the habit for the squad.","why_it_matters":"Timely decisions reduce hesitation and help the squad commit to one shared plan. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain decisive calls while staying open to meaningful new information.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a review of one good decision and one appropriate plan adjustment."},{"dimension_key":"positioning","rating_anchor":0,"what_to_improve":"Rebuild the foundation of cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. choose cover before choosing an angle.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. review five map positions and identify the nearest useful cover."},{"dimension_key":"positioning","rating_anchor":1,"what_to_improve":"Start with one repeatable step for cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. avoid standing in the same exposed line as a teammate.","practice_drill":"Practise the same cue across three short repetitions. practise moving between two cover points without crossing a teammate's line."},{"dimension_key":"positioning","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. keep a clear route back to the squad before holding a position.","practice_drill":"Replay one common scenario and practise the correction five times. rehearse a retreat path before holding each practice position."},{"dimension_key":"positioning","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. use the assigned role to choose a useful support angle.","practice_drill":"Run a short repetition set and check the routine after each attempt. run a role-specific angle review using one replay clip."},{"dimension_key":"positioning","rating_anchor":4,"what_to_improve":"Improve timing and consistency in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. check the next cover point before leaving the current one.","practice_drill":"Repeat the scenario with a teammate and compare timing. mark the next cover point during a short custom-room rotation."},{"dimension_key":"positioning","rating_anchor":5,"what_to_improve":"Strengthen the link between cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. keep enough spacing to avoid blocking a teammate's movement.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. practise spacing with teammates through a narrow route."},{"dimension_key":"positioning","rating_anchor":6,"what_to_improve":"Refine decision quality in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. avoid holding an angle that leaves the squad without support.","practice_drill":"Run three timed scenarios and explain the choice afterward. review angles and remove positions that isolate the squad."},{"dimension_key":"positioning","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. reposition when the current cover no longer supports the team plan.","practice_drill":"Repeat the best-performing routine under two different scenarios. repeat a repositioning drill when the team's cover plan changes."},{"dimension_key":"positioning","rating_anchor":8,"what_to_improve":"Polish advanced consistency in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. check both the team's spacing and the next safe route before settling.","practice_drill":"Review a strong replay and practise the one adjustment. run a two-checkpoint drill for spacing and exit route."},{"dimension_key":"positioning","rating_anchor":9,"what_to_improve":"Sustain the strong standard in cover use, spacing and role-appropriate angles.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one exposed position and identify a better cover option.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. compare an exposed replay position with a cover-first alternative."},{"dimension_key":"positioning","rating_anchor":10,"what_to_improve":"Maintain cover use, spacing and role-appropriate angles and model the habit for the squad.","why_it_matters":"Good positioning keeps options open and allows teammates to support each other. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain role-aware positioning and share useful cover options with teammates.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a positioning review and explain two role-appropriate cover choices."},{"dimension_key":"map_awareness_rotation","rating_anchor":0,"what_to_improve":"Rebuild the foundation of zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. check the zone timer before choosing the next route.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. run five zone-timer scenarios and choose a route before the deadline."},{"dimension_key":"map_awareness_rotation","rating_anchor":1,"what_to_improve":"Start with one repeatable step for zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. identify one useful map landmark before moving.","practice_drill":"Practise the same cue across three short repetitions. practise landmark callouts on a blank map."},{"dimension_key":"map_awareness_rotation","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. call the next rotation checkpoint early.","practice_drill":"Replay one common scenario and practise the correction five times. replay a rotation and call the next checkpoint early."},{"dimension_key":"map_awareness_rotation","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. compare two routes using time, cover and teammate position.","practice_drill":"Run a short repetition set and check the routine after each attempt. compare two routes for time, cover and squad spacing."},{"dimension_key":"map_awareness_rotation","rating_anchor":4,"what_to_improve":"Improve timing and consistency in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. track the team's available rotation time during the move.","practice_drill":"Repeat the scenario with a teammate and compare timing. complete a timed route simulation while tracking the zone clock."},{"dimension_key":"map_awareness_rotation","rating_anchor":5,"what_to_improve":"Strengthen the link between zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. share new map information as soon as it changes the plan.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. run a map-information relay where every update changes the route choice."},{"dimension_key":"map_awareness_rotation","rating_anchor":6,"what_to_improve":"Refine decision quality in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. avoid changing route without explaining the new information.","practice_drill":"Run three timed scenarios and explain the choice afterward. practise explaining a route change with the new information."},{"dimension_key":"map_awareness_rotation","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. check whether the squad can reach the next position together.","practice_drill":"Repeat the best-performing routine under two different scenarios. rotate as a full squad between three marked checkpoints."},{"dimension_key":"map_awareness_rotation","rating_anchor":8,"what_to_improve":"Polish advanced consistency in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. set a fallback checkpoint before the main route becomes unavailable.","practice_drill":"Review a strong replay and practise the one adjustment. plan a primary and fallback checkpoint for three map scenarios."},{"dimension_key":"map_awareness_rotation","rating_anchor":9,"what_to_improve":"Sustain the strong standard in zone timing, map information and rotation planning.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one late rotation and identify the earlier map cue.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. review a late rotation clip and identify its earliest useful cue."},{"dimension_key":"map_awareness_rotation","rating_anchor":10,"what_to_improve":"Maintain zone timing, map information and rotation planning and model the habit for the squad.","why_it_matters":"Early map awareness gives the squad more time to choose a coordinated route. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain early rotation calls and help teammates build a shared map picture.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a map review and share a concise route plan with the squad."},{"dimension_key":"role_execution","rating_anchor":0,"what_to_improve":"Rebuild the foundation of reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. identify the one responsibility your role must complete first.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. write one priority responsibility for your role before a practice round."},{"dimension_key":"role_execution","rating_anchor":1,"what_to_improve":"Start with one repeatable step for reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. stay focused on the assigned responsibility during the opening phase.","practice_drill":"Practise the same cue across three short repetitions. run a role-specific opening routine in a custom-room scenario."},{"dimension_key":"role_execution","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. call when your role needs support from another teammate.","practice_drill":"Replay one common scenario and practise the correction five times. practise a support request at the point your role needs help."},{"dimension_key":"role_execution","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. complete the role task before switching to a secondary responsibility.","practice_drill":"Run a short repetition set and check the routine after each attempt. complete a role task checklist before changing responsibilities."},{"dimension_key":"role_execution","rating_anchor":4,"what_to_improve":"Improve timing and consistency in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. coordinate role changes with the teammate affected by the change.","practice_drill":"Repeat the scenario with a teammate and compare timing. rehearse a role hand-off with the teammate receiving the task."},{"dimension_key":"role_execution","rating_anchor":5,"what_to_improve":"Strengthen the link between reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. use the confirmed role strengths without ignoring team needs.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. review a replay and identify one role strength to use more consistently."},{"dimension_key":"role_execution","rating_anchor":6,"what_to_improve":"Refine decision quality in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. avoid duplicating a teammate's responsibility without a clear reason.","practice_drill":"Run three timed scenarios and explain the choice afterward. run a paired drill where each player has one non-overlapping responsibility."},{"dimension_key":"role_execution","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. adapt the role task while keeping its main responsibility covered.","practice_drill":"Repeat the best-performing routine under two different scenarios. practise an adjusted role task while preserving the main team objective."},{"dimension_key":"role_execution","rating_anchor":8,"what_to_improve":"Polish advanced consistency in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. review whether your actions matched the role snapshot for the day.","practice_drill":"Review a strong replay and practise the one adjustment. compare your actions against the confirmed role snapshot in one replay."},{"dimension_key":"role_execution","rating_anchor":9,"what_to_improve":"Sustain the strong standard in reliable execution of the confirmed squad role.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. practise the least consistent responsibility within your role.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. repeat the least consistent role responsibility in three short drills."},{"dimension_key":"role_execution","rating_anchor":10,"what_to_improve":"Maintain reliable execution of the confirmed squad role and model the habit for the squad.","why_it_matters":"Clear role execution gives the team predictable support and reduces duplicated effort. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain reliable role execution and help the squad understand role hand-offs.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a role hand-off review and demonstrate consistent execution."},{"dimension_key":"adaptability_response","rating_anchor":0,"what_to_improve":"Rebuild the foundation of adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. pause briefly and identify what changed before reacting.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. run five changed-plan scenarios and name the new information first."},{"dimension_key":"adaptability_response","rating_anchor":1,"what_to_improve":"Start with one repeatable step for adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. choose one immediate adjustment instead of changing the whole plan.","practice_drill":"Practise the same cue across three short repetitions. practise choosing one adjustment from a two-option scenario."},{"dimension_key":"adaptability_response","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. tell teammates which part of the plan remains unchanged.","practice_drill":"Replay one common scenario and practise the correction five times. rehearse a plan update that clearly names what stays the same."},{"dimension_key":"adaptability_response","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. use the agreed fallback when the original route is no longer viable.","practice_drill":"Run a short repetition set and check the routine after each attempt. run a fallback-route drill when the primary checkpoint is blocked."},{"dimension_key":"adaptability_response","rating_anchor":4,"what_to_improve":"Improve timing and consistency in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. adjust your role task while keeping the team's main objective clear.","practice_drill":"Repeat the scenario with a teammate and compare timing. adapt one role task while keeping the squad objective unchanged."},{"dimension_key":"adaptability_response","rating_anchor":5,"what_to_improve":"Strengthen the link between adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. ask for one missing piece of information before changing direction.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. practise asking one precise question before making a change."},{"dimension_key":"adaptability_response","rating_anchor":6,"what_to_improve":"Refine decision quality in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. make the adjustment visible through one concise team call.","practice_drill":"Run three timed scenarios and explain the choice afterward. deliver a short plan-change call during a timed scenario."},{"dimension_key":"adaptability_response","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. avoid repeating a failed approach when the situation has changed.","practice_drill":"Repeat the best-performing routine under two different scenarios. review a failed approach and choose a different response."},{"dimension_key":"adaptability_response","rating_anchor":8,"what_to_improve":"Polish advanced consistency in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. help the squad reset after an unexpected result or interruption.","practice_drill":"Review a strong replay and practise the one adjustment. run a reset routine after a simulated setback."},{"dimension_key":"adaptability_response","rating_anchor":9,"what_to_improve":"Sustain the strong standard in adjusting calmly when plans or match conditions change.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review one slow adjustment and identify the earlier trigger.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. review a replay and mark the first signal that called for adjustment."},{"dimension_key":"adaptability_response","rating_anchor":10,"what_to_improve":"Maintain adjusting calmly when plans or match conditions change and model the habit for the squad.","why_it_matters":"Adaptability helps the squad respond to new information without losing coordination. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain calm adjustments and help teammates recognise useful change signals.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a short adaptation review and explain two useful change signals."},{"dimension_key":"team_discipline_review","rating_anchor":0,"what_to_improve":"Rebuild the foundation of consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. A clear first habit makes improvement manageable.","next_match_action":"Choose one simple habit and make it reliable. follow the agreed team check-in before starting the round.","practice_drill":"Repeat the basic scenario slowly, then add one new condition. use a short team checklist before a practice round."},{"dimension_key":"team_discipline_review","rating_anchor":1,"what_to_improve":"Start with one repeatable step for consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Consistency is more useful than attempting several changes at once.","next_match_action":"Use one agreed cue every time the situation appears. complete one clear responsibility before changing tasks.","practice_drill":"Practise the same cue across three short repetitions. repeat one responsibility routine for three consecutive rounds."},{"dimension_key":"team_discipline_review","rating_anchor":2,"what_to_improve":"Reduce the most frequent breakdown in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Removing a recurring error gives teammates a more predictable response.","next_match_action":"Notice the trigger and use the agreed correction immediately. keep feedback focused on actions rather than personal judgement.","practice_drill":"Replay one common scenario and practise the correction five times. rewrite three judgement statements as action-focused feedback."},{"dimension_key":"team_discipline_review","rating_anchor":3,"what_to_improve":"Make the basic routine more dependable for consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Reliable fundamentals create space for faster team decisions.","next_match_action":"Complete the routine in the same order each time. acknowledge a missed responsibility and state the next correction.","practice_drill":"Run a short repetition set and check the routine after each attempt. practise a correction statement with one next step."},{"dimension_key":"team_discipline_review","rating_anchor":4,"what_to_improve":"Improve timing and consistency in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Better timing helps the whole squad coordinate around your action.","next_match_action":"Use a clear timing cue before the next action. use the agreed review process instead of debating blame.","practice_drill":"Repeat the scenario with a teammate and compare timing. run a structured review with evidence, learning and action."},{"dimension_key":"team_discipline_review","rating_anchor":5,"what_to_improve":"Strengthen the link between consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. A connected habit makes the team's plan easier to follow.","next_match_action":"Pair the action with one clear teammate acknowledgement. arrive at the next practice with one specific improvement target.","practice_drill":"Practise the action-and-acknowledgement sequence for five rounds. set one measurable practice target before the next session."},{"dimension_key":"team_discipline_review","rating_anchor":6,"what_to_improve":"Refine decision quality in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Good choices need to remain clear when the match becomes busy.","next_match_action":"Prioritise the most useful information before acting. keep team instructions consistent across the full session.","practice_drill":"Run three timed scenarios and explain the choice afterward. repeat the same team call sequence through a full scrim block."},{"dimension_key":"team_discipline_review","rating_anchor":7,"what_to_improve":"Make strong execution more repeatable in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Reliable execution lets teammates plan around a known standard.","next_match_action":"Keep the same successful cue and remove unnecessary variation. close the round with one useful learning point and one action.","practice_drill":"Repeat the best-performing routine under two different scenarios. finish a replay review with one learning point and one action."},{"dimension_key":"team_discipline_review","rating_anchor":8,"what_to_improve":"Polish advanced consistency in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Small improvements help preserve team performance across different situations.","next_match_action":"Identify one small adjustment that improves the current routine. support a teammate's correction with a clear shared practice goal.","practice_drill":"Review a strong replay and practise the one adjustment. pair a teammate correction with a shared two-round practice target."},{"dimension_key":"team_discipline_review","rating_anchor":9,"what_to_improve":"Sustain the strong standard in consistent team habits, accountability and constructive review.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Maintaining quality across different situations is more valuable than one standout moment.","next_match_action":"Use the same reliable standard and share the cue with a teammate. review whether the team repeated its previous improvement target.","practice_drill":"Run a mixed-scenario set and maintain the same quality throughout. compare today's review target with the previous session's target."},{"dimension_key":"team_discipline_review","rating_anchor":10,"what_to_improve":"Maintain consistent team habits, accountability and constructive review and model the habit for the squad.","why_it_matters":"Reliable habits make practice repeatable and help the squad learn from each session. Consistent high performance can become a useful reference for the whole squad.","next_match_action":"Keep the standard steady and help a teammate practise it. maintain constructive review habits and model accountability for the squad.","practice_drill":"Demonstrate the routine, then coach a teammate through a repetition. lead a constructive review and model specific accountability."}]$seed$::jsonb) as item(
  dimension_key text,rating_anchor smallint,what_to_improve text,why_it_matters text,
  next_match_action text,practice_drill text
);

create table public.peer_evolution_report_snapshots (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null,
  team_id uuid not null,
  target_member_id uuid not null,
  target_user_id uuid not null,
  report_version integer not null check (report_version > 0),
  dimension_averages jsonb not null check (jsonb_typeof(dimension_averages)='object'),
  overall_score numeric(6,2) not null check (overall_score between 0 and 80),
  role_snapshot jsonb not null,
  rubric_snapshot jsonb not null,
  weight_config_snapshot jsonb not null default '[]'::jsonb check(jsonb_typeof(weight_config_snapshot)='array'),
  feedback_summary jsonb not null default '{"themes":[]}'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique(day_id,target_member_id,report_version),
  foreign key(day_id,team_id) references public.peer_evolution_days(id,team_id) on delete cascade
);
create index peer_evolution_report_history_idx on public.peer_evolution_report_snapshots(team_id,target_user_id,created_at desc);
alter table public.peer_evolution_report_snapshots enable row level security;
alter table public.peer_evolution_coaching_library enable row level security;
revoke all on public.peer_evolution_report_snapshots,public.peer_evolution_coaching_library from public,anon,authenticated;

create or replace function public.peer_evolution_guard_report_snapshot()
returns trigger language plpgsql set search_path=''
as $$ begin raise exception 'peer_evolution_report_snapshot_is_immutable' using errcode='55000'; end; $$;
create trigger peer_evolution_report_snapshots_immutable
before update on public.peer_evolution_report_snapshots
for each row execute function public.peer_evolution_guard_report_snapshot();

create or replace function public.peer_evolution_feedback_theme_summary(p_day_id uuid,p_target_user_id uuid)
returns jsonb
language sql stable security definer set search_path=''
as $$
  with comments as (
    select lower(s.teammate_feedback) as body
    from public.peer_evolution_submissions s
    where s.day_id=p_day_id and s.target_user_id=p_target_user_id
      and s.status='submitted' and length(btrim(s.teammate_feedback))>=12
  ), themes(theme_key,terms) as (
    values
      ('Communication',array['call','communicat','info']),
      ('Coordination & Trade Support',array['trade','support','together','timing']),
      ('Decision Making',array['decision','choose','plan']),
      ('Positioning',array['position','cover','angle']),
      ('Map Awareness & Rotation',array['rotation','zone','map','route']),
      ('Role Execution',array['role','responsibility','assignment']),
      ('Adaptability & Response',array['adapt','adjust','change','reset']),
      ('Team Discipline & Review',array['discipline','review','practice','accountability'])
  ), shared as (
    select t.theme_key
    from themes t
    where (select count(*) from comments c
      where exists(select 1 from unnest(t.terms) as terms(pattern) where c.body like '%'||terms.pattern||'%')) >= 2
  )
  select jsonb_build_object('themes',coalesce(jsonb_agg(jsonb_build_object('theme',theme_key) order by theme_key),'[]'::jsonb))
  from shared;
$$;

create or replace function public.peer_evolution_refresh_recipient_report(p_day_id uuid,p_target_user_id uuid)
returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  v_day public.peer_evolution_days;
  v_target_member_id uuid;
  v_submission_count integer;
  v_averages jsonb;
  v_score numeric(6,2);
  v_role jsonb;
  v_previous_averages jsonb;
  v_previous_focus text;
  v_feedback jsonb;
  v_recommendations jsonb;
  v_version integer;
  v_report_id uuid;
  v_keys text[] := array[
    'communication','coordination_trade_support','decision_making','positioning',
    'map_awareness_rotation','role_execution','adaptability_response','team_discipline_review'
  ];
begin
  -- Serialize report-version creation per recipient/day so simultaneous peer submissions cannot race the version number.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_day_id::text || ':' || p_target_user_id::text,0));
  select * into v_day from public.peer_evolution_days d where d.id=p_day_id;
  if not found then raise exception 'peer_evolution_day_not_found'; end if;

  select a.target_member_id into v_target_member_id
  from public.peer_evolution_assignments a
  where a.day_id=p_day_id and a.target_user_id=p_target_user_id
  limit 1;
  if v_target_member_id is null then raise exception 'peer_evolution_target_not_in_roster'; end if;

  select count(*) into v_submission_count
  from public.peer_evolution_submissions s
  where s.day_id=p_day_id and s.target_user_id=p_target_user_id and s.status='submitted';
  if v_submission_count < 3 then return null; end if;

  select jsonb_object_agg(x.dimension_key,to_jsonb(round(x.dimension_average,2)))
  into v_averages
  from (
    select k.dimension_key,avg((s.ratings->>k.dimension_key)::numeric) as dimension_average
    from public.peer_evolution_submissions s
    cross join unnest(v_keys) as k(dimension_key)
    where s.day_id=p_day_id and s.target_user_id=p_target_user_id and s.status='submitted'
    group by k.dimension_key
  ) x;

  select round(sum(x.dimension_average),2) into v_score
  from (
    select avg((s.ratings->>k.dimension_key)::numeric) as dimension_average
    from public.peer_evolution_submissions s
    cross join unnest(v_keys) as k(dimension_key)
    where s.day_id=p_day_id and s.target_user_id=p_target_user_id and s.status='submitted'
    group by k.dimension_key
  ) x;

  select jsonb_build_object(
    'assigned_role',r.value->>'assigned_role',
    'base_role_key',r.value->>'base_role_key',
    'igl_assignment',coalesce(r.value->>'igl_assignment','none'),
    'role_confirmed_at',r.value->>'role_confirmed_at'
  ) into v_role
  from jsonb_array_elements(v_day.roster_snapshot) r(value)
  where r.value->>'user_id'=p_target_user_id::text
  limit 1;

  -- Carry forward only a compatible prior focus (same rubric, role and IGL assignment).
  select r.dimension_averages into v_previous_averages
  from public.peer_evolution_report_snapshots r
  join public.peer_evolution_days previous_day on previous_day.id=r.day_id
  where r.team_id=v_day.team_id
    and r.target_user_id=p_target_user_id
    and previous_day.evaluation_date<v_day.evaluation_date
    and r.rubric_snapshot->>'rubric_version_id'=v_day.rubric_snapshot->>'rubric_version_id'
    and r.role_snapshot->>'base_role_key' is not distinct from v_role->>'base_role_key'
    and r.role_snapshot->>'igl_assignment' is not distinct from v_role->>'igl_assignment'
  order by previous_day.evaluation_date desc,r.report_version desc
  limit 1;

  if v_previous_averages is not null then
    select dimension.key into v_previous_focus
    from jsonb_each_text(v_previous_averages) dimension
    order by dimension.value::numeric asc,dimension.key asc
    limit 1;
  end if;

  v_feedback := public.peer_evolution_feedback_theme_summary(p_day_id,p_target_user_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'dimension_key',c.dimension_key,
    'rating_anchor',c.rating_anchor,
    'what_to_improve',c.what_to_improve,
    'why_it_matters',c.why_it_matters,
    'next_match_action',c.next_match_action,
    'practice_drill',c.practice_drill,
    'role_guidance',coalesce(criteria.value->'role_guidance'->(v_role->>'base_role_key'),'null'::jsonb),
    'igl_assignment',coalesce(v_role->>'igl_assignment','none'),
    'previous_focus',coalesce(a.key=v_previous_focus,false)
  ) order by c.dimension_key),'[]'::jsonb)
  into v_recommendations
  from jsonb_each_text(v_averages) a
  join public.peer_evolution_coaching_library c
    on c.dimension_key=a.key and c.rating_anchor=greatest(0,least(10,round(a.value::numeric)::integer))
  left join lateral jsonb_array_elements(v_day.rubric_snapshot->'criteria') criteria(value)
    on criteria.value->>'dimension_key'=a.key;

  select coalesce(max(report_version),0)+1 into v_version
  from public.peer_evolution_report_snapshots
  where day_id=p_day_id and target_member_id=v_target_member_id;

  insert into public.peer_evolution_report_snapshots(
    day_id,team_id,target_member_id,target_user_id,report_version,
    dimension_averages,overall_score,role_snapshot,rubric_snapshot,weight_config_snapshot,feedback_summary,recommendations
  ) values (
    p_day_id,v_day.team_id,v_target_member_id,p_target_user_id,v_version,
    v_averages,v_score,coalesce(v_role,'{}'::jsonb),v_day.rubric_snapshot,v_day.weight_config_snapshot,
    coalesce(v_feedback,'{"themes":[]}'::jsonb),v_recommendations
  ) returning id into v_report_id;

  return v_report_id;
end;
$$;

create or replace function public.peer_evolution_refresh_report_trigger()
returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if new.status='submitted' then
    perform public.peer_evolution_refresh_recipient_report(new.day_id,new.target_user_id);
  end if;
  return new;
end;
$$;
create trigger peer_evolution_submission_report_refresh
after insert or update of ratings,teammate_feedback,status on public.peer_evolution_submissions
for each row execute function public.peer_evolution_refresh_report_trigger();

create or replace function public.peer_evolution_get_my_evolution(p_team_id uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if not exists(select 1 from public.team_members tm where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'active_team_membership_required' using errcode='42501';
  end if;
  with latest as (
    select distinct on (r.day_id) r.*
    from public.peer_evolution_report_snapshots r
    join public.peer_evolution_days d on d.id=r.day_id
    where r.team_id=p_team_id and r.target_user_id=auth.uid()
    order by r.day_id,r.report_version desc
  )
  select jsonb_build_object(
    'today',(select jsonb_build_object(
      'evaluation_date',d.evaluation_date,'overall_score',r.overall_score,
      'dimension_averages',r.dimension_averages,'role_snapshot',r.role_snapshot,
      'rubric_snapshot',r.rubric_snapshot,'weight_config_snapshot',r.weight_config_snapshot,'feedback_summary',r.feedback_summary,
      'recommendations',r.recommendations
    ) from latest r join public.peer_evolution_days d on d.id=r.day_id
      where d.evaluation_date=(now() at time zone 'Asia/Kolkata')::date),
    'history',coalesce((select jsonb_agg(jsonb_build_object(
      'evaluation_date',d.evaluation_date,'overall_score',r.overall_score,
      'dimension_averages',r.dimension_averages,'role_snapshot',r.role_snapshot,
      'rubric_snapshot',r.rubric_snapshot,'feedback_summary',r.feedback_summary,
      'recommendations',r.recommendations
    ) order by d.evaluation_date desc) from latest r
      join public.peer_evolution_days d on d.id=r.day_id),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.peer_evolution_get_my_trends(p_team_id uuid,p_window_days integer)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_reference_rubric text;
  v_reference_role text;
  v_reference_igl text;
  v_reports jsonb;
  v_count integer;
  v_first jsonb;
  v_last jsonb;
  v_strongest text;
  v_focus text;
  v_improved text;
  v_stable text;
  v_weakness text;
  v_up_steps integer := 0;
  v_down_steps integer := 0;
  v_intervals integer := 0;
  v_sustained_change text := 'insufficient_history';
begin
  if p_window_days not in (7,30) then raise exception 'trend_window_must_be_7_or_30_days'; end if;
  if not exists(select 1 from public.team_members tm where tm.team_id=p_team_id and tm.user_id=auth.uid() and tm.status='active') then
    raise exception 'active_team_membership_required' using errcode='42501';
  end if;

  select r.rubric_snapshot->>'rubric_version_id',r.role_snapshot->>'base_role_key',r.role_snapshot->>'igl_assignment'
  into v_reference_rubric,v_reference_role,v_reference_igl
  from public.peer_evolution_report_snapshots r
  join public.peer_evolution_days d on d.id=r.day_id
  where r.team_id=p_team_id and r.target_user_id=auth.uid()
  order by d.evaluation_date desc,r.report_version desc limit 1;

  with latest as (
    select distinct on (r.day_id) r.*,d.evaluation_date
    from public.peer_evolution_report_snapshots r
    join public.peer_evolution_days d on d.id=r.day_id
    where r.team_id=p_team_id and r.target_user_id=auth.uid()
      and d.evaluation_date >= (now() at time zone 'Asia/Kolkata')::date-(p_window_days-1)
      and r.rubric_snapshot->>'rubric_version_id'=v_reference_rubric
      and r.role_snapshot->>'base_role_key' is not distinct from v_reference_role
      and r.role_snapshot->>'igl_assignment' is not distinct from v_reference_igl
    order by r.day_id,r.report_version desc
  )
  select count(*),
    (array_agg(jsonb_build_object('date',evaluation_date,'overall_score',overall_score,'dimension_averages',dimension_averages) order by evaluation_date asc))[1],
    (array_agg(jsonb_build_object('date',evaluation_date,'overall_score',overall_score,'dimension_averages',dimension_averages) order by evaluation_date desc))[1],
    jsonb_agg(jsonb_build_object('date',evaluation_date,'overall_score',overall_score,'dimension_averages',dimension_averages) order by evaluation_date asc)
  into v_count,v_first,v_last,v_reports
  from latest;

  if coalesce(v_count,0)<2 then
    return jsonb_build_object('status','insufficient_history','window_days',p_window_days,'reports',coalesce(v_reports,'[]'::jsonb));
  end if;

  select key into v_strongest from jsonb_each_text(v_last->'dimension_averages') order by value::numeric desc,key asc limit 1;
  select key into v_focus from jsonb_each_text(v_last->'dimension_averages') order by value::numeric asc,key asc limit 1;

  if v_count>=2 then
    select current_dim.key into v_improved
    from jsonb_each_text(v_last->'dimension_averages') as current_dim(key,value)
    order by (current_dim.value::numeric - coalesce((v_first->'dimension_averages'->>current_dim.key)::numeric,current_dim.value::numeric)) desc,current_dim.key asc
    limit 1;
    select current_dim.key into v_stable
    from jsonb_each_text(v_last->'dimension_averages') as current_dim(key,value)
    order by abs(current_dim.value::numeric - coalesce((v_first->'dimension_averages'->>current_dim.key)::numeric,current_dim.value::numeric)) asc,current_dim.key asc
    limit 1;

    with latest as (
      select distinct on (r.day_id) r.*,d.evaluation_date
      from public.peer_evolution_report_snapshots r
      join public.peer_evolution_days d on d.id=r.day_id
      where r.team_id=p_team_id and r.target_user_id=auth.uid()
        and d.evaluation_date >= (now() at time zone 'Asia/Kolkata')::date-(p_window_days-1)
        and r.rubric_snapshot->>'rubric_version_id'=v_reference_rubric
        and r.role_snapshot->>'base_role_key' is not distinct from v_reference_role
        and r.role_snapshot->>'igl_assignment' is not distinct from v_reference_igl
      order by r.day_id,r.report_version desc
    ), averages as (
      select k.key,avg(k.value::numeric) as average_value
      from latest l cross join lateral jsonb_each_text(l.dimension_averages) k
      group by k.key
    )
    select key into v_weakness from averages order by average_value asc,key asc limit 1;

    with latest as (
      select distinct on (r.day_id) r.overall_score,d.evaluation_date
      from public.peer_evolution_report_snapshots r
      join public.peer_evolution_days d on d.id=r.day_id
      where r.team_id=p_team_id and r.target_user_id=auth.uid()
        and d.evaluation_date >= (now() at time zone 'Asia/Kolkata')::date-(p_window_days-1)
        and r.rubric_snapshot->>'rubric_version_id'=v_reference_rubric
        and r.role_snapshot->>'base_role_key' is not distinct from v_reference_role
        and r.role_snapshot->>'igl_assignment' is not distinct from v_reference_igl
      order by r.day_id,r.report_version desc
    ), ordered as (
      select overall_score,lag(overall_score) over(order by evaluation_date) as previous_score
      from latest
    )
    select count(*) filter(where previous_score is not null and overall_score>previous_score),
      count(*) filter(where previous_score is not null and overall_score<previous_score),
      count(*) filter(where previous_score is not null)
    into v_up_steps,v_down_steps,v_intervals
    from ordered;

    if v_intervals<2 then
      v_sustained_change:='insufficient_history';
    elsif v_up_steps>=ceil(v_intervals*0.67) and (v_last->>'overall_score')::numeric>(v_first->>'overall_score')::numeric then
      v_sustained_change:='sustained_improvement';
    elsif v_down_steps>=ceil(v_intervals*0.67) and (v_last->>'overall_score')::numeric<(v_first->>'overall_score')::numeric then
      v_sustained_change:='sustained_decline';
    else
      v_sustained_change:='mixed_or_fluctuating';
    end if;
  end if;

  return jsonb_build_object(
    'status','available','window_days',p_window_days,'reports',coalesce(v_reports,'[]'::jsonb),
    'insights',jsonb_build_object(
      'strongest_dimension',v_strongest,'most_improved_dimension',v_improved,
      'repeated_weakness',v_weakness,'stable_area',v_stable,'current_focus',v_focus,
      'sustained_change',v_sustained_change,
      'overall_change',round((v_last->>'overall_score')::numeric-(v_first->>'overall_score')::numeric,2)
    ),
    'goal',jsonb_build_object(
      'current_focus',v_focus,
      'improvement_target',least(10,coalesce((v_last->'dimension_averages'->>v_focus)::numeric,0)+1),
      'progress',round(coalesce((v_last->'dimension_averages'->>v_focus)::numeric,0)-coalesce((v_first->'dimension_averages'->>v_focus)::numeric,0),2)
    )
  );
end;
$$;

revoke all on function public.peer_evolution_feedback_theme_summary(uuid,uuid) from public,anon,authenticated;
revoke all on function public.peer_evolution_refresh_recipient_report(uuid,uuid) from public,anon,authenticated;
revoke all on function public.peer_evolution_refresh_report_trigger() from public,anon,authenticated;
revoke all on function public.peer_evolution_get_my_evolution(uuid) from public,anon;
revoke all on function public.peer_evolution_get_my_trends(uuid,integer) from public,anon;
grant execute on function public.peer_evolution_get_my_evolution(uuid) to authenticated;
grant execute on function public.peer_evolution_get_my_trends(uuid,integer) to authenticated;
