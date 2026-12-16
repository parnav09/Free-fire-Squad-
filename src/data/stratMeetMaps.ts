export type StratMeetMap = {
  id: string;
  name: string;
  src: string;
  width: number;
  height: number;
  format: "JPEG" | "PNG";
  bytes: number;
  sha256: string;
  assetType: "original";
};

/**
 * Deliberately empty while Strat Meet is being rebuilt.
 * New map assets and their verified metadata will be added with the replacement implementation.
 */
export const STRAT_MEET_MAPS: StratMeetMap[] = [];
