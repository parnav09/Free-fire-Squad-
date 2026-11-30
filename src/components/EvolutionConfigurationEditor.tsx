import { useCallback, useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CANONICAL_DIMENSION_REGISTRY,
  CANONICAL_ROLE_KEYS,
  type CanonicalDimensionKey,
  type CanonicalRoleKey,
} from "../lib/evolution-dimensions";
import { validateRubricForPublishing } from "../lib/evolution-rubrics";
import { validateRoleWeightConfiguration } from "../lib/evolution-role-weights";
import "./EvolutionConfigurationEditor.css";

type Row = Record<string, any>;
type Props = { client: SupabaseClient | null; teamId: string; membershipRole: string };
type CriterionDraft = {
  dimensionKey: CanonicalDimensionKey;
  dimensionDefinitionVersion: number;
  criteriaGuidance: string;
  ratingAnchors: Record<string, string>;
  applicableRoleKeys: readonly CanonicalRoleKey[];
  roleGuidance: Record<string, string>;
};
const RATING_KEYS = Array.from({ length: 11 }, (_, i) => String(i));
const ROLE_LABELS: Record<CanonicalRoleKey, string> = {
  primary_rusher: "Primary Rusher",
  secondary_rusher: "Secondary Rusher",
  third_rusher_flanker: "Third Rusher / Flanker",
  sniper_igl: "Sniper + IGL",
  substitute_flex: "Substitute / Flex",
  other: "Other",
};
const blankCriteria = (): CriterionDraft[] => CANONICAL_DIMENSION_REGISTRY
  .filter((d) => d.lifecycleStatus === "active")
  .map((d) => ({
    dimensionKey: d.key,
    dimensionDefinitionVersion: d.definitionVersion,
    criteriaGuidance: "",
    ratingAnchors: Object.fromEntries(RATING_KEYS.map((key) => [key, ""])),
    applicableRoleKeys: d.applicableRoleKeys,
    roleGuidance: {},
  }));
const errText = (error: unknown) => error && typeof error === "object" && "message" in error
  ? String(error.message) : "Configuration could not be saved.";

