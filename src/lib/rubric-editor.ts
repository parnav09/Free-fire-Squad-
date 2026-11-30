export const RUBRIC_EDITOR_DIMENSIONS = [
  { key: "communication", label: "Communication", description: "Clear, timely, accurate calls, confirmations and information sharing.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "coordination_trade_support", label: "Coordination & Trade Support", description: "Team timing, spacing, crossfires, trade readiness and support actions.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "decision_making", label: "Decision Making", description: "Fight selection, reset timing, regrouping and tactical choices.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "positioning", label: "Positioning", description: "Cover use, angles, spacing, height and safe positioning.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "map_awareness_rotation", label: "Map Awareness & Rotation", description: "Zone reads, enemy information, route selection and rotation timing.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
  { key: "role_execution", label: "Role Execution", description: "Delivery of assigned role responsibilities and role-specific decisions.", applicableRoles: ["primary_rusher","secondary_rusher","third_rusher_flanker","sniper_igl","substitute_flex","other"], definitionVersion: 1 },
] as const;
export const RUBRIC_EDITOR_ROLES = [
  {key:"primary_rusher",label:"Primary Rusher"},
  {key:"secondary_rusher",label:"Secondary Rusher"},
  {key:"third_rusher_flanker",label:"Third Rusher / Flanker"},
  {key:"sniper_igl",label:"Sniper + IGL"},
  {key:"substitute_flex",label:"Substitute / Flex"},
  {key:"other",label:"Other"},
] as const;
export type RubricEditorRole = typeof RUBRIC_EDITOR_ROLES[number]["key"];
export type RubricEditorDimension = typeof RUBRIC_EDITOR_DIMENSIONS[number]["key"];
export function validateRubricEditorCriteria(rows: Array<{dimensionKey:string;guidance:string;anchors:Record<string,string>}>) {
  const errors:string[]=[];
  const keys=new Set(rows.map(x=>x.dimensionKey));
  if(keys.size!==RUBRIC_EDITOR_DIMENSIONS.length || RUBRIC_EDITOR_DIMENSIONS.some(d=>!keys.has(d.key))) errors.push("Every canonical dimension must have exactly one criterion.");
  for(const row of rows){
    if(!row.guidance.trim()) errors.push(row.dimensionKey+": criteria guidance is required.");
    for(let n=0;n<=10;n++) if(!row.anchors[String(n)]?.trim()) errors.push(row.dimensionKey+": rating anchor "+n+" is required.");
  }
  return errors;
}
