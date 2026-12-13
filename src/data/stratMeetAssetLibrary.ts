import characterProfiles from "./characterProfiles.json";

type CharacterSource = { label: string; url: string };
type CharacterProfile = { id: string; name: string; image: string; source?: CharacterSource[] };

export type StratMeetCharacterAsset = {
  id: string; label: string; imageUrl: string; sourceLabel: string; sourceUrl: string;
  sourceStatus: "garena-official";
};

const TRUSTED_HOSTS = new Set(["ff.garena.com", "creators.sea.ff.garena.com", "dl.dir.freefiremobile.com"]);

export function isTrustedFreeFireAssetUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === "https:" && TRUSTED_HOSTS.has(url.hostname); }
  catch { return false; }
}

export const STRAT_MEET_TRUSTED_ASSET_SOURCES = [
  { label: "Garena Free Fire — official character catalogue", url: "https://ff.garena.com/en/chars/", host: "ff.garena.com" },
  { label: "Free Fire Center — official creator asset library", url: "https://creators.sea.ff.garena.com/en/models", host: "creators.sea.ff.garena.com" },
  { label: "Garena Free Fire — official brand assets", url: "https://ff.garena.com/en/brand/", host: "ff.garena.com" },
] as const;

const rawCharacters = characterProfiles as CharacterProfile[];
export const STRAT_MEET_VERIFIED_CHARACTERS: StratMeetCharacterAsset[] = rawCharacters.flatMap((profile) => {
  const source = profile.source?.find((entry) => isTrustedFreeFireAssetUrl(entry.url));
  if (!profile.id || !profile.name || !isTrustedFreeFireAssetUrl(profile.image) || !source) return [];
  return [{ id: profile.id, label: profile.name, imageUrl: profile.image, sourceLabel: source.label, sourceUrl: source.url, sourceStatus: "garena-official" as const }];
}).sort((a, b) => a.label.localeCompare(b.label));

export type StratMeetMarkerDefinition = {
  id: string; label: string; symbol: string; description: string; fill: string; stroke: string;
  sourceLabel: string; sourceUrl: string; artwork: "squad-os-vector"; category: "object" | "tactical";
};

// Original Squad OS vector symbols mapped to Garena-documented map/quick-mark concepts.
// These are not represented as extracted official Garena artwork.
export const STRAT_MEET_OFFICIAL_REFERENCE_MARKERS: StratMeetMarkerDefinition[] = [
  { id: "start", label: "Start", symbol: "S", description: "Squad starting point", fill: "#163c32", stroke: "#6be0a8", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "checkpoint", label: "Checkpoint", symbol: "C", description: "Route checkpoint", fill: "#18384a", stroke: "#72d8ee", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "destination", label: "Destination", symbol: "D", description: "Planned destination", fill: "#45351a", stroke: "#f4c66d", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "objective", label: "Objective", symbol: "O", description: "Team objective reference", fill: "#42243e", stroke: "#ed91d7", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "numbered", label: "Numbered", symbol: "1", description: "Numbered team callout", fill: "#26364e", stroke: "#9db9f5", sourceLabel: "Garena — teammate number and color recognition", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "regroup", label: "Regroup", symbol: "R", description: "Team regroup point", fill: "#203b31", stroke: "#80dfad", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },



  { id: "custom", label: "Custom", symbol: "+", description: "Custom team-defined marker", fill: "#303745", stroke: "#c5d2e7", sourceLabel: "Squad OS custom marker", sourceUrl: "https://ff.garena.com/en/brand/", artwork: "squad-os-vector", category: "tactical" },
];

export const STRAT_MEET_OBJECT_MARKERS: StratMeetMarkerDefinition[] = [
  { id: "safe-zone", label: "Safe zone", symbol: "Z", description: "Safe-zone reference", fill: "#1b3b38", stroke: "#64dfc0", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
  { id: "vehicle", label: "Vehicle", symbol: "V", description: "Vehicle location reference", fill: "#23364a", stroke: "#8dbaf4", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
  { id: "observation", label: "Observation", symbol: "O", description: "Observation point", fill: "#29364a", stroke: "#a7c5f4", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
];

export const STRAT_MEET_UNVERIFIED_CHARACTER_COUNT = rawCharacters.length - STRAT_MEET_VERIFIED_CHARACTERS.length;