export default function EvolutionConfigurationEditor({ client, teamId, membershipRole }: Props) {
  const canManage = membershipRole === "owner" || membershipRole === "coach";
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rubricIdentity, setRubricIdentity] = useState<Row | null>(null);
  const [rubricVersions, setRubricVersions] = useState<Row[]>([]);
  const [rubricVersionId, setRubricVersionId] = useState("");
  const [criteria, setCriteria] = useState<CriterionDraft[]>(blankCriteria);
  const [roleKey, setRoleKey] = useState<CanonicalRoleKey>("primary_rusher");
  const [weightSets, setWeightSets] = useState<Row[]>([]);
  const [weightSetId, setWeightSetId] = useState("");
  const [weightDraft, setWeightDraft] = useState<Record<string, string>>({});
  const [rubricTitle, setRubricTitle] = useState("Squad Performance Rubric");
  const [rubricDescription, setRubricDescription] = useState("Versioned team rubric for evidence-based player development evaluations.");

  const selectedRubric = rubricVersions.find((v) => v.id === rubricVersionId) ?? null;
  const selectedWeightSet = weightSets.find((w) => w.id === weightSetId && w.role_key === roleKey && w.rubric_version_id === rubricVersionId) ?? null;
  const activeDimensions = useMemo(() => CANONICAL_DIMENSION_REGISTRY.filter((d) =>
    d.lifecycleStatus === "active" && d.applicableRoleKeys.includes(roleKey)), [roleKey]);
  const totalBasisPoints = activeDimensions.reduce((sum, d) => sum + (Number(weightDraft[d.key]) || 0), 0);
  const canEditRubric = canManage && selectedRubric?.lifecycle_status === "draft";
  const canEditWeights = canManage && selectedWeightSet?.lifecycle_status === "draft";

  const load = useCallback(async () => {
    if (!client || !teamId) { setLoading(false); return; }
    setLoading(true); setError("");
    try {
      const identities = await client.from("evolution_rubrics").select("*")
        .eq("team_id", teamId).eq("rubric_key", "team_performance").limit(1);
      if (identities.error) throw identities.error;
      const identity = identities.data?.[0] ?? null;
      setRubricIdentity(identity);
      if (!identity) {
        setRubricVersions([]); setRubricVersionId(""); setCriteria(blankCriteria());
        setWeightSets([]); setWeightSetId(""); setWeightDraft({});
        return;
      }
      const versions = await client.from("evolution_rubric_versions").select("*")
        .eq("team_id", teamId).eq("rubric_id", identity.id)
        .order("version_number", { ascending: false });
      if (versions.error) throw versions.error;
      setRubricVersions(versions.data ?? []);
      const currentId = versions.data?.some((v: Row) => v.id === rubricVersionId)
        ? rubricVersionId : (versions.data?.[0]?.id ?? "");
      setRubricVersionId(currentId);
      const sets = await client.from("evolution_role_weight_sets").select("*")
        .eq("team_id", teamId).order("created_at", { ascending: false });
      if (sets.error) throw sets.error;
      setWeightSets(sets.data ?? []);
      const currentSet = sets.data?.find((w: Row) => w.id === weightSetId && w.role_key === roleKey && w.rubric_version_id === currentId)
        ?? sets.data?.find((w: Row) => w.role_key === roleKey && w.rubric_version_id === currentId)
        ?? null;
      setWeightSetId(currentSet?.id ?? "");
      if (currentSet) {
        const rows = await client.from("evolution_role_dimension_weights").select("*")
          .eq("team_id", teamId).eq("weight_set_id", currentSet.id);
        if (rows.error) throw rows.error;
        setWeightDraft(Object.fromEntries((rows.data ?? []).map((w: Row) => [w.dimension_key, String(w.weight_basis_points)])));
      } else setWeightDraft({});
    } catch (e) { setError(errText(e)); }
    finally { setLoading(false); }
  }, [client, teamId]);

  const loadCriteria = useCallback(async (id: string) => {
    if (!client || !id) { setCriteria(blankCriteria()); return; }
    const result = await client.from("evolution_rubric_dimension_criteria").select("*")
      .eq("team_id", teamId).eq("rubric_version_id", id).order("sort_order");
    if (result.error) throw result.error;
    const rows = result.data ?? [];
    setCriteria(blankCriteria().map((base) => {
      const row = rows.find((r: Row) => r.dimension_key === base.dimensionKey);
      return row ? {
        ...base,
        dimensionDefinitionVersion: row.dimension_definition_version,
        criteriaGuidance: row.criteria_guidance,
        ratingAnchors: Object.fromEntries(RATING_KEYS.map((key) => [key, String(row.rating_anchors?.[key] ?? "")])),
        roleGuidance: row.role_guidance ?? {},
      } : base;
    }));
  }, [client, teamId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (rubricVersionId) void loadCriteria(rubricVersionId).catch((e) => setError(errText(e))); }, [rubricVersionId, loadCriteria]);

  const createRubricDraft = async () => {
    if (!client || !canManage) return;
    setBusy("rubric-create"); setError(""); setNotice("");
    const clonedCriteria = selectedRubric ? criteria.map((item) => ({...item, ratingAnchors: {...item.ratingAnchors}, roleGuidance: {...item.roleGuidance}})) : blankCriteria();
    try {
      let identity = rubricIdentity;
      if (!identity) {
        const created = await client.from("evolution_rubrics").insert({
          team_id: teamId, rubric_key: "team_performance", created_by: (await client.auth.getUser()).data.user?.id,
        }).select("*").single();
        if (created.error) throw created.error;
        identity = created.data;
        setRubricIdentity(identity);
      }
      const nextVersion = Math.max(0, ...rubricVersions.map((v) => Number(v.version_number))) + 1;
      const createdVersion = await client.from("evolution_rubric_versions").insert({
        rubric_id: identity.id, team_id: teamId, version_number: nextVersion,
        title: rubricTitle.trim(), description: rubricDescription.trim(), lifecycle_status: "draft",
        created_by: (await client.auth.getUser()).data.user?.id,
      }).select("*").single();
      if (createdVersion.error) throw createdVersion.error;
      setRubricVersions((old) => [createdVersion.data, ...old]);
      setRubricVersionId(createdVersion.data.id);
      setCriteria(clonedCriteria);
      setNotice("Draft rubric v" + nextVersion + " created. Complete every criterion and all 0–10 anchors before publishing.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const saveCriteria = async () => {
    if (!client || !selectedRubric || !canEditRubric) return;
    setBusy("rubric-save"); setError(""); setNotice("");
    try {
      const user = await client.auth.getUser();
      if (user.error || !user.data.user) throw user.error ?? new Error("Sign in again to save configuration.");
      const payload = criteria.map((c, index) => ({
        rubric_version_id: selectedRubric.id, team_id: teamId,
        dimension_key: c.dimensionKey, dimension_definition_version: c.dimensionDefinitionVersion,
        criteria_guidance: c.criteriaGuidance.trim(), rating_anchors: c.ratingAnchors,
        role_guidance: c.roleGuidance, sort_order: index + 1, created_by: user.data.user.id,
      }));
      const result = await client.from("evolution_rubric_dimension_criteria")
        .upsert(payload, { onConflict: "rubric_version_id,dimension_key" });
      if (result.error) throw result.error;
      setNotice("Draft rubric criteria saved. Published versions remain immutable.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const publishRubric = async () => {
    if (!client || !selectedRubric || !canEditRubric) return;
    const errors = validateRubricForPublishing(criteria);
    if (errors.length) { setError(errors.slice(0, 5).join(" ")); return; }
    setBusy("rubric-publish"); setError(""); setNotice("");
    try {
      const user = await client.auth.getUser();
      if (user.error || !user.data.user) throw user.error ?? new Error("Sign in again to publish configuration.");
      const criteriaPayload = criteria.map((item, index) => ({
        rubric_version_id: selectedRubric.id, team_id: teamId,
        dimension_key: item.dimensionKey, dimension_definition_version: item.dimensionDefinitionVersion,
        criteria_guidance: item.criteriaGuidance.trim(), rating_anchors: item.ratingAnchors,
        role_guidance: item.roleGuidance, sort_order: index + 1, created_by: user.data.user.id,
      }));
      const savedCriteria = await client.from("evolution_rubric_dimension_criteria")
        .upsert(criteriaPayload, { onConflict: "rubric_version_id,dimension_key" });
      if (savedCriteria.error) throw savedCriteria.error;
      const result = await client.from("evolution_rubric_versions")
        .update({ lifecycle_status: "active", effective_from: new Date().toISOString() })
        .eq("team_id", teamId).eq("id", selectedRubric.id).eq("lifecycle_status", "draft").select("*").single();
      if (result.error) throw result.error;
      setRubricVersions((old) => old.map((v) => v.id === selectedRubric.id ? result.data : v));
      setNotice("Rubric published. This version is now immutable; create a new draft for future changes.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const createWeightDraft = async () => {
    if (!client || !canManage || !selectedRubric || selectedRubric.lifecycle_status !== "active") {
      setError("Publish an active rubric before creating role weights."); return;
    }
    setBusy("weight-create"); setError(""); setNotice("");
    try {
      const nextVersion = Math.max(0, ...weightSets.filter((w) => w.rubric_version_id === selectedRubric.id && w.role_key === roleKey).map((w) => Number(w.version_number))) + 1;
      const created = await client.from("evolution_role_weight_sets").insert({
        team_id: teamId, rubric_version_id: selectedRubric.id, role_key: roleKey,
        version_number: nextVersion, lifecycle_status: "draft",
        created_by: (await client.auth.getUser()).data.user?.id,
      }).select("*").single();
      if (created.error) throw created.error;
      setWeightSets((old) => [created.data, ...old]);
      setWeightSetId(created.data.id);
      setWeightDraft({});
      setNotice("Draft role-weight set v" + nextVersion + " created. Enter basis points for each applicable dimension.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const saveWeights = async () => {
    if (!client || !selectedWeightSet || !canEditWeights) return;
    setBusy("weight-save"); setError(""); setNotice("");
    try {
      if (activeDimensions.some((d) => !String(weightDraft[d.key] ?? "").trim())) throw new Error("Enter an explicit basis-point value for every applicable dimension. Use 0 only when you intentionally want zero weight.");
      const user = await client.auth.getUser();
      if (user.error || !user.data.user) throw user.error ?? new Error("Sign in again to save configuration.");
      const payload = activeDimensions.map((d) => ({
        weight_set_id: selectedWeightSet.id, team_id: teamId,
        dimension_key: d.key, dimension_definition_version: d.definitionVersion,
        weight_basis_points: Number(weightDraft[d.key]), created_by: user.data.user.id,
      }));
      if (payload.some((row) => !Number.isInteger(row.weight_basis_points) || row.weight_basis_points < 0 || row.weight_basis_points > 10000)) {
        throw new Error("Each dimension weight must be a whole number from 0 to 10000 basis points.");
      }
      const result = await client.from("evolution_role_dimension_weights")
        .upsert(payload, { onConflict: "weight_set_id,dimension_key" });
      if (result.error) throw result.error;
      setNotice("Draft weights saved. The total must equal exactly 10000 basis points before publishing.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const publishWeights = async () => {
    if (!client || !selectedWeightSet || !canEditWeights) return;
    if (activeDimensions.some((d) => !String(weightDraft[d.key] ?? "").trim())) { setError("Enter an explicit basis-point value for every applicable dimension. Use 0 only when you intentionally want zero weight."); return; }
    const validation = validateRoleWeightConfiguration({
      roleKey, weights: activeDimensions.map((d) => ({
        dimensionKey: d.key, dimensionDefinitionVersion: d.definitionVersion,
        weightBasisPoints: Number(weightDraft[d.key]),
      })),
      rubricCriteriaVersions: Object.fromEntries(activeDimensions.map((d) => [d.key, d.definitionVersion])),
    });
    if (validation.length) { setError(validation.slice(0, 5).join(" ")); return; }
    setBusy("weight-publish"); setError(""); setNotice("");
    try {
      const user = await client.auth.getUser();
      if (user.error || !user.data.user) throw user.error ?? new Error("Sign in again to publish configuration.");
      const weightPayload = activeDimensions.map((d) => ({
        weight_set_id: selectedWeightSet.id, team_id: teamId,
        dimension_key: d.key, dimension_definition_version: d.definitionVersion,
        weight_basis_points: Number(weightDraft[d.key]), created_by: user.data.user.id,
      }));
      const savedWeights = await client.from("evolution_role_dimension_weights")
        .upsert(weightPayload, { onConflict: "weight_set_id,dimension_key" });
      if (savedWeights.error) throw savedWeights.error;
      const result = await client.from("evolution_role_weight_sets")
        .update({ lifecycle_status: "active", effective_from: new Date().toISOString(), published_by: (await client.auth.getUser()).data.user?.id })
        .eq("team_id", teamId).eq("id", selectedWeightSet.id).eq("lifecycle_status", "draft").select("*").single();
      if (result.error) throw result.error;
      setWeightSets((old) => old.map((w) => w.id === selectedWeightSet.id ? result.data : w));
      setNotice("Role-weight set published and locked. It does not alter any score by itself; evaluations bind the effective set for the historical role.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const retireActiveRubric = async () => {
    if (!client || !selectedRubric || selectedRubric.lifecycle_status !== "active" || !canManage) return;
    setBusy("rubric-retire"); setError(""); setNotice("");
    try {
      const result = await client.from("evolution_rubric_versions")
        .update({ lifecycle_status: "retired" })
        .eq("team_id", teamId).eq("id", selectedRubric.id).eq("lifecycle_status", "active").select("*").single();
      if (result.error) throw result.error;
      setRubricVersions((old) => old.map((v) => v.id === selectedRubric.id ? result.data : v));
      setNotice("Rubric retired. Historical evaluation bindings remain unchanged.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  const retireActiveWeights = async () => {
    if (!client || !selectedWeightSet || selectedWeightSet.lifecycle_status !== "active" || !canManage) return;
    setBusy("weight-retire"); setError(""); setNotice("");
    try {
      const result = await client.from("evolution_role_weight_sets")
        .update({ lifecycle_status: "retired" })
        .eq("team_id", teamId).eq("id", selectedWeightSet.id).eq("lifecycle_status", "active").select("*").single();
      if (result.error) throw result.error;
      setWeightSets((old) => old.map((w) => w.id === selectedWeightSet.id ? result.data : w));
      setNotice("Role-weight set retired. Historical bindings are preserved.");
    } catch (e) { setError(errText(e)); }
    finally { setBusy(""); }
  };

  return <section className="evolution-config-editor" aria-labelledby="evolution-config-title">
    <header className="evolution-config-head">
      <div><span className="evolution-config-eyebrow">EVOLUTION · CONFIGURATION</span><h3 id="evolution-config-title">Rubric & Role Weights</h3><p>Versioned authoring for active team owners and coaches. This configures evaluation criteria; it does not calculate or change scores.</p></div>
      <span className={canManage ? "evolution-config-access allowed" : "evolution-config-access"}>{canManage ? "AUTHORIZED EDITOR" : "READ ONLY"}</span>
    </header>
    {error && <p className="evolution-config-error" role="alert">{error}</p>}
    {notice && <p className="evolution-config-notice" role="status">{notice}</p>}
    {!canManage && <p className="evolution-config-hint">Only active team owners and coaches can create drafts, edit criteria, publish or retire configuration. Members can view published versions only.</p>}
    {loading ? <p className="evolution-config-hint">Loading configuration…</p> : <>
      <div className="evolution-config-grid">
        <section className="evolution-config-panel">
          <div className="evolution-config-panel-title"><div><span className="evolution-config-kicker">01 · VERSIONED RUBRIC</span><h4>Evaluation criteria</h4></div></div>
          {!rubricIdentity && canManage && <div className="evolution-config-create">
            <p className="evolution-config-hint">Stable team rubric key: <b>team_performance</b></p>
            <label>Rubric title<input value={rubricTitle} maxLength={120} onChange={(e) => setRubricTitle(e.target.value)}/></label>
            <label>Description<textarea value={rubricDescription} maxLength={2000} onChange={(e) => setRubricDescription(e.target.value)}/></label>
            <button type="button" disabled={!!busy || !rubricTitle.trim() || !rubricDescription.trim()} onClick={() => void createRubricDraft()}>{busy === "rubric-create" ? "Creating…" : "Create first draft"}</button>
          </div>}
          {rubricVersions.length > 0 && <>
            <label className="evolution-config-field">Rubric version<select value={rubricVersionId} onChange={(e) => {setRubricVersionId(e.target.value);setWeightSetId("");setWeightDraft({});}}>{rubricVersions.map((v) => <option key={v.id} value={v.id}>v{v.version_number} · {v.title} · {v.lifecycle_status.toUpperCase()}</option>)}</select></label>
            {selectedRubric && <div className="evolution-config-meta"><b>{selectedRubric.title}</b><span>{selectedRubric.description}</span><small>Created {new Date(selectedRubric.created_at).toLocaleString()} · {selectedRubric.lifecycle_status}</small></div>}
            {selectedRubric?.lifecycle_status !== "draft" && canManage && <button type="button" className="evolution-config-secondary" disabled={!!busy} onClick={() => void createRubricDraft()}>Create next immutable version</button>}
            {selectedRubric?.lifecycle_status === "draft" && <div className="evolution-config-criteria-list">
              {criteria.map((c) => {
                const dimension = CANONICAL_DIMENSION_REGISTRY.find((d) => d.key === c.dimensionKey)!;
                return <article className="evolution-config-criterion" key={c.dimensionKey}>
                  <div><b>{dimension.label}</b><p>{dimension.definition}</p></div>
                  <label>Criteria guidance<textarea disabled={!canEditRubric} value={c.criteriaGuidance} maxLength={2000} onChange={(e) => setCriteria((old) => old.map((x) => x.dimensionKey === c.dimensionKey ? {...x, criteriaGuidance: e.target.value} : x))}/></label>
                  <details><summary>Rating anchors · 0–10 (11 required)</summary><div className="evolution-config-anchor-grid">{RATING_KEYS.map((key) => <label key={key}>{key}<input disabled={!canEditRubric} value={c.ratingAnchors[key] ?? ""} maxLength={500} onChange={(e) => setCriteria((old) => old.map((x) => x.dimensionKey === c.dimensionKey ? {...x, ratingAnchors: {...x.ratingAnchors, [key]: e.target.value}} : x))} placeholder={"Describe rating " + key}/></label>)}</div></details>
                  <details><summary>Optional role-specific guidance</summary><div className="evolution-config-role-guidance">{dimension.applicableRoleKeys.map((role) => <label key={role}>{ROLE_LABELS[role]}<textarea disabled={!canEditRubric} value={c.roleGuidance[role] ?? ""} maxLength={1000} onChange={(e) => setCriteria((old) => old.map((x) => x.dimensionKey === c.dimensionKey ? {...x, roleGuidance: {...x.roleGuidance, [role]: e.target.value}} : x))}/></label>)}</div></details>
                </article>;
              })}
            </div>}
            {selectedRubric?.lifecycle_status === "draft" && canManage && <div className="evolution-config-actions"><button type="button" className="evolution-config-secondary" disabled={!!busy} onClick={() => void saveCriteria()}>{busy === "rubric-save" ? "Saving…" : "Save rubric draft"}</button><button type="button" disabled={!!busy} onClick={() => void publishRubric()}>{busy === "rubric-publish" ? "Publishing…" : "Publish rubric"}</button></div>}
            {selectedRubric?.lifecycle_status === "active" && canManage && <button type="button" className="evolution-config-danger" disabled={!!busy} onClick={() => void retireActiveRubric()}>Retire active rubric</button>}
          </>}
          {!rubricVersions.length && rubricIdentity && <><p className="evolution-config-hint">No versions exist yet. Create the first draft.</p>{canManage && <button type="button" disabled={!!busy} onClick={() => void createRubricDraft()}>Create first rubric draft</button>}</>}
        </section>
        <section className="evolution-config-panel">
          <span className="evolution-config-kicker">02 · ROLE-SPECIFIC WEIGHT SETS</span><h4>Role configuration</h4>
          <label className="evolution-config-field">Canonical role<select value={roleKey} onChange={(e) => {setRoleKey(e.target.value as CanonicalRoleKey);setWeightSetId("");setWeightDraft({});}}>{CANONICAL_ROLE_KEYS.map((key) => <option key={key} value={key}>{ROLE_LABELS[key]}</option>)}</select></label>
          {selectedRubric && <label className="evolution-config-field">Rubric version<select value={rubricVersionId} onChange={(e) => setRubricVersionId(e.target.value)}>{rubricVersions.map((v) => <option key={v.id} value={v.id}>v{v.version_number} · {v.lifecycle_status}</option>)}</select></label>}
          {weightSets.filter((w) => w.role_key === roleKey && w.rubric_version_id === rubricVersionId).length > 0 && <label className="evolution-config-field">Weight-set version<select value={weightSetId} onChange={async (e) => {setWeightSetId(e.target.value);const chosen=weightSets.find((w)=>w.id===e.target.value);if(chosen&&client){const q=await client.from("evolution_role_dimension_weights").select("*").eq("team_id",teamId).eq("weight_set_id",chosen.id);if(q.error)setError(errText(q.error));else setWeightDraft(Object.fromEntries((q.data??[]).map((x:Row)=>[x.dimension_key,String(x.weight_basis_points)])));}}}>{weightSets.filter((w) => w.role_key === roleKey && w.rubric_version_id === rubricVersionId).map((w) => <option key={w.id} value={w.id}>v{w.version_number} · {w.lifecycle_status.toUpperCase()}</option>)}</select></label>}
          {selectedWeightSet?.lifecycle_status === "draft" && <p className="evolution-config-hint">Draft v{selectedWeightSet.version_number} · basis points are stored as integers; no percentage-based score is calculated here.</p>}
          {!selectedWeightSet && canManage && selectedRubric?.lifecycle_status === "active" && <button type="button" disabled={!!busy} onClick={() => void createWeightDraft()}>Create role-weight draft</button>}
          {selectedWeightSet && <div className="evolution-config-weight-list">
            {activeDimensions.map((d) => <label key={d.key}>{d.label}<span className="evolution-config-weight-input"><input type="number" min="0" max="10000" step="1" disabled={!canEditWeights} value={weightDraft[d.key] ?? ""} onChange={(e) => setWeightDraft((old) => ({...old,[d.key]:e.target.value}))} placeholder="Basis points"/><small>bp</small></span></label>)}
            <div className={totalBasisPoints === 10000 ? "evolution-config-total valid" : "evolution-config-total"}><span>Total basis points</span><b>{totalBasisPoints.toLocaleString()} / 10,000</b></div>
          </div>}
          {canEditWeights && <div className="evolution-config-actions"><button type="button" className="evolution-config-secondary" disabled={!!busy} onClick={() => void saveWeights()}>{busy === "weight-save" ? "Saving…" : "Save weight draft"}</button><button type="button" disabled={!!busy || totalBasisPoints !== 10000} onClick={() => void publishWeights()}>{busy === "weight-publish" ? "Publishing…" : "Publish weight set"}</button></div>}
          {selectedWeightSet?.lifecycle_status === "active" && canManage && <button type="button" className="evolution-config-danger" disabled={!!busy} onClick={() => void retireActiveWeights()}>Retire active weight set</button>}
          {selectedRubric?.lifecycle_status !== "active" && <p className="evolution-config-hint">Role weights can only be created against a published active rubric version.</p>}
        </section>
      </div>
      <button type="button" className="evolution-config-refresh" disabled={!!busy} onClick={() => void load()}>Refresh configuration</button>
    </>}
  </section>;
}
