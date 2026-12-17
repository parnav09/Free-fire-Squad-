import { useState } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import { getStratMeetMapAssetKey, type StratMeetMapAssetState } from "../lib/strat-meet/map-assets";

type Props = { map: StratMeetMap };

export default function StratMeetMapAssetCard({map}:Props) {
  const assetKey = getStratMeetMapAssetKey(map);
  const [state,setState] = useState<StratMeetMapAssetState>("loading");
  return <span className="strat-map-asset-card" data-asset-state={state} data-asset-key={assetKey}>
    <span className="strat-map-asset-black" aria-hidden="true" />
    {state!=="failed"&&<img key={assetKey} src={map.src} alt={map.name+" full map"} loading="lazy" decoding="async" draggable={false} onLoad={()=>setState("loaded")} onError={()=>setState("failed")} />}
  </span>;
}
