import type { StratMeetMap } from "../../data/stratMeetMaps";

export type StratMeetMapAssetState = "idle" | "loading" | "loaded" | "retrying" | "failed";

export const STRAT_MEET_MAP_ASSET_RETRIES = 2;
export const STRAT_MEET_MAP_ZOOM_LIMIT = 4;

export function getStratMeetMapAssetKey(map: Pick<StratMeetMap,"id"|"src">): string {
  return `${map.id}:${map.src}`;
}

export function getStratMeetMapSourceLabel(map: Pick<StratMeetMap,"width"|"height"|"format">): string {
  return `${map.width} × ${map.height} · ${map.format}`;
}

/** Limit zoom to the detail actually present in the original source image.
 * A small 1024px map must not be presented as if it had the detail of Solara's 4096px source.
 */
export function getStratMeetMapMaxZoom(
  map: Pick<StratMeetMap,"width"|"height">,
  renderedWidthCssPx: number,
  absoluteLimit = STRAT_MEET_MAP_ZOOM_LIMIT,
): number {
  const width = Number.isFinite(renderedWidthCssPx) && renderedWidthCssPx > 0 ? renderedWidthCssPx : 760;
  const sourceWidth = Number.isFinite(map.width) && map.width > 0 ? map.width : width;
  const sourceHeight = Number.isFinite(map.height) && map.height > 0 ? map.height : sourceWidth;
  const sourceScale = Math.min(sourceWidth, sourceHeight) / width;
  return Math.max(1, Math.min(absoluteLimit, sourceScale));
}

export function validateStratMeetMapRegistry(maps: readonly StratMeetMap[]): string[] {
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const map of maps) {
    if (!map.id || ids.has(map.id)) issues.push(`duplicate-or-empty-id:${map.id}`);
    ids.add(map.id);
    if (!map.name.trim()) issues.push(`missing-name:${map.id}`);
    if (!map.src.startsWith("/") && !map.src.startsWith("https://")) issues.push(`unsafe-source:${map.id}`);
    if (!Number.isInteger(map.width) || map.width <= 0 || !Number.isInteger(map.height) || map.height <= 0) issues.push(`invalid-dimensions:${map.id}`);
    if (!Number.isFinite(map.bytes) || map.bytes <= 0) issues.push(`invalid-size:${map.id}`);
    if (!/^[a-f0-9]{64}$/i.test(map.sha256)) issues.push(`invalid-sha256:${map.id}`);
  }
  return issues;
}
