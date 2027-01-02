export type StratMeetMap = {
  id: string; name: string; src: string; optimizedSrc: string; width: number; height: number;
  format: "JPEG" | "PNG"; bytes: number; assetType: "original";
};

/** Uploaded source files in the exact Full Map display order. */
export const STRAT_MEET_MAPS: StratMeetMap[] = [
  { id: "bermuda", name: "Bermuda", src: "/maps/full-map/Bermuda%20.png", optimizedSrc: "/maps/optimized/Bermuda%20.webp", width: 2560, height: 2560, format: "JPEG", bytes: 1977507, assetType: "original" },
  { id: "purgatory", name: "Purgatory", src: "/maps/full-map/Purgatory.png", optimizedSrc: "/maps/optimized/Purgatory.webp", width: 2560, height: 2560, format: "JPEG", bytes: 1423886, assetType: "original" },
  { id: "kalahari", name: "Kalahari", src: "/maps/full-map/Kalahari.png", optimizedSrc: "/maps/optimized/Kalahari.webp", width: 3072, height: 3072, format: "JPEG", bytes: 3716978, assetType: "original" },
  { id: "nexterra", name: "NexTerra", src: "/maps/full-map/NexTerra.png", optimizedSrc: "/maps/optimized/NexTerra.webp", width: 3072, height: 3072, format: "JPEG", bytes: 4838398, assetType: "original" },
  { id: "solara", name: "Solara", src: "/maps/full-map/Solara.png", optimizedSrc: "/maps/optimized/Solara.webp", width: 2048, height: 2048, format: "PNG", bytes: 7802347, assetType: "original" },
  { id: "alpine", name: "Alpine", src: "/maps/full-map/Alpine.png", optimizedSrc: "/maps/optimized/Alpine.webp", width: 3072, height: 3072, format: "JPEG", bytes: 4217085, assetType: "original" },
  { id: "bermuda-remastered", name: "Bermuda Remastered", src: "/maps/full-map/Bermuda%20Remastered.png", optimizedSrc: "/maps/optimized/Bermuda%20Remastered.webp", width: 3072, height: 3072, format: "JPEG", bytes: 4499185, assetType: "original" },
];
