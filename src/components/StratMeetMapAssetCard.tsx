import { useState } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import { getStratMeetMapAssetKey, type StratMeetMapAssetState } from "../lib/strat-meet/map-assets";

type Props = { map: StratMeetMap };

export default function StratMeetMapAssetCard({map}:Props) {
  const assetKey = getStratMeetMapAssetKey(map);
  const [state,setState] = useState<StratMeetMapAssetState>("loading");
  const [attempt,setAttempt] = useState(0);
  return <span className="strat-map-asset-card" data-asset-state={state} data-asset-key={assetKey}>
    <span className="strat-map-asset-black" aria-hidden="true" />
    {state!=="failed"&&<img key={assetKey+"-"+attempt} src={map.src} alt={map.name+" full map"} loading="lazy" decoding="async" draggable={false} onLoad={()=>setState("loaded")} onError={()=>setState("failed")} />}
    {state==="failed"&&<span className="strat-map-card-error" role="status"><strong>{map.name}</strong><small>Map preview unavailable</small><button type="button" onClick={event=>{event.stopPropagation();setState("loading");setAttempt(value=>value+1);}}>Retry</button></span>}
  </span>;
}
