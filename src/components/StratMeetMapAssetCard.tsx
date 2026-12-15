import { useEffect, useRef, useState } from "react";
import type { StratMeetMap } from "../data/stratMeetMaps";
import { getStratMeetMapAssetKey, getStratMeetMapSourceLabel, STRAT_MEET_MAP_ASSET_RETRIES, type StratMeetMapAssetState } from "../lib/strat-meet/map-assets";

type Props = { map: StratMeetMap };

export default function StratMeetMapAssetCard({map}:Props) {
  const assetKey = getStratMeetMapAssetKey(map);
  const [attempt,setAttempt] = useState(0);
  const [state,setState] = useState<StratMeetMapAssetState>("loading");
  const retryTimer = useRef<number | null>(null);
  const activeAssetKey = useRef(assetKey);
  activeAssetKey.current = assetKey;
  useEffect(()=>{setAttempt(0);setState("loading");return ()=>{if(retryTimer.current!==null)window.clearTimeout(retryTimer.current);};},[assetKey]);
  const onError = () => {
    if (attempt < STRAT_MEET_MAP_ASSET_RETRIES) {
      setState("retrying");
      if(retryTimer.current!==null)window.clearTimeout(retryTimer.current);
      const failedKey=assetKey;
      retryTimer.current=window.setTimeout(()=>{if(activeAssetKey.current!==failedKey)return;setAttempt(value=>value+1);setState("loading");retryTimer.current=null;},250*(attempt+1));
    } else setState("failed");
  };
  return <span className={"strat-map-asset-card"+(state==="failed"?" is-failed":"")} data-asset-state={state} data-asset-key={assetKey}>
    {state!=="loaded"&&<span className="strat-map-asset-fallback" aria-hidden="true"><span>{map.name.slice(0,2).toUpperCase()}</span><small>{state==="failed"?"Preview unavailable":"Loading map"}</small></span>}
    {state!=="failed"&&<img key={assetKey+":"+attempt} src={map.src} alt={map.name+" full map"} loading="lazy" decoding="async" draggable={false} onLoad={()=>setState("loaded")} onError={onError} />}
    <span className="strat-map-asset-resolution">{getStratMeetMapSourceLabel(map)}</span>
  </span>;
}
