import { useState } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import { getStratMeetMapAssetKey, getStratMeetMapSourceLabel, type StratMeetMapAssetState } from "../lib/strat-meet/map-assets";

type Props = { map: StratMeetMap };

export default function StratMeetMapAssetCard({map}:Props) {
  const assetKey = getStratMeetMapAssetKey(map);
  const [attempt,setAttempt] = useState(0);
  const [state,setState] = useState<StratMeetMapAssetState>("loading");
  const onError = () => setState("failed");
  return <span className={"strat-map-asset-card"+(state==="failed"?" is-failed":"")} data-asset-state={state} data-asset-key={assetKey}>
    {state!=="loaded"&&<span className="strat-map-asset-fallback" aria-hidden="true"><span>{map.name.slice(0,2).toUpperCase()}</span><small>{state==="failed"?"Preview unavailable":"Loading map"}</small></span>}
    {state!=="failed"&&<img key={assetKey+":"+attempt} src={map.src} alt={map.name+" full map"} loading="lazy" decoding="async" draggable={false} onLoad={()=>setState("loaded")} onError={onError} />}
    <span className="strat-map-asset-resolution">{getStratMeetMapSourceLabel(map)}</span>
  </span>;
}
