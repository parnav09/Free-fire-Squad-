import characterProfiles from "./characterProfiles.json";

type CharacterSource = { label: string; url?: string };
type CharacterProfile = { id: string; name: string; image: string; artworkMode?: string; source?: CharacterSource[] };

export type StratMeetCharacterAsset = {
  id: string;
  label: string;
  imageUrl: string;
  sourceLabel: string;
  sourceUrl?: string;
  sourceKind: "character-catalogue" | "community-reference";
  cropMode: "left-top" | "center-top" | "split-left" | "split-right";
};

const rawCharacters = characterProfiles as CharacterProfile[];

// The existing Character Database remains the canonical source and is not modified.
// Nulla and Primis share one combined community reference image in the catalogue;
// crop the two separately labelled character panels for their board portraits.
const portraitOverrides: Record<string, { imageUrl: string; sourceLabel: string; sourceUrl: string; cropMode: "split-left" | "split-right" }> = {
  nulla: {
    imageUrl: "https://www.freefiremania.com.br/prints/nulla-e-primis-free-fire-garena-altera-o-nome-dos-personagens-adam-e-eve.jpg",
    sourceLabel: "Free Fire Mania · Nulla / Primis character selection reference",
    sourceUrl: "https://www.freefiremania.com.br/noticia/nulla-e-primis-free-fire-garena-altera-o-nome-dos-personagens-adam-e-eve.html",
    cropMode: "split-left",
  },
  primis: {
    imageUrl: "https://www.freefiremania.com.br/prints/nulla-e-primis-free-fire-garena-altera-o-nome-dos-personagens-adam-e-eve.jpg",
    sourceLabel: "Free Fire Mania · Nulla / Primis character selection reference",
    sourceUrl: "https://www.freefiremania.com.br/noticia/nulla-e-primis-free-fire-garena-altera-o-nome-dos-personagens-adam-e-eve.html",
    cropMode: "split-right",
  },
};

export const STRAT_MEET_CHARACTER_PORTRAITS: StratMeetCharacterAsset[] = rawCharacters
  .filter((profile) => Boolean(profile.id && profile.name && profile.image))
  .map((profile) => {
    const override = portraitOverrides[profile.id];
    const source = profile.source?.find((entry) => Boolean(entry.url)) ?? profile.source?.[0];
    return {
      id: profile.id,
      label: profile.name,
      imageUrl: override?.imageUrl ?? profile.image,
      sourceLabel: override?.sourceLabel ?? (source?.label ? `Character Database · ${source.label}` : "Existing Character Database artwork"),
      sourceUrl: override?.sourceUrl ?? source?.url ?? profile.image,
      sourceKind: override ? "community-reference" as const : "character-catalogue" as const,
      // The source catalogue images are centered character cutouts/full-body renders.
      // Keep the crop anchored to the horizontal center and upper face region.
      cropMode: override?.cropMode ?? ("center-top" as const),
    };
  })
  .sort((a, b) => a.label.localeCompare(b.label));

export const STRAT_MEET_TRUSTED_ASSET_SOURCES = [
  { label: "Garena Free Fire — official character catalogue", url: "https://ff.garena.com/en/chars/" },
  { label: "Free Fire Center — official creator asset library", url: "https://creators.sea.ff.garena.com/en/models" },
  { label: "Garena Free Fire — official brand assets", url: "https://ff.garena.com/en/brand/" },
] as const;

export type StratMeetMarkerDefinition = {
  id: string; label: string; symbol: string; description: string; fill: string; stroke: string;
  sourceLabel: string; sourceUrl?: string; artwork: "squad-os-vector"; category: "object" | "tactical";
};

