export const RUBRIC_EDITOR_DIMENSIONS = [
  { key: "communication", label: "Communication Quality", description: "Accuracy, timing, relevance, acknowledgement and clarity of team information.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "coordination_trade_support", label: "Team Coordination", description: "Shared timing, role-to-role coordination, support reliability and squad cohesion.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "decision_making", label: "Decision Quality", description: "Reasoning, timing, risk awareness and adaptation to available match information.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "positioning", label: "Positional Discipline", description: "Role-appropriate positioning, spacing, awareness of teammates and positional responsibility.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "map_awareness_rotation", label: "Match Awareness", description: "Understanding of changing match conditions, team information and movement context.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "role_execution", label: "Role Execution", description: "Consistency, responsibility ownership and fulfilment of the assigned role.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "adaptability_response", label: "Adaptability & Response", description: "Ability to adjust responsibly when plans, assignments or match conditions change.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "team_discipline_review", label: "Team Discipline & Review", description: "Reliability, constructive conduct, accountability and use of review feedback.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
] as const;
export const RUBRIC_EDITOR_ROLES = [
  {key:"primary_rusher",label:"Primary Rusher"},
  {key:"secondary_rusher",label:"Secondary Rusher"},
  {key:"third_rusher_flanker",label:"Third Rusher / Flanker"},
  {key:"sniper_igl",label:"Sniper"},
  {key:"substitute_flex",label:"Substitute / Flex"},
  {key:"other",label:"Other"},
] as const;
export type RubricEditorRole = typeof RUBRIC_EDITOR_ROLES[number]["key"];
export type RubricEditorDimension = typeof RUBRIC_EDITOR_DIMENSIONS[number]["key"];
export type RecommendedCriterion = {dimensionKey:string;definitionVersion:number;guidance:string;anchors:Record<string,string>;roleGuidance:Record<string,string>};
const anchors = [
"0 — No observable evidence of the expected behaviour; actions repeatedly undermine this dimension.",
"1 — Extremely limited evidence; the behaviour is almost never demonstrated, even with clear expectations.",
"2 — Very weak; major and repeated gaps require frequent correction or support.",
"3 — Inconsistent; some correct behaviour appears, but important gaps regularly affect reliability.",
"4 — Developing; understands parts of the expectation but applies them inconsistently.",
"5 — Adequate baseline; meets routine expectations in familiar situations, with clear room to improve.",
"6 — Competent; usually demonstrates the expected behaviour and handles routine changes reliably.",
"7 — Strong; consistently demonstrates the behaviour with only occasional minor gaps.",
"8 — Very strong; anticipates needs, adapts well and positively supports team consistency.",
"9 — Excellent; highly reliable across varied situations and helps raise the team's standard.",
"10 — Exceptional; sets a repeatable example of this behaviour and strengthens the team's overall effectiveness."
];
const guidance:Record<string,string> = {
 communication:"Assess whether information is accurate, relevant, concise and timely; whether the player listens, acknowledges, clarifies uncertainty and avoids unnecessary channel noise. Rate information usefulness, not speaking frequency.",
 coordination_trade_support:"Assess how reliably the player stays aligned with agreed team actions, maintains appropriate connection with teammates, fulfils support responsibilities and contributes to shared execution. Do not use raw assists or outcomes as a substitute for observed coordination.",
 decision_making:"Assess decision quality using information available at the time, role responsibilities and team objectives. Consider timing, judgement, risk awareness and willingness to revise a decision. Do not score only by the eventual outcome.",
 positioning:"Assess role-appropriate positional discipline, awareness of teammate locations, spacing and whether the player's position supports agreed team responsibilities. Do not equate survival time with good positioning.",
 map_awareness_rotation:"Assess awareness of changing match conditions, relevant information, teammate status and the squad's agreed movement context. Rate recognition and communication of relevant changes, not movement volume.",
 role_execution:"Assess understanding, ownership and consistent fulfilment of the player's assigned responsibilities. Evaluate role delivery and reliability rather than reputation or isolated statistics.",
 adaptability_response:"Assess how responsibly the player adjusts when assignments, information or match conditions change; whether they recognise when the previous plan no longer applies and communicate the adjustment.",
 team_discipline_review:"Assess reliability, constructive team conduct, accountability, receptiveness to specific feedback and whether learning points are carried into later sessions. Do not rate personality or popularity."
};
const roleLabels=["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"];
export function createRecommendedRubricCriteria():RecommendedCriterion[]{
 return RUBRIC_EDITOR_DIMENSIONS.map(d=>({dimensionKey:d.key,definitionVersion:d.definitionVersion,guidance:guidance[d.key],anchors:Object.fromEntries(anchors.map((v,i)=>[String(i),v])),roleGuidance:Object.fromEntries(roleLabels.map(r=>[r,({
 primary_rusher:"Fulfils the agreed primary-role responsibilities and keeps role-relevant status clear.",
 secondary_rusher:"Maintains continuity with the primary player and fulfils assigned support responsibilities.",
 third_rusher_flanker:"Owns the assigned third-player responsibility while staying aligned with squad objectives.",
 sniper_igl:"Fulfils the assigned Sniper responsibilities. IGL leadership is a separate overlay, not automatically implied.",
 substitute_flex:"Adapts to the active assignment and fulfils the responsibilities agreed for that session.",
 other:"Fulfils the specific responsibilities documented by the team."
 })[r]]))}));
}
export function validateRubricEditorCriteria(rows:Array<{dimensionKey:string;guidance:string;anchors:Record<string,string>}>){
 const errors:string[]=[];const keys=new Set(rows.map(x=>x.dimensionKey));
 if(keys.size!==RUBRIC_EDITOR_DIMENSIONS.length||RUBRIC_EDITOR_DIMENSIONS.some(d=>!keys.has(d.key)))errors.push("Every canonical dimension requires exactly one criterion.");
 for(const row of rows){if(!row.guidance.trim())errors.push(row.dimensionKey+": criteria guidance is required.");for(let n=0;n<=10;n++)if(!row.anchors[String(n)]?.trim())errors.push(row.dimensionKey+": rating anchor "+n+" is required.");}
 return errors;
}
export function getRecommendedRoleWeights(role:RubricEditorRole):Record<string,string>{
 const presets:Record<RubricEditorRole,number[]> = {
  primary_rusher:[1300,1700,1300,1300,1000,1500,1000,900],
  secondary_rusher:[1400,1900,1300,1100,1200,1400,900,800],
  third_rusher_flanker:[1300,1500,1400,1400,1400,1400,1000,1000],
  sniper_igl:[1700,1400,1600,1100,1700,900,700,900],
  substitute_flex:[1250,1250,1250,1250,1250,1250,1250,1250],
  other:[1250,1250,1250,1250,1250,1250,1250,1250]
 };
 return Object.fromEntries(RUBRIC_EDITOR_DIMENSIONS.map((d,i)=>[d.key,String(presets[role][i])]));
}