// Original Squad OS vector symbols mapped to Garena-documented map/quick-mark concepts.
// These are not represented as extracted official Garena artwork.
export const STRAT_MEET_GARENA_CONCEPT_REFERENCE_MARKERS: StratMeetMarkerDefinition[] = [
  { id: "start", label: "Start", symbol: "S", description: "Squad starting point", fill: "#163c32", stroke: "#6be0a8", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "checkpoint", label: "Checkpoint", symbol: "C", description: "Route checkpoint", fill: "#18384a", stroke: "#72d8ee", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "destination", label: "Destination", symbol: "D", description: "Planned destination", fill: "#45351a", stroke: "#f4c66d", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "objective", label: "Objective", symbol: "O", description: "Team objective reference", fill: "#42243e", stroke: "#ed91d7", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "numbered", label: "Numbered", symbol: "1", description: "Numbered team callout", fill: "#26364e", stroke: "#9db9f5", sourceLabel: "Garena — teammate number and color recognition", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "regroup", label: "Regroup", symbol: "R", description: "Team regroup point", fill: "#203b31", stroke: "#80dfad", sourceLabel: "Garena — Quick-chat and map marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "tactical" },
  { id: "group-up", label: "Group Up", symbol: "G", description: "Officially documented team regroup quick-message concept", fill: "#203b31", stroke: "#80dfad", sourceLabel: "Garena OB53 — Quick Messages Update", sourceUrl: "https://ff.garena.com/en/article/1640/", artwork: "squad-os-vector", category: "tactical" },
  { id: "airdrop", label: "Airdrop", symbol: "A", description: "Airdrop map-reference marker", fill: "#49351d", stroke: "#f3c36b", sourceLabel: "Garena OB55 — Full Map resource indicators", sourceUrl: "https://ff.garena.com/en/article/1712/", artwork: "squad-os-vector", category: "object" },
  { id: "revival-point", label: "Revival Point", symbol: "↻", description: "Revival Point map-reference marker", fill: "#193c42", stroke: "#70d8ed", sourceLabel: "Garena — Full Map interactive-point indicators", sourceUrl: "https://ff.garena.com/en/article/1306/", artwork: "squad-os-vector", category: "object" },
  { id: "vending-machine", label: "Vending Machine", symbol: "V", description: "Vending Machine map-reference marker", fill: "#23364a", stroke: "#8dbaf4", sourceLabel: "Garena — Full Map resource indicators", sourceUrl: "https://ff.garena.com/en/article/1756/", artwork: "squad-os-vector", category: "object" },
  { id: "arsenal", label: "Arsenal", symbol: "Ar", description: "Arsenal map-reference marker", fill: "#3d2b47", stroke: "#d39ce9", sourceLabel: "Garena — Full Map resource indicators", sourceUrl: "https://ff.garena.com/en/article/1756/", artwork: "squad-os-vector", category: "object" },
  { id: "loot-radar", label: "Loot Radar", symbol: "L", description: "Loot Radar map-reference callout", fill: "#1d3b35", stroke: "#83d9b4", sourceLabel: "Garena — Loot Radar and minimap marking", sourceUrl: "https://ff.garena.com/en/article/968/", artwork: "squad-os-vector", category: "object" },



  { id: "custom", label: "Custom", symbol: "+", description: "Custom team-defined marker", fill: "#303745", stroke: "#c5d2e7", sourceLabel: "Squad OS original vector", artwork: "squad-os-vector", category: "tactical" },
];

export const STRAT_MEET_OBJECT_MARKERS: StratMeetMarkerDefinition[] = [
  { id: "safe-zone", label: "Safe zone", symbol: "Z", description: "Safe-zone reference", fill: "#1b3b38", stroke: "#64dfc0", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
  { id: "vehicle", label: "Vehicle", symbol: "V", description: "Vehicle location reference", fill: "#23364a", stroke: "#8dbaf4", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
  { id: "observation", label: "Observation", symbol: "O", description: "Observation point", fill: "#29364a", stroke: "#a7c5f4", sourceLabel: "Garena — official map/minimap updates", sourceUrl: "https://ff.garena.com/en/article/1385/", artwork: "squad-os-vector", category: "object" },
];

