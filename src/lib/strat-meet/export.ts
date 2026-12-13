export type ExportPoint = { x:number; y:number };
export type ExportObject = {
  id:string; kind:"pin"|"player"|"text"|"route"|"draw"|"shape"|"zone"|"marker"|"image"; x:number; y:number; label?:string; pinType?:"PLAN"|"HOLD"|"DANGER"; assetUrl?:string; assetCategory?:"character"|"object"|"tactical"; assetCropMode?:"left-top"|"center-top"|"split-left"|"split-right"; playerId?:string; labelVisible?:boolean; layer?:string; groupId?:string; regionLabel?:string;
  points?:ExportPoint[]; width?:number; size?:number; fontSize?:number; imageWidth?:number; imageHeight?:number; visible?:boolean; rotation?:number; color?:string; fill?:string; opacity?:number; dash?:string; arrowhead?:boolean; direction?:"forward"|"reverse"|"both"|"none"; variant?:string; shape?:string; segmentStyles?:Array<{color?:string;width?:number;dash?:string;opacity?:number;direction?:"forward"|"reverse"|"both"|"none"}>;
};
export type ExportBounds = { left:number; top:number; right:number; bottom:number };
export type TacticalExportRegion = { id:string; label:string; objectIds:string[]; bounds:ExportBounds; regionNumber?:number; routeContinuationCount?:number; routeIds?:string[]; routeContinuationPoints?:Array<{x:number;y:number;angle:number}> };
export type StratMeetExportLayerSnapshot = {
  implemented:boolean; visible:boolean; mapId?:string; dataAvailable?:boolean; exportSupported?:boolean; objects:ExportObject[];
  /** "tactical-objects" uses the shared native annotation renderer after snapshot capture. */
  renderer?:"tactical-objects";
  render?:(context:CanvasRenderingContext2D,canvas:HTMLCanvasElement,objects:ExportObject[])=>void;
};
export type StratMeetExportLayerAdapter = {
  id:string; label:string; getSnapshot:()=>StratMeetExportLayerSnapshot;
};
const exportLayerAdapters=new Map<string,StratMeetExportLayerAdapter>();
const isStratMeetCanvasSource=(source:HTMLImageElement|HTMLCanvasElement):source is HTMLCanvasElement=>
  typeof HTMLCanvasElement!=="undefined"&&source instanceof HTMLCanvasElement;
const isStratMeetBaseMapSourceReady=(source:HTMLImageElement|HTMLCanvasElement|null):boolean=>{
  if(!source)return false;
  if(isStratMeetCanvasSource(source))return source.width>0&&source.height>0;
  const image=source as HTMLImageElement;
  return image.complete===true&&image.naturalWidth>0&&image.naturalHeight>0;
};
/**
 * Feature modules register only implemented map layers. Snapshots are read at
 * export time; the renderer receives the filtered visible objects and must draw
 * only those objects in normalized map coordinates.
 */
export function registerStratMeetExportLayer(adapter:StratMeetExportLayerAdapter):()=>void {
  if(!adapter.id.trim()||typeof adapter.getSnapshot!=="function")throw new Error("A valid Strat Meet export layer adapter is required.");
  exportLayerAdapters.set(adapter.id,adapter);
  return ()=>{if(exportLayerAdapters.get(adapter.id)===adapter)exportLayerAdapters.delete(adapter.id);};
}
export type StratMeetExportLayerIssue = { id:string; label:string; reason:string };
export function createStratMeetBuiltinExportLayerAdapters(
  mapId:string|undefined,
  source:HTMLImageElement|HTMLCanvasElement|null,
  annotations:ExportObject[],
  legend:Array<{id:string;label:string;color:string;symbol:string;visible:boolean;includeInExport:boolean;order:number}>=[]
):StratMeetExportLayerAdapter[] {
  const visibleLegend=legend.filter(item=>item.visible&&item.includeInExport).sort((a,b)=>a.order-b.order);
  return [
    {
      id:"base-map",
      label:"Base Map",
      getSnapshot:()=>({
        implemented:true,visible:true,mapId,dataAvailable:isStratMeetBaseMapSourceReady(source),
        exportSupported:true,objects:[],
        render:(context,canvas)=>{if(!source||!isStratMeetBaseMapSourceReady(source))throw new Error("The selected base map is not ready for export.");context.drawImage(source,0,0,canvas.width,canvas.height);}
      })
    },
    {
      id:"tactical-annotations",
      label:"Tactical Annotations",
      getSnapshot:()=>({
        implemented:true,visible:true,mapId,dataAvailable:true,exportSupported:true,renderer:"tactical-objects",
        objects:annotations.filter(item=>item.visible!==false)
      })
    },
    {
      id:"tactical-legend",
      label:"Tactical Legend",
      getSnapshot:()=>({
        implemented:true,visible:visibleLegend.length>0,mapId,dataAvailable:true,exportSupported:true,objects:[],
        render:(context,canvas)=>{
          if(!visibleLegend.length)return;
          const scale=canvas.width/1000;
          const fontSize=Math.max(12,13*scale),rowHeight=Math.max(22,24*scale),padding=Math.max(9,11*scale),swatch=Math.max(10,12*scale);
          context.save();context.font="700 "+fontSize+"px Arial, sans-serif";
          const labelWidths=visibleLegend.map(item=>context.measureText(item.label.slice(0,40)).width);
          const panelWidth=Math.min(canvas.width*.48,Math.max(150*scale,...labelWidths.map(width=>width+swatch+padding*3)));
          const panelHeight=padding*2+rowHeight*visibleLegend.length;
          const panelX=padding,panelY=canvas.height-panelHeight-padding;
          context.fillStyle="rgba(5,10,18,.88)";context.strokeStyle="rgba(114,216,238,.42)";context.lineWidth=Math.max(1,scale);
          context.beginPath();context.roundRect(panelX,panelY,panelWidth,panelHeight,Math.max(7,9*scale));context.fill();context.stroke();
          visibleLegend.forEach((item,index)=>{
            const cy=panelY+padding+rowHeight*index+rowHeight/2;
            context.save();context.fillStyle=item.color;context.strokeStyle=item.color;context.lineWidth=Math.max(2,2*scale);
            if(item.symbol==="zone"){context.globalAlpha=.28;context.fillRect(panelX+padding,cy-swatch/2,swatch*1.6,swatch);context.globalAlpha=1;context.strokeRect(panelX+padding,cy-swatch/2,swatch*1.6,swatch);}
            else if(item.symbol==="square")context.fillRect(panelX+padding,cy-swatch/2,swatch,swatch);
            else if(item.symbol==="triangle"){context.beginPath();context.moveTo(panelX+padding+swatch/2,cy-swatch/2);context.lineTo(panelX+padding+swatch,cy+swatch/2);context.lineTo(panelX+padding,cy+swatch/2);context.closePath();context.fill();}
            else if(item.symbol==="arrow"||item.symbol==="dashed-arrow"){context.setLineDash(item.symbol==="dashed-arrow"?[5*scale,3*scale]:[]);context.beginPath();context.moveTo(panelX+padding,cy);context.lineTo(panelX+padding+swatch*1.6,cy);context.stroke();context.setLineDash([]);context.beginPath();context.moveTo(panelX+padding+swatch*1.6,cy);context.lineTo(panelX+padding+swatch*1.1,cy-swatch*.45);context.lineTo(panelX+padding+swatch*1.1,cy+swatch*.45);context.closePath();context.fill();}
            else{context.beginPath();context.arc(panelX+padding+swatch/2,cy,swatch/2,0,Math.PI*2);context.fill();}
            context.restore();
            context.fillStyle="#e8f3ff";context.fillText(item.label.slice(0,40),panelX+padding+swatch*2.1,cy+fontSize*.34,Math.max(20,panelWidth-padding*3-swatch*2));
          });
          context.restore();
        }
      })
    }
  ];
}

export function inspectStratMeetExportLayers(mapId?:string,additionalAdapters:StratMeetExportLayerAdapter[]=[]):{
  layers:Array<StratMeetExportLayerAdapter&StratMeetExportLayerSnapshot>;
  issues:StratMeetExportLayerIssue[];
} {
  const layers:Array<StratMeetExportLayerAdapter&StratMeetExportLayerSnapshot>=[];
  const issues:StratMeetExportLayerIssue[]=[];
  const adapters=new Map(exportLayerAdapters);
  for(const adapter of additionalAdapters)adapters.set(adapter.id,adapter);
  for(const adapter of adapters.values()){
    let snapshot:StratMeetExportLayerSnapshot;
    try{snapshot=adapter.getSnapshot();}
    catch{issues.push({id:adapter.id,label:adapter.label,reason:"The map layer could not provide a stable export snapshot."});continue;}
    if(!snapshot.implemented||!snapshot.visible)continue;
    if(snapshot.mapId&&mapId&&snapshot.mapId!==mapId)continue;
    if(snapshot.dataAvailable===false||!Array.isArray(snapshot.objects)){
      issues.push({id:adapter.id,label:adapter.label,reason:"This visible map feature has no available map data for the selected map."});continue;
    }
    if(snapshot.exportSupported===false){
      issues.push({id:adapter.id,label:adapter.label,reason:"This visible map feature has not implemented the export rendering contract."});continue;
    }
    if(typeof snapshot.render!=="function"&&snapshot.renderer!=="tactical-objects"){
      issues.push({id:adapter.id,label:adapter.label,reason:"This visible map feature has no compatible export renderer."});
      continue;
    }
    const objects=snapshot.objects.filter(item=>item.visible!==false);
    layers.push({...adapter,...snapshot,objects});
  }
  return {layers,issues};
}
export function getStratMeetExportLayerSnapshots(mapId?:string,additionalAdapters:StratMeetExportLayerAdapter[]=[]):Array<StratMeetExportLayerAdapter&StratMeetExportLayerSnapshot> {
  return inspectStratMeetExportLayers(mapId,additionalAdapters).layers;
}

export type StratMeetExportLayerSnapshotRecord = {
  id:string;label:string;implemented:boolean;visible:boolean;mapId?:string;dataAvailable?:boolean;
  exportSupported?:boolean;renderer?:"tactical-objects";objects:ExportObject[];
};

/** Rebinds persisted object snapshots to the registered renderer without rereading live layer data. */
export function createStratMeetExportSnapshotAdapters(
  snapshots:StratMeetExportLayerSnapshotRecord[]
):StratMeetExportLayerAdapter[] {
  return snapshots.filter(snapshot=>!["base-map","tactical-annotations","tactical-legend"].includes(snapshot.id)).map(snapshot=>{
    const registered=exportLayerAdapters.get(snapshot.id);
    let render:StratMeetExportLayerSnapshot["render"];
    if(registered){
      try{render=registered.getSnapshot().render;}catch{render=undefined;}
    }
    return {
      id:snapshot.id,label:snapshot.label,
      getSnapshot:()=>({
        implemented:snapshot.implemented,visible:snapshot.visible,mapId:snapshot.mapId,
        dataAvailable:snapshot.dataAvailable,exportSupported:snapshot.exportSupported,
        renderer:snapshot.renderer,objects:snapshot.objects,render
      })
    };
  });
}

const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
const overlaps=(a:ExportBounds,b:ExportBounds)=>a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top;
const boundsGap=(a:ExportBounds,b:ExportBounds)=>{
  const dx=Math.max(0,a.left-b.right,b.left-a.right);
  const dy=Math.max(0,a.top-b.bottom,b.top-a.bottom);
  return Math.hypot(dx,dy);
};
const segmentIntersectsBounds=(a:ExportPoint,b:ExportPoint,bounds:ExportBounds)=>{
  const dx=b.x-a.x,dy=b.y-a.y;
  let low=0,high=1;
  for(const [p,q] of [[-dx,a.x-bounds.left],[dx,bounds.right-a.x],[-dy,a.y-bounds.top],[dy,bounds.bottom-a.y]] as const){
    if(Math.abs(p)<1e-10){if(q<0)return false;continue;}
    const ratio=q/p;
    if(p<0){if(ratio>high)return false;low=Math.max(low,ratio);}
    else{if(ratio<low)return false;high=Math.min(high,ratio);}
  }
  return low<=high;
};
const pathIntersectsBounds=(item:ExportObject,bounds:ExportBounds)=>{
  const points=[{x:item.x,y:item.y},...(item.points??[])];
  return points.some(point=>point.x>=bounds.left&&point.x<=bounds.right&&point.y>=bounds.top&&point.y<=bounds.bottom)
    ||points.slice(1).some((point,index)=>segmentIntersectsBounds(points[index],point,bounds));
};
const getPathBoundaryIntersections=(item:ExportObject,bounds:ExportBounds)=>{
  const points=[{x:item.x,y:item.y},...(item.points??[])];
  const found:Array<{x:number;y:number;angle:number}>=[];
  for(let index=1;index<points.length;index++){
    const start=points[index-1],end=points[index],dx=end.x-start.x,dy=end.y-start.y;
    const candidates:Array<{t:number;x:number;y:number}>=[];
    if(Math.abs(dx)>1e-9){
      for(const x of [bounds.left,bounds.right]){
        const t=(x-start.x)/dx,y=start.y+t*dy;
        if(t>=0&&t<=1&&y>=bounds.top-.001&&y<=bounds.bottom+.001)candidates.push({t,x,y});
      }
    }
    if(Math.abs(dy)>1e-9){
      for(const y of [bounds.top,bounds.bottom]){
        const t=(y-start.y)/dy,x=start.x+t*dx;
        if(t>=0&&t<=1&&x>=bounds.left-.001&&x<=bounds.right+.001)candidates.push({t,x,y});
      }
    }
    const startInside=start.x>=bounds.left&&start.x<=bounds.right&&start.y>=bounds.top&&start.y<=bounds.bottom;
    const endInside=end.x>=bounds.left&&end.x<=bounds.right&&end.y>=bounds.top&&end.y<=bounds.bottom;
    if(startInside!==endInside||candidates.length>0){
      for(const candidate of candidates){
        if(!found.some(point=>Math.hypot(point.x-candidate.x,point.y-candidate.y)<.002)){
          found.push({x:candidate.x,y:candidate.y,angle:Math.atan2(dy,dx)});
        }
      }
    }
  }
  return found;
};

export function getStratMeetExportObjectBounds(item:ExportObject):ExportBounds {
  if(item.kind==="marker"&&item.assetCategory==="character"){
    const halfX=.056*Math.max(.1,item.imageWidth??1)*Math.max(.1,item.size??1);
    const halfY=.056*Math.max(.1,item.imageHeight??1)*Math.max(.1,item.size??1);
    return {left:item.x-halfX,top:item.y-halfY,right:item.x+halfX,bottom:item.y+halfY};
  }
  if(item.kind==="text"){
    const labelWidth=Math.min(.32,Math.max(.035,(item.label?.length??8)*.0085*Math.max(.6,(item.fontSize??14)/14)));
    const left=item.x+.014,top=item.y-.045,width=labelWidth,height=.055;
    const centerX=left+width/2,centerY=top+height/2,radians=(item.rotation??0)*Math.PI/180;
    const rotatedX=Math.abs(Math.cos(radians))*width/2+Math.abs(Math.sin(radians))*height/2;
    const rotatedY=Math.abs(Math.sin(radians))*width/2+Math.abs(Math.cos(radians))*height/2;
    return {left:centerX-rotatedX,top:centerY-rotatedY,right:centerX+rotatedX,bottom:centerY+rotatedY};
  }
  if(["marker","pin","player"].includes(item.kind)){
    const radius=.017*Math.max(1,item.size??1);
    const text=item.kind==="pin"?(item.pinType??"PLAN"):(item.label??"");
    const labelLeft=item.x+radius+.007,labelTop=item.y-.015;
    const labelRight=labelLeft+Math.min(.24,text.length*.008);
    return {left:item.x-radius,top:Math.min(item.y-radius,labelTop),right:Math.max(item.x+radius,labelRight),bottom:Math.max(item.y+radius,labelTop+.03)};
  }
  const points=[{x:item.x,y:item.y},...(item.points??[])];
  const minX=Math.min(...points.map(point=>point.x)),maxX=Math.max(...points.map(point=>point.x));
  const minY=Math.min(...points.map(point=>point.y)),maxY=Math.max(...points.map(point=>point.y));
  const width=Math.max(0,item.width??3,...(item.segmentStyles??[]).map(style=>style.width??0));
  let halfX=.017*Math.max(1,item.size??1),halfY=halfX;
  if(item.kind==="image"){
    halfX=.056*Math.max(.1,item.imageWidth??1)*Math.max(.1,item.size??1);
    halfY=.056*Math.max(.1,item.imageHeight??1)*Math.max(.1,item.size??1);
  }else if(["route","draw","shape","zone"].includes(item.kind)){
    halfX=Math.max(.003,width/2000)+(item.kind==="route"&&item.arrowhead!==false ? .012 : 0);
    halfY=Math.max(.003,width/2000)+(item.kind==="route"&&item.arrowhead!==false?.012:0);
  }
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const rawW=(maxX-minX)/2+halfX,rawH=(maxY-minY)/2+halfY;
  const radians=(item.rotation??0)*Math.PI/180;
  const rotatedX=Math.abs(Math.cos(radians))*rawW+Math.abs(Math.sin(radians))*rawH;
  const rotatedY=Math.abs(Math.sin(radians))*rawW+Math.abs(Math.cos(radians))*rawH;
  return {left:centerX-rotatedX,top:centerY-rotatedY,right:centerX+rotatedX,bottom:centerY+rotatedY};
}

function objectBounds(item:ExportObject):ExportBounds {
  const bounds=getStratMeetExportObjectBounds(item);
  return {left:clamp(bounds.left,0,1),top:clamp(bounds.top,0,1),right:clamp(bounds.right,0,1),bottom:clamp(bounds.bottom,0,1)};
}

/**
 * Build a capability manifest only from layers that currently have visible,
 * exportable objects. Empty, hidden and metadata-only layers are intentionally
 * omitted; future map layers join by emitting normal export objects.
 */
export function buildStratMeetExportManifest(objects:ExportObject[]) {
  const layers=new Map<string,{id:string;label:string;objectIds:string[]}>();
  for(const item of objects) {
    if(item.visible===false)continue;
    const id=(item.layer??"Objects").trim()||"Objects";
    const current=layers.get(id)??{id,label:id,objectIds:[]};
    current.objectIds.push(item.id);
    layers.set(id,current);
  }
  return [...layers.values()].map(layer=>({...layer,count:layer.objectIds.length}));
}

/**
 * Regions merge only when their padded geometry overlaps. Logical editor groups
 * do not merge geographically distant areas. Long routes
 * remain contextual overlays instead of joining otherwise distant clusters.
 */
export function detectStratMeetExportRegions(objects:ExportObject[]):TacticalExportRegion[] {
  // Heading annotations act as map-space place labels. Nearby objects inherit the
  // closest unambiguous heading; explicit region labels always take precedence.
  const headings=objects.filter(item=>item.visible!==false&&item.kind==="text"&&item.variant==="heading"&&Boolean(item.label?.trim()));
  const labeledObjects=objects.map(item=>{
    if(item.regionLabel?.trim())return item;
    if(item.kind==="text"&&item.variant==="heading"&&item.label?.trim())return {...item,regionLabel:item.label.trim()};
    if(headings.length){
      const nearest=headings.filter(heading=>heading.id!==item.id).map(heading=>({heading,distance:Math.hypot(heading.x-item.x,heading.y-item.y)})).sort((a,b)=>a.distance-b.distance);
      const first=nearest[0],second=nearest[1];
      if(first&&first.distance<=.14&&(!second||second.distance-first.distance>=.025))return {...item,regionLabel:first.heading.label!.trim()};
    }
    return item;
  });
  const eligible=labeledObjects.filter(item=>item.visible!==false&&!["route","draw"].includes(item.kind));
  if(!eligible.length)return [];
  const rawBounds=eligible.map(objectBounds);
  const clusterBounds=rawBounds.map(raw=>({left:clamp(raw.left-.012,0,1),top:clamp(raw.top-.012,0,1),right:clamp(raw.right+.012,0,1),bottom:clamp(raw.bottom+.012,0,1)}));
  const parent=eligible.map((_,index)=>index);
  const find=(index:number):number=>parent[index]===index?index:(parent[index]=find(parent[index]));
  const union=(a:number,b:number)=>{const ra=find(a),rb=find(b);if(ra!==rb)parent[rb]=ra;};
  const labels=eligible.map(item=>item.regionLabel?.trim()||(item.layer&&item.layer!=="Objects"?item.layer:""));
  for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++){
    // Explicitly named tactical regions remain separate even when their geometry touches.
    if((labels[i]||labels[j])&&labels[i]!==labels[j])continue;
    const sameEditorGroup=Boolean(eligible[i].groupId&&eligible[i].groupId===eligible[j].groupId);
    const sharedSemanticLabel=Boolean(labels[i]&&labels[i]===labels[j]);
    const touches=overlaps(clusterBounds[i],clusterBounds[j]);
    // Group identity is a semantic relationship, but it must still be spatially
    // bounded; unrelated distant objects are never pulled into one giant detail.
    const nearbyGrouped=sameEditorGroup&&boundsGap(rawBounds[i],rawBounds[j])<=.075;
    const nearbySameArea=sharedSemanticLabel&&boundsGap(rawBounds[i],rawBounds[j])<=.035;
    if(touches||nearbyGrouped||nearbySameArea)union(i,j);
  }
  const groups=new Map<number,number[]>();
  eligible.forEach((_,index)=>{const root=find(index);groups.set(root,[...(groups.get(root)??[]),index]);});
  const regions=[...groups.values()].map(indices=>{
    const selected=indices.map(index=>eligible[index]);
    const bounds=indices.map(index=>rawBounds[index]);
    const named=[...new Set(selected.map(item=>item.regionLabel?.trim()||(item.layer&&item.layer!=="Objects"?item.layer.trim():"")).filter((value):value is string=>Boolean(value)))];
    const padding=.025;
    return {
      id:"",
      label:named.length===1?named[0]:named.length>1?named.join(" · "):"",
      objectIds:selected.map(item=>item.id),
      bounds:{
        left:clamp(Math.min(...bounds.map(value=>value.left))-padding,0,1),
        top:clamp(Math.min(...bounds.map(value=>value.top))-padding,0,1),
        right:clamp(Math.max(...bounds.map(value=>value.right))+padding,0,1),
        bottom:clamp(Math.max(...bounds.map(value=>value.bottom))+padding,0,1),
      },
    };
  }).sort((a,b)=>a.bounds.top-b.bounds.top||a.bounds.left-b.bounds.left);
  return regions.map((region,index)=>{
    let hash=2166136261;
    for(const character of [...region.objectIds].sort().join("|")){hash^=character.charCodeAt(0);hash=Math.imul(hash,16777619);}
    return {...region,id:"region-"+(hash>>>0).toString(36),label:region.label||"Tactical Area "+String(index+1).padStart(2,"0")};
  });
}

export function createStratMeetOverviewPage(overview:HTMLCanvasElement,regions:TacticalExportRegion[],mapName="",pageNumber=1):HTMLCanvasElement {
  const page=document.createElement("canvas");
  page.width=overview.width;page.height=overview.height;
  const context=page.getContext("2d");
  if(!context)throw new Error("Export overview renderer is unavailable.");
  context.drawImage(overview,0,0);
  if(mapName){
    const labelWidth=Math.min(page.width-40,Math.max(320,mapName.length*13+250));
    context.fillStyle="rgba(7,11,19,.88)";context.fillRect(20,20,labelWidth,48);
    context.fillStyle="#eaf4ff";context.font="700 17px system-ui, sans-serif";
    context.fillText(mapName+" · FULL MAP OVERVIEW",36,50);
  }
  context.fillStyle="rgba(7,11,19,.82)";context.fillRect(page.width-120,20,100,42);
  context.fillStyle="#91a4bf";context.font="700 13px system-ui, sans-serif";context.textAlign="right";context.fillText("PAGE "+String(pageNumber).padStart(2,"0"),page.width-34,46);context.textAlign="left";
  const scale=Math.max(1,overview.width/1800);
  regions.forEach((region,index)=>{
    const x=region.bounds.left*page.width,y=region.bounds.top*page.height;
    const width=Math.max(1,(region.bounds.right-region.bounds.left)*page.width);
    const height=Math.max(1,(region.bounds.bottom-region.bounds.top)*page.height);
    const centerX=x+width/2,centerY=y+height/2,radius=18*scale;
    context.save();
    context.strokeStyle="rgba(112,216,237,.92)";
    context.fillStyle="rgba(7,15,27,.82)";
    context.lineWidth=Math.max(2,2.5*scale);
    context.setLineDash([8*scale,6*scale]);
    context.strokeRect(x,y,width,height);
    context.setLineDash([]);
    context.beginPath();context.arc(centerX,centerY,radius,0,Math.PI*2);context.fill();context.stroke();
    context.fillStyle="#effaff";
    context.font="800 "+Math.max(13,15*scale)+"px system-ui, sans-serif";
    context.textAlign="center";context.textBaseline="middle";
    context.fillText(String(region.regionNumber??index+1).padStart(2,"0"),centerX,centerY);
    context.restore();
  });
  return page;
}

export type StratMeetDetailPageLayout={
  orientation:"portrait"|"landscape";
  pageWidth:number;
  pageHeight:number;
  layoutScale:number;
  frame:{x:number;y:number;width:number;height:number};
  locator:{x:number;y:number;width:number;height:number};
};
export function getStratMeetDetailPageLayout(sourceWidth:number,sourceHeight:number,overviewWidth:number,overviewHeight:number):StratMeetDetailPageLayout {
  const aspect=sourceWidth/Math.max(1,sourceHeight);
  if(aspect<.72){
    const pageWidth=Math.max(1400,Math.min(1900,Math.round(Math.max(overviewWidth*.72,sourceWidth*1.35))));
    const layoutScale=pageWidth/1900;
    const pageHeight=Math.max(1900,Math.round(pageWidth*1.52));
    const locatorScale=Math.min(300*layoutScale/Math.max(1,overviewWidth),300*layoutScale/Math.max(1,overviewHeight));
    return {
      orientation:"portrait",pageWidth,pageHeight,layoutScale,
      frame:{x:48*layoutScale,y:132*layoutScale,width:1180*layoutScale,height:Math.min(1900*layoutScale,pageHeight-180*layoutScale)},
      locator:{x:1390*layoutScale,y:150*layoutScale,width:Math.max(1,overviewWidth*locatorScale),height:Math.max(1,overviewHeight*locatorScale)}
    };
  }
  const pageWidth=Math.max(1600,Math.min(2600,Math.round(Math.max(overviewWidth*.9,sourceWidth*1.45))));
  const layoutScale=pageWidth/2600;
  const frameWidth=1880*layoutScale;
  const frameHeight=Math.max(720*layoutScale,Math.min(1680*layoutScale,frameWidth/Math.max(.18,aspect)));
  const frame={x:48*layoutScale,y:132*layoutScale,width:frameWidth,height:frameHeight};
  const pageHeight=Math.ceil(frame.y+frame.height+64*layoutScale);
  const locatorScale=Math.min(420*layoutScale/Math.max(1,overviewWidth),420*layoutScale/Math.max(1,overviewHeight));
  return {
    orientation:"landscape",pageWidth,pageHeight,layoutScale,frame,
    locator:{x:1980*layoutScale,y:150*layoutScale,width:Math.max(1,overviewWidth*locatorScale),height:Math.max(1,overviewHeight*locatorScale)}
  };
}


type StratMeetCanvasCommand =
  | {type:"call";name:string;args:unknown[]}
  | {type:"set";name:string;value:unknown};

/**
 * Records the actual map/layer/annotation drawing commands while still drawing
 * the overview normally. Regional pages replay these commands under a
 * map-space transform, so vector tactical objects and the original map asset
 * are rendered again at the detail page's target resolution instead of
 * enlarging pixels cropped from the overview.
 */
export function createStratMeetCanvasRecorder(context:CanvasRenderingContext2D):{
  context:CanvasRenderingContext2D;
  commands:StratMeetCanvasCommand[];
} {
  const commands:StratMeetCanvasCommand[]=[];
  const recorded=new Proxy(context,{
    get(target,property){
      const value=Reflect.get(target,property,target) as unknown;
      if(typeof value==="function"){
        return (...args:unknown[])=>{
          commands.push({type:"call",name:String(property),args});
          return (value as (...values:unknown[])=>unknown).apply(target,args);
        };
      }
      return value;
    },
    set(target,property,value){
      commands.push({type:"set",name:String(property),value});
      return Reflect.set(target,property,value,target);
    }
  });
  return {context:recorded,commands};
}

function replayStratMeetCanvasCommands(context:CanvasRenderingContext2D,commands:StratMeetCanvasCommand[],mapScale:number):void {
  const target=context as unknown as Record<string,unknown>;
  const safeScale=Math.max(.001,mapScale);
  for(const command of commands){
    if(command.type==="set"){
      let value=command.value;
      // Geometry is magnified into the regional viewport, but line weights and
      // typography remain at readable page sizes instead of ballooning with zoom.
      if(command.name==="lineWidth"||command.name==="shadowBlur"){
        if(typeof value==="number")value=value/safeScale;
      }else if(command.name==="font"&&typeof value==="string"){
        value=value.replace(/(\d+(?:\.\d+)?)px/,(_,size)=>Math.max(10,Number(size)/safeScale)+"px");
      }
      target[command.name]=value;
      continue;
    }
    const method=target[command.name];
    if(typeof method!=="function")throw new Error("A recorded tactical drawing command is unavailable: "+command.name);
    const args=[...command.args];
    if(command.name==="setLineDash"&&Array.isArray(args[0]))args[0]=(args[0] as number[]).map(value=>value/safeScale);
    (method as (...args:unknown[])=>unknown).apply(context,args);
  }
}

export function createStratMeetDetailPageFromCommands(
  overview:HTMLCanvasElement,
  commands:StratMeetCanvasCommand[],
  region:TacticalExportRegion,
  mapName="",
  pageNumber=2
):HTMLCanvasElement {
  const sourceX=Math.max(0,Math.floor(region.bounds.left*overview.width));
  const sourceY=Math.max(0,Math.floor(region.bounds.top*overview.height));
  const sourceW=Math.max(1,Math.min(overview.width-sourceX,Math.ceil((region.bounds.right-region.bounds.left)*overview.width)));
  const sourceH=Math.max(1,Math.min(overview.height-sourceY,Math.ceil((region.bounds.bottom-region.bounds.top)*overview.height)));
  const layout=getStratMeetDetailPageLayout(sourceW,sourceH,overview.width,overview.height);
  const {pageWidth,pageHeight,layoutScale,frame,locator}=layout;
  const page=document.createElement("canvas");page.width=pageWidth;page.height=pageHeight;
  const context=page.getContext("2d");
  if(!context)throw new Error("Export detail renderer is unavailable.");
  context.fillStyle="#070b13";context.fillRect(0,0,page.width,page.height);
  context.fillStyle="#eaf4ff";context.font="700 "+(32*layoutScale)+"px system-ui, sans-serif";
  context.fillText("REGION "+String(region.regionNumber??pageNumber-1).padStart(2,"0")+" · "+region.label,48*layoutScale,54*layoutScale,Math.max(120,pageWidth-96*layoutScale));
  context.fillStyle="#91a4bf";context.font="500 "+(16*layoutScale)+"px system-ui, sans-serif";
  context.fillText("STRAT MEET · "+(mapName?mapName.toUpperCase()+" · ":"")+"REGIONAL TACTICAL DETAIL",48*layoutScale,84*layoutScale);
  context.fillStyle="#0d1625";context.fillRect(frame.x,frame.y,frame.width,frame.height);
  const scale=Math.min(frame.width/sourceW,frame.height/sourceH);
  const drawW=sourceW*scale,drawH=sourceH*scale;
  const drawX=frame.x+(frame.width-drawW)/2,drawY=frame.y+(frame.height-drawH)/2;
  context.save();
  context.beginPath();context.rect(frame.x,frame.y,frame.width,frame.height);context.clip();
  context.setTransform(scale,0,0,scale,drawX-sourceX*scale,drawY-sourceY*scale);
  replayStratMeetCanvasCommands(context,commands,scale);
  context.restore();
  context.strokeStyle="rgba(112,216,237,.55)";context.lineWidth=2*layoutScale;context.strokeRect(frame.x,frame.y,frame.width,frame.height);
  context.fillStyle="#101b2b";context.fillRect(locator.x-8*layoutScale,locator.y-8*layoutScale,locator.width+16*layoutScale,locator.height+16*layoutScale);
  context.drawImage(overview,locator.x,locator.y,locator.width,locator.height);
  context.strokeStyle="rgba(112,216,237,.9)";context.lineWidth=3*layoutScale;
  context.strokeRect(locator.x+region.bounds.left*locator.width,locator.y+region.bounds.top*locator.height,
    Math.max(3*layoutScale,(region.bounds.right-region.bounds.left)*locator.width),
    Math.max(3*layoutScale,(region.bounds.bottom-region.bounds.top)*locator.height));
  // Route exits are marked at the exact regional boundary, preserving the
  // route's direction without expanding the detail crop to distant endpoints.
  for(const crossing of region.routeContinuationPoints??[]){
    const px=drawX+(crossing.x*overview.width-sourceX)*scale;
    const py=drawY+(crossing.y*overview.height-sourceY)*scale;
    const size=13*layoutScale,angle=crossing.angle;
    context.save();context.translate(px,py);context.rotate(angle);
    context.fillStyle="#72d8ee";context.strokeStyle="#06101d";context.lineWidth=2*layoutScale;
    context.beginPath();context.moveTo(size,0);context.lineTo(-size*.7,-size*.72);context.lineTo(-size*.35,0);context.lineTo(-size*.7,size*.72);context.closePath();context.fill();context.stroke();
    context.restore();
  }
  context.fillStyle="#d9e8f7";context.font="700 "+(14*layoutScale)+"px system-ui, sans-serif";
  context.fillText("GLOBAL MAP LOCATOR",locator.x,locator.y+locator.height+30*layoutScale);
  context.fillStyle="#91a4bf";context.font="500 "+(13*layoutScale)+"px system-ui, sans-serif";
  context.fillText(region.objectIds.length+" tactical objects · PAGE "+String(pageNumber).padStart(2,"0"),locator.x,locator.y+locator.height+52*layoutScale);
  if(region.routeContinuationCount){
    context.fillStyle="#72d8ee";context.font="600 "+(12*layoutScale)+"px system-ui, sans-serif";
    context.fillText(region.routeContinuationCount+" route"+(region.routeContinuationCount===1?"":"s")+" continue beyond this view",locator.x,locator.y+locator.height+72*layoutScale);
  }
  return page;
}

export function createStratMeetDetailPage(overview:HTMLCanvasElement,region:TacticalExportRegion,mapName="",pageNumber=2):HTMLCanvasElement {
  const sourceX=Math.max(0,Math.floor(region.bounds.left*overview.width));
  const sourceY=Math.max(0,Math.floor(region.bounds.top*overview.height));
  const sourceW=Math.max(1,Math.min(overview.width-sourceX,Math.ceil((region.bounds.right-region.bounds.left)*overview.width)));
  const sourceH=Math.max(1,Math.min(overview.height-sourceY,Math.ceil((region.bounds.bottom-region.bounds.top)*overview.height)));
  const layout=getStratMeetDetailPageLayout(sourceW,sourceH,overview.width,overview.height);
  const {pageWidth,pageHeight,layoutScale,frame,locator}=layout;
  const page=document.createElement("canvas");
  page.width=pageWidth;page.height=pageHeight;
  const context=page.getContext("2d");
  if(!context)throw new Error("Export detail renderer is unavailable.");
  context.fillStyle="#070b13";context.fillRect(0,0,page.width,page.height);
  context.fillStyle="#eaf4ff";context.font="700 "+(32*layoutScale)+"px system-ui, sans-serif";
  const regionHeading="REGION "+String(region.regionNumber??pageNumber-1).padStart(2,"0")+" · "+region.label;
  context.fillText(regionHeading,48*layoutScale,54*layoutScale,Math.max(120,pageWidth-96*layoutScale));
  context.fillStyle="#91a4bf";context.font="500 "+(16*layoutScale)+"px system-ui, sans-serif";
  context.fillText("STRAT MEET · "+(mapName?mapName.toUpperCase()+" · ":"")+"REGIONAL TACTICAL DETAIL",48*layoutScale,84*layoutScale);
  context.fillStyle="#0d1625";context.fillRect(frame.x,frame.y,frame.width,frame.height);
  const scale=Math.min(frame.width/sourceW,frame.height/sourceH);
  const drawW=sourceW*scale,drawH=sourceH*scale;
  context.drawImage(overview,sourceX,sourceY,sourceW,sourceH,frame.x+(frame.width-drawW)/2,frame.y+(frame.height-drawH)/2,drawW,drawH);
  context.strokeStyle="rgba(112,216,237,.55)";context.lineWidth=2*layoutScale;context.strokeRect(frame.x,frame.y,frame.width,frame.height);
  context.fillStyle="#101b2b";context.fillRect(locator.x-8*layoutScale,locator.y-8*layoutScale,locator.width+16*layoutScale,locator.height+16*layoutScale);
  context.drawImage(overview,locator.x,locator.y,locator.width,locator.height);
  context.strokeStyle="rgba(112,216,237,.9)";context.lineWidth=3*layoutScale;
  context.strokeRect(locator.x+region.bounds.left*locator.width,locator.y+region.bounds.top*locator.height,
    Math.max(3*layoutScale,(region.bounds.right-region.bounds.left)*locator.width),
    Math.max(3*layoutScale,(region.bounds.bottom-region.bounds.top)*locator.height));
  context.fillStyle="#d9e8f7";context.font="700 "+(14*layoutScale)+"px system-ui, sans-serif";
  context.fillText("GLOBAL MAP LOCATOR",locator.x,locator.y+locator.height+30*layoutScale);
  context.fillStyle="#91a4bf";context.font="500 "+(13*layoutScale)+"px system-ui, sans-serif";
  context.fillText(region.objectIds.length+" tactical objects · PAGE "+String(pageNumber).padStart(2,"0"),locator.x,locator.y+locator.height+52*layoutScale);
  if(region.routeContinuationCount){
    context.fillStyle="#72d8ee";context.font="600 "+(12*layoutScale)+"px system-ui, sans-serif";
    context.fillText(region.routeContinuationCount+" route"+(region.routeContinuationCount===1?"":"s")+" continue beyond this view",locator.x,locator.y+locator.height+72*layoutScale);
  }
  return page;
}

export function composeStratMeetSmartPng(overview:HTMLCanvasElement,detailPages:HTMLCanvasElement[],targetWidth=Math.max(2048,overview.width),_regions:TacticalExportRegion[]=[],mapName=""):HTMLCanvasElement {
  const width=Math.max(1,Math.floor(targetWidth));
  const overviewHeight=Math.max(1,Math.round(overview.height*(width/overview.width)));
  const detailHeights=detailPages.map(page=>Math.max(1,Math.round(page.height*(width/page.width))));
  const header=124,gap=44;
  const height=header+overviewHeight+(detailPages.length?gap+detailHeights.reduce((sum,value)=>sum+value+gap,0):gap);
  if(width*height>48_000_000||height>24000)throw new Error("This complete tactical image exceeds the safe single-image size. Choose PDF or PNG Pages to preserve every detail.");
  const output=document.createElement("canvas");output.width=width;output.height=height;
  const context=output.getContext("2d");
  if(!context)throw new Error("Smart export composition is unavailable.");
  context.fillStyle="#070b13";context.fillRect(0,0,width,height);
  context.fillStyle="#eaf4ff";context.font="700 "+Math.max(24,42*width/2048)+"px system-ui, sans-serif";
  context.fillText("STRAT MEET · "+(mapName?mapName.toUpperCase()+" · ":"")+"TACTICAL PLAN",48,54);
  context.fillStyle="#91a4bf";context.font="500 "+Math.max(13,20*width/2048)+"px system-ui, sans-serif";
  context.fillText("FULL MAP OVERVIEW"+(detailPages.length?" · "+detailPages.length+" REGIONAL DETAILS":""),48,92);
  context.drawImage(overview,0,header,width,overviewHeight);
  let y=header+overviewHeight+gap;
  detailPages.forEach((page,index)=>{
    const detailHeight=detailHeights[index];
    context.drawImage(page,0,y,width,detailHeight);
    y+=detailHeight+gap;
  });
  return output;
}

const encoder=new TextEncoder();
const ascii=(value:string)=>encoder.encode(value).buffer as ArrayBuffer;

export function getStratMeetPdfPageSize(width:number,height:number):{width:number;height:number} {
  return width>=height?{width:842,height:595}:{width:595,height:842};
}

async function createStratMeetPdfOnMainThread(pages:HTMLCanvasElement[],onPageProgress?:(completed:number,total:number)=>void,signal?:AbortSignal):Promise<Blob> {
  const images:ArrayBuffer[]=[];
  for(const [index,page] of pages.entries()){
    if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
    await new Promise<void>(resolve=>setTimeout(resolve,0));
    const blob=await new Promise<Blob|null>((resolve,reject)=>{try{page.toBlob(resolve,"image/jpeg",.9);}catch(error){reject(error);}});
    if(!blob||blob.size===0||blob.type!=="image/jpeg")throw new Error("A PDF page could not be encoded.");
    const bitmap=await createImageBitmap(blob);
    const valid=bitmap.width===page.width&&bitmap.height===page.height;bitmap.close();
    if(!valid)throw new Error("A PDF page failed image validation.");
    images.push(await blob.arrayBuffer());
    onPageProgress?.(index+1,pages.length);
  }
  const pageCount=pages.length,objects:ArrayBuffer[][]=[];
  const pageIds=pages.map((_,index)=>3+index*3);
  objects[1]=[ascii("<< /Type /Catalog /Pages 2 0 R >>")];
  objects[2]=[ascii("<< /Type /Pages /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] /Count "+pageCount+" >>")];
  pages.forEach((page,index)=>{
    const pageId=pageIds[index],contentId=pageId+1,imageId=pageId+2;
    const box=getStratMeetPdfPageSize(page.width,page.height);
    const scale=Math.min(box.width/page.width,box.height/page.height),drawW=page.width*scale,drawH=page.height*scale,x=(box.width-drawW)/2,y=(box.height-drawH)/2;
    const stream=ascii("q "+drawW.toFixed(3)+" 0 0 "+drawH.toFixed(3)+" "+x.toFixed(3)+" "+y.toFixed(3)+" cm /Im0 Do Q");
    objects[pageId]=[ascii("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+box.width+" "+box.height+"] /Resources << /XObject << /Im0 "+imageId+" 0 R >> >> /Contents "+contentId+" 0 R >>")];
    objects[contentId]=[ascii("<< /Length "+stream.byteLength+" >>\nstream\n"),stream,ascii("\nendstream")];
    objects[imageId]=[ascii("<< /Type /XObject /Subtype /Image /Width "+page.width+" /Height "+page.height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+images[index].byteLength+" >>\nstream\n"),images[index],ascii("\nendstream")];
  });
  const header=ascii("%PDF-1.4\n%âãÏÓ\n"),parts:BlobPart[]=[header],offsets:number[]=[0];
  let byteOffset=header.byteLength;
  for(let id=1;id<objects.length;id++){
    offsets[id]=byteOffset;
    const prefix=ascii(id+" 0 obj\n"),suffix=ascii("\nendobj\n");
    parts.push(prefix,...objects[id],suffix);
    byteOffset+=prefix.byteLength+objects[id].reduce((sum,part)=>sum+part.byteLength,0)+suffix.byteLength;
  }
  const xrefOffset=byteOffset;
  let xref="xref\n0 "+objects.length+"\n0000000000 65535 f \n";
  for(let id=1;id<objects.length;id++)xref+=String(offsets[id]).padStart(10,"0")+" 00000 n \n";
  parts.push(ascii(xref+"trailer\n<< /Size "+objects.length+" /Root 1 0 R >>\nstartxref\n"+xrefOffset+"\n%%EOF"));
  return new Blob(parts,{type:"application/pdf"});
}

async function createStratMeetPdfInWorker(pages:HTMLCanvasElement[],onPageProgress?:(completed:number,total:number)=>void,signal?:AbortSignal):Promise<Blob> {
  const worker=new Worker(new URL("./export-pdf.worker.ts",import.meta.url),{type:"module"});
  let rejectCompletion:((error:Error)=>void)|null=null;
  let rejectPage:((error:Error)=>void)|null=null;
  const onAbort=()=>{
    const error=new DOMException("Export cancelled","AbortError");
    rejectPage?.(error);rejectCompletion?.(error);
  };
  try{
    if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
    signal?.addEventListener("abort",onAbort,{once:true});
    let resolvePage:(()=>void)|null=null;
    const completion=new Promise<Blob>((resolve,reject)=>{
      rejectCompletion=reject;
      worker.onmessage=event=>{
        const message=event.data as {type:string;index?:number;buffer?:ArrayBuffer;error?:string};
        if(message.type==="page-ready"){
          try{onPageProgress?.((message.index??0)+1,pages.length);resolvePage?.();resolvePage=null;rejectPage=null;}
          catch(error){rejectPage?.(error instanceof Error?error:new Error("PDF progress callback failed."));}
        }else if(message.type==="done"&&message.buffer)resolve(new Blob([message.buffer],{type:"application/pdf"}));
        else if(message.type==="error")reject(new Error(message.error??"PDF worker failed."));
      };
      worker.onerror=()=>{
        const error=new Error("Background PDF rendering is unavailable.");
        rejectPage?.(error);reject(error);
      };
    });
    void completion.catch(()=>{});
    for(let index=0;index<pages.length;index++){
      if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
      const bitmap=await createImageBitmap(pages[index]);
      if(signal?.aborted){bitmap.close();throw new DOMException("Export cancelled","AbortError");}
      await new Promise<void>((resolve,reject)=>{
        resolvePage=resolve;rejectPage=reject;
        worker.postMessage({type:"page",index,width:pages[index].width,height:pages[index].height,bitmap},[bitmap]);
      });
    }
    if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
    worker.postMessage({type:"finish"});
    return await completion;
  }finally{
    signal?.removeEventListener("abort",onAbort);
    worker.terminate();
  }
}

export async function createStratMeetPdfBlob(pages:HTMLCanvasElement[],onPageProgress?:(completed:number,total:number)=>void,signal?:AbortSignal):Promise<Blob> {
  if(!pages.length)throw new Error("There are no export pages.");
  if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
  if(typeof Worker!=="undefined"&&typeof OffscreenCanvas!=="undefined"&&typeof createImageBitmap==="function"){
    try{return await createStratMeetPdfInWorker(pages,onPageProgress,signal);}
    catch(error){if(error instanceof Error&&error.name==="AbortError")throw error;}
  }
  return createStratMeetPdfOnMainThread(pages,onPageProgress,signal);
}


export type NormalizedExportViewport={x:number;y:number;width:number;height:number};
export function getStratMeetExportViewport(stage:DOMRect,viewport:DOMRect):NormalizedExportViewport|null {
  if(stage.width<=0||stage.height<=0)return null;
  const left=Math.max(stage.left,viewport.left),top=Math.max(stage.top,viewport.top);
  const right=Math.min(stage.right,viewport.right),bottom=Math.min(stage.bottom,viewport.bottom);
  if(right<=left||bottom<=top)return null;
  const x=clamp((left-stage.left)/stage.width,0,1),y=clamp((top-stage.top)/stage.height,0,1);
  return {x,y,width:clamp((right-left)/stage.width,.001,1-x),height:clamp((bottom-top)/stage.height,.001,1-y)};
}
export function cropStratMeetCanvasToViewport(source:HTMLCanvasElement,viewport:NormalizedExportViewport):HTMLCanvasElement {
  const x=Math.max(0,Math.floor(viewport.x*source.width)),y=Math.max(0,Math.floor(viewport.y*source.height));
  const width=Math.max(1,Math.min(source.width-x,Math.ceil(viewport.width*source.width)));
  const height=Math.max(1,Math.min(source.height-y,Math.ceil(viewport.height*source.height)));
  const output=document.createElement("canvas");output.width=width;output.height=height;
  const context=output.getContext("2d");
  if(!context)throw new Error("Current View export is unavailable.");
  context.drawImage(source,x,y,width,height,0,0,width,height);
  return output;
}

function crc32(bytes:Uint8Array):number {
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function write16(view:DataView,offset:number,value:number){view.setUint16(offset,value,true);}
function write32(view:DataView,offset:number,value:number){view.setUint32(offset,value>>>0,true);}
export async function createStratMeetPngPagesZip(pages:HTMLCanvasElement[],onPageProgress?:(completed:number,total:number)=>void,signal?:AbortSignal):Promise<Blob> {
  if(!pages.length)throw new Error("There are no PNG pages to export.");
  const encoder=new TextEncoder();
  const central:Array<{bytes:Uint8Array;length:number}>=[];
  let offset=0;
  const stream=new ReadableStream<Uint8Array>({
    async start(controller){
      try{
        for(let index=0;index<pages.length;index++){
          if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
          const page=pages[index];
          const blob=await new Promise<Blob|null>((resolve,reject)=>{try{page.toBlob(resolve,"image/png");}catch(error){reject(error);}});
          if(!blob||blob.size<=0||blob.type!=="image/png")throw new Error("PNG page "+(index+1)+" could not be encoded.");
          const bitmap=await createImageBitmap(blob);
          const valid=bitmap.width===page.width&&bitmap.height===page.height;bitmap.close();
          if(!valid)throw new Error("PNG page "+(index+1)+" failed dimension validation.");
          if(signal?.aborted)throw new DOMException("Export cancelled","AbortError");
          const bytes=new Uint8Array(await blob.arrayBuffer());
          const name=encoder.encode("page-"+String(index+1).padStart(2,"0")+".png");
          const crc=crc32(bytes);
          const header=new Uint8Array(30+name.length),view=new DataView(header.buffer);
          write32(view,0,0x04034b50);write16(view,4,20);write16(view,6,0);write16(view,8,0);
          write32(view,14,crc);write32(view,18,bytes.length);write32(view,22,bytes.length);
          write16(view,26,name.length);write16(view,28,0);header.set(name,30);
          controller.enqueue(header);controller.enqueue(bytes);
          const directory=new Uint8Array(46+name.length),directoryView=new DataView(directory.buffer);
          write32(directoryView,0,0x02014b50);write16(directoryView,4,20);write16(directoryView,6,20);
          write16(directoryView,8,0);write16(directoryView,10,0);write32(directoryView,16,crc);
          write32(directoryView,20,bytes.length);write32(directoryView,24,bytes.length);
          write16(directoryView,28,name.length);write16(directoryView,30,0);write16(directoryView,32,0);
          write16(directoryView,34,0);write16(directoryView,36,0);write32(directoryView,38,0);write32(directoryView,42,offset);
          directory.set(name,46);central.push({bytes:directory,length:directory.length});
          offset+=header.length+bytes.length;
          onPageProgress?.(index+1,pages.length);
        }
        const manifestText=[
          "STRAT MEET · TACTICAL EXPORT",
          "This archive contains the full-resolution export pages in reading order.",
          "Page 01 is the full-map overview. Remaining pages are regional tactical details.",
          "Each regional detail retains the global map locator and route continuation context.",
          "Pages are lossless PNG files; combine them vertically in filename order for a complete long composition.",
          "Page count: "+pages.length,
          ...pages.map((_,index)=>"page-"+String(index+1).padStart(2,"0")+".png")
        ].join("\n");
        const manifestBytes=encoder.encode(manifestText),manifestName=encoder.encode("README-EXPORT.txt");
        const manifestCrc=crc32(manifestBytes);
        const manifestHeader=new Uint8Array(30+manifestName.length),manifestHeaderView=new DataView(manifestHeader.buffer);
        write32(manifestHeaderView,0,0x04034b50);write16(manifestHeaderView,4,20);write16(manifestHeaderView,6,0);write16(manifestHeaderView,8,0);
        write32(manifestHeaderView,14,manifestCrc);write32(manifestHeaderView,18,manifestBytes.length);write32(manifestHeaderView,22,manifestBytes.length);
        write16(manifestHeaderView,26,manifestName.length);write16(manifestHeaderView,28,0);manifestHeader.set(manifestName,30);
        controller.enqueue(manifestHeader);controller.enqueue(manifestBytes);
        const manifestDirectory=new Uint8Array(46+manifestName.length),manifestDirectoryView=new DataView(manifestDirectory.buffer);
        write32(manifestDirectoryView,0,0x02014b50);write16(manifestDirectoryView,4,20);write16(manifestDirectoryView,6,20);
        write16(manifestDirectoryView,8,0);write16(manifestDirectoryView,10,0);write32(manifestDirectoryView,16,manifestCrc);
        write32(manifestDirectoryView,20,manifestBytes.length);write32(manifestDirectoryView,24,manifestBytes.length);
        write16(manifestDirectoryView,28,manifestName.length);write16(manifestDirectoryView,30,0);write16(manifestDirectoryView,32,0);
        write16(manifestDirectoryView,34,0);write16(manifestDirectoryView,36,0);write32(manifestDirectoryView,38,0);write32(manifestDirectoryView,42,offset);
        manifestDirectory.set(manifestName,46);central.push({bytes:manifestDirectory,length:manifestDirectory.length});
        offset+=manifestHeader.length+manifestBytes.length;
        const centralOffset=offset,centralSize=central.reduce((sum,item)=>sum+item.length,0);
        for(const item of central)controller.enqueue(item.bytes);
        const entryCount=pages.length+1;
        const endRecord=new Uint8Array(22),endView=new DataView(endRecord.buffer);
        write32(endView,0,0x06054b50);write16(endView,4,0);write16(endView,6,0);
        write16(endView,8,entryCount);write16(endView,10,entryCount);
        write32(endView,12,centralSize);write32(endView,16,centralOffset);write16(endView,20,0);
        controller.enqueue(endRecord);controller.close();
      }catch(error){controller.error(error);}
    }
  });
  return new Response(stream,{headers:{"Content-Type":"application/zip"}}).blob();
}


export async function validateStratMeetPngArchive(blob:Blob,expectedPageCount:number):Promise<StratMeetExportValidationIssue[]> {
  if(blob.type!=="application/zip"||blob.size<22)return [{code:"invalid-png-archive",message:"The PNG page archive is incomplete or has an invalid file type."}];
  try{
    const header=new DataView(await blob.slice(0,4).arrayBuffer());
    const endBytes=await blob.slice(blob.size-22).arrayBuffer();
    const end=new DataView(endBytes);
    if(header.getUint32(0,true)!==0x04034b50||end.getUint32(0,true)!==0x06054b50){
      return [{code:"invalid-png-archive-signature",message:"The PNG page archive failed its ZIP structure check."}];
    }
    const entries=end.getUint16(10,true);
    const centralSize=end.getUint32(12,true),centralOffset=end.getUint32(16,true);
    if(entries!==expectedPageCount+1||centralOffset+centralSize>blob.size-22){
      return [{code:"incomplete-png-archive",message:"The PNG page archive is missing one or more pages or its export manifest."}];
    }
    return [];
  }catch{
    return [{code:"unreadable-png-archive",message:"The PNG page archive could not be read back for integrity validation."}];
  }
}

export type StratMeetExportValidationIssue={code:string;objectId?:string;regionId?:string;message:string};

export function validateStratMeetRenderedPage(canvas:HTMLCanvasElement,minimumHeaderInkHeight=8):StratMeetExportValidationIssue[] {
  const issues:StratMeetExportValidationIssue[]=[];
  if(!canvas.width||!canvas.height||canvas.width*canvas.height>48_000_000){
    return [{code:"unsafe-rendered-page-size",message:"An export page has invalid or unsafe dimensions. Choose PDF or PNG Pages for a multi-page export."}];
  }
  const context=canvas.getContext("2d",{willReadFrequently:true});
  if(!context)return [{code:"rendered-page-readback-unavailable",message:"The final export page could not be checked for readability."}];
  try{
    const scanHeight=Math.min(112,canvas.height);
    const pixels=context.getImageData(0,0,canvas.width,scanHeight).data;
    let inkPixels=0,minY=scanHeight,maxY=-1;
    for(let y=0;y<scanHeight;y++)for(let x=0;x<canvas.width;x++){
      const offset=(y*canvas.width+x)*4;
      const r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2],alpha=pixels[offset+3];
      if(alpha>180&&r>155&&g>165&&b>175){inkPixels++;minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
    }
    if(minimumHeaderInkHeight>0&&(inkPixels<10||maxY-minY+1<minimumHeaderInkHeight)){
      issues.push({code:"rendered-header-unreadable",message:"The final page title failed the pixel-level readability check. Increase the export detail or retry."});
    }else if(minimumHeaderInkHeight<=0){
      const sampleCanvas=document.createElement("canvas");
      sampleCanvas.width=64;sampleCanvas.height=64;
      const sampleContext=sampleCanvas.getContext("2d",{willReadFrequently:true});
      if(!sampleContext)throw new Error("Pixel sampling is unavailable.");
      sampleContext.drawImage(canvas,0,0,64,64);
      const sample=sampleContext.getImageData(0,0,64,64).data;
      const colors=new Set<string>();
      for(let y=0;y<64;y+=2)for(let x=0;x<64;x+=2){
        const offset=(y*64+x)*4;
        colors.add(sample[offset]+","+sample[offset+1]+","+sample[offset+2]);
        if(colors.size>3)break;
      }
      if(colors.size<2)issues.push({code:"rendered-page-empty",message:"The selected map view appears blank and cannot be exported."});
    }
  }catch{
    issues.push({code:"rendered-page-readback-unavailable",message:"The final export page could not be checked for clipping or readability."});
  }
  return issues;
}
export type StratMeetExportLabelPosition={x:number;y:number};
export function resolveStratMeetExportLabelPositions(objects:ExportObject[]):{
  positions:Map<string,StratMeetExportLabelPosition>;
  unresolvedIds:string[];
} {
  const candidates=objects.filter(item=>item.visible!==false&&item.labelVisible!==false
    &&!(item.kind==="marker"&&item.assetCategory==="character")
    &&Boolean(item.label?.trim())&&["text","marker","pin","player"].includes(item.kind));
  const placed:Array<{id:string;bounds:ExportBounds}>=[];
  const positions=new Map<string,StratMeetExportLabelPosition>();
  const unresolvedIds:string[]=[];
  const intersects=(a:ExportBounds,b:ExportBounds)=>a.left<b.right+.003&&a.right>b.left-.003&&a.top<b.bottom+.003&&a.bottom>b.top-.003;
  const ordered=[...candidates].sort((a,b)=>{
    const priority=(item:ExportObject)=>item.kind==="text"&&item.variant==="heading"?0:item.kind==="player"?1:2;
    return priority(a)-priority(b);
  });
  for(const item of ordered){
    const text=item.kind==="pin"?(item.pinType==="HOLD"?"Hold":item.pinType==="DANGER"?"Danger":"Plan"):item.label??"";
    const width=Math.min(.34,Math.max(.035,text.length*(item.kind==="text"?.0095:.0085)));
    const height=item.kind==="text"?.042:.032;
    const anchorX=item.x,anchorY=item.y;
    const baseX=item.kind==="text"?anchorX+.014:anchorX+.024;
    const baseY=item.kind==="text"?anchorY-.045:anchorY-.018;
    const alternatives=[
      {x:baseX,y:baseY},
      {x:baseX,y:baseY+height+.012},
      {x:anchorX-width-.025,y:baseY},
      {x:anchorX-width-.025,y:baseY+height+.012},
      {x:baseX,y:anchorY-.085},
      {x:anchorX-width-.025,y:anchorY-.085}
    ];
    let chosen:StratMeetExportLabelPosition|undefined;
    for(const candidate of alternatives){
      const x=clamp(candidate.x,0,Math.max(0,1-width)),y=clamp(candidate.y,0,Math.max(0,1-height));
      const bounds={left:x,top:y,right:x+width,bottom:y+height};
      if(!placed.some(previous=>intersects(bounds,previous.bounds))){chosen={x,y};placed.push({id:item.id,bounds});break;}
    }
    if(chosen)positions.set(item.id,chosen);else unresolvedIds.push(item.id);
  }
  return {positions,unresolvedIds};
}

export function validateStratMeetExportSnapshot(objects:ExportObject[],regions:TacticalExportRegion[]):StratMeetExportValidationIssue[] {
  const issues:StratMeetExportValidationIssue[]=[];
  const ids=new Set<string>();
  for(const item of objects){
    if(!item.id||ids.has(item.id)){issues.push({code:"duplicate-object-id",objectId:item.id,message:"A tactical object has a missing or duplicate identity."});continue;}
    ids.add(item.id);
    const points=[{x:item.x,y:item.y},...(item.points??[])];
    if(points.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.x>1||point.y<0||point.y>1)){
      issues.push({code:"invalid-map-coordinate",objectId:item.id,message:"A tactical object contains coordinates outside the selected map."});
      continue;
    }
    const footprint=getStratMeetExportObjectBounds(item);
    if(footprint.left<0||footprint.top<0||footprint.right>1||footprint.bottom>1){
      issues.push({code:"clipped-object-footprint",objectId:item.id,message:"A tactical object reaches beyond the map edge and cannot be exported without clipping. Move it slightly inside the map and retry."});
    }
    if((item.kind==="route"||item.kind==="draw")&&(item.points?.length??0)<2){
      issues.push({code:"incomplete-path",objectId:item.id,message:"A route or drawing is missing part of its path."});
    }
  }
  const labelLayout=resolveStratMeetExportLabelPositions(objects);
  for(const objectId of labelLayout.unresolvedIds){
    issues.push({code:"label-layout-exhausted",objectId,message:"A tactical label has no collision-free position in the map area. Move the label or separate nearby annotations before exporting."});
  }
  const regionIds=new Set<string>();
  const objectsById=new Map(objects.map(item=>[item.id,item]));
  if(regions.length){
    const coveredObjectIds=new Set(regions.flatMap(region=>region.objectIds));
    for(const item of objects){
      if(item.visible===false||["route","draw"].includes(item.kind))continue;
      if(!coveredObjectIds.has(item.id)){
        issues.push({code:"missing-detail-object",objectId:item.id,message:"A visible tactical object is not assigned to any regional detail view. The export cannot silently omit it."});
      }
    }
  }
  for(const region of regions){
    if(!region.id||regionIds.has(region.id)){issues.push({code:"duplicate-region-id",regionId:region.id,message:"A regional detail has a duplicate identity."});continue;}
    regionIds.add(region.id);
    const b=region.bounds;
    if(![b.left,b.top,b.right,b.bottom].every(Number.isFinite)||b.left<0||b.top<0||b.right>1||b.bottom>1||b.right<=b.left||b.bottom<=b.top){
      issues.push({code:"invalid-region-bounds",regionId:region.id,message:"A regional detail has invalid or clipped map boundaries."});
    }
    for(const id of region.objectIds){
      const item=objectsById.get(id);
      if(!item){issues.push({code:"missing-region-object",regionId:region.id,objectId:id,message:"A regional detail references a tactical object missing from the export snapshot."});continue;}
      const footprint=getStratMeetExportObjectBounds(item);
      if(footprint.left<b.left-.001||footprint.top<b.top-.001||footprint.right>b.right+.001||footprint.bottom>b.bottom+.001){
        issues.push({code:"region-object-footprint-clipped",regionId:region.id,objectId:id,message:"A regional detail would crop part of a tactical object. Keep the complete object visible in every detail view."});
      }
    }
    for(const id of region.routeIds??[]){
      const route=objectsById.get(id);
      if(!route||!["route","draw"].includes(route.kind)){
        issues.push({code:"missing-region-route",regionId:region.id,objectId:id,message:"A regional detail references a route continuation missing from the export snapshot."});
      }else if(!pathIntersectsBounds(route,b)){
        issues.push({code:"invalid-region-route-context",regionId:region.id,objectId:id,message:"A route continuation does not intersect its assigned regional detail."});
      }
    }
  }
  return issues;
}


export function splitStratMeetExportRegion(region:TacticalExportRegion,objects:ExportObject[]):TacticalExportRegion[] {
  const byId=new Map(objects.map(item=>[item.id,item]));
  const selected=region.objectIds.map(id=>byId.get(id)).filter((item):item is ExportObject=>Boolean(item));
  if(selected.length<2)return [region];
  // Keep explicit editor groups together while selecting a split that minimizes
  // the combined child footprint and avoids a lopsided regional page.
  const bundles=new Map<string,ExportObject[]>();
  for(const item of selected){
    const key=item.groupId?"group:"+item.groupId:"object:"+item.id;
    bundles.set(key,[...(bundles.get(key)??[]),item]);
  }
  const clusters=[...bundles.values()].map(items=>{
    const bounds=items.map(getStratMeetExportObjectBounds);
    const box={left:Math.min(...bounds.map(value=>value.left)),top:Math.min(...bounds.map(value=>value.top)),
      right:Math.max(...bounds.map(value=>value.right)),bottom:Math.max(...bounds.map(value=>value.bottom))};
    return {items,bounds:box,cx:(box.left+box.right)/2,cy:(box.top+box.bottom)/2};
  });
  if(clusters.length<2)return [region];
  const axes:Array<"x"|"y">=["x","y"];
  let best:{axis:"x"|"y";index:number;cost:number}|null=null;
  for(const axis of axes){
    const sorted=[...clusters].sort((a,b)=>axis==="x"?a.cx-b.cx:a.cy-b.cy);
    for(let index=1;index<sorted.length;index++){
      const first=sorted.slice(0,index),second=sorted.slice(index);
      const unionBounds=(items:typeof sorted)=>({
        left:Math.min(...items.map(item=>item.bounds.left)),top:Math.min(...items.map(item=>item.bounds.top)),
        right:Math.max(...items.map(item=>item.bounds.right)),bottom:Math.max(...items.map(item=>item.bounds.bottom))
      });
      const a=unionBounds(first),b=unionBounds(second);
      const areaA=Math.max(.0001,a.right-a.left)*Math.max(.0001,a.bottom-a.top);
      const areaB=Math.max(.0001,b.right-b.left)*Math.max(.0001,b.bottom-b.top);
      const balance=Math.abs(first.reduce((sum,item)=>sum+item.items.length,0)-second.reduce((sum,item)=>sum+item.items.length,0))/selected.length;
      const gap=axis==="x"?Math.max(0,b.left-a.right):Math.max(0,b.top-a.bottom);
      const cost=areaA+areaB+balance*balance*.12-gap*.025;
      if(!best||cost<best.cost)best={axis,index,cost};
    }
  }
  if(!best)return [region];
  const sorted=[...clusters].sort((a,b)=>best!.axis==="x"?a.cx-b.cx:a.cy-b.cy);
  const first=sorted.slice(0,best.index).flatMap(cluster=>cluster.items);
  const second=sorted.slice(best.index).flatMap(cluster=>cluster.items);
  if(!first.length||!second.length)return [region];
  const build=(items:ExportObject[],index:number):TacticalExportRegion=>{
    const bounds=items.map(getStratMeetExportObjectBounds);
    const padding=.035;
    return {
      id:region.id+"-split-"+index,
      label:region.label+" · View "+index,
      objectIds:items.map(item=>item.id),
      bounds:{
        left:clamp(Math.min(...bounds.map(value=>value.left))-padding,0,1),
        top:clamp(Math.min(...bounds.map(value=>value.top))-padding,0,1),
        right:clamp(Math.max(...bounds.map(value=>value.right))+padding,0,1),
        bottom:clamp(Math.max(...bounds.map(value=>value.bottom))+padding,0,1),
      },
    };
  };
  return [build(first,1),build(second,2)];
}

export function canCombineStratMeetExportRegions(regions:TacticalExportRegion[]):boolean {
  if(regions.length<2)return false;
  const bounds=regions.map(region=>region.bounds);
  const left=Math.min(...bounds.map(value=>value.left)),top=Math.min(...bounds.map(value=>value.top));
  const right=Math.max(...bounds.map(value=>value.right)),bottom=Math.max(...bounds.map(value=>value.bottom));
  const unionWidth=Math.max(0,right-left),unionHeight=Math.max(0,bottom-top);
  const unionArea=unionWidth*unionHeight;
  const sourceArea=bounds.reduce((sum,value)=>sum+Math.max(0,value.right-value.left)*Math.max(0,value.bottom-value.top),0);
  const aspect=Math.max(unionWidth,unionHeight)/Math.max(.001,Math.min(unionWidth,unionHeight));
  // Combining is allowed only when the union remains a compact, readable page.
  // Very elongated or whitespace-heavy combinations stay as separate details.
  return unionWidth<=.55&&unionHeight<=.55&&unionArea<=.24&&aspect<=4.2&&sourceArea>0&&unionArea/sourceArea<=3.2;
}
export function combineStratMeetExportRegions(regions:TacticalExportRegion[],label?:string):TacticalExportRegion {
  if(!canCombineStratMeetExportRegions(regions))throw new Error("These regions are too far apart to combine without losing tactical readability. Keep them as separate detail views.");
  const bounds=regions.map(region=>region.bounds);
  return {
    id:"combined-"+regions.map(region=>region.id).sort().join("-"),
    label:label??regions.map(region=>region.label).join(" + "),
    objectIds:[...new Set(regions.flatMap(region=>region.objectIds))],
    bounds:{
      left:Math.min(...bounds.map(value=>value.left)),
      top:Math.min(...bounds.map(value=>value.top)),
      right:Math.max(...bounds.map(value=>value.right)),
      bottom:Math.max(...bounds.map(value=>value.bottom)),
    },
  };
}

export function createStratMeetExportDetailViews(objects:ExportObject[],regions:TacticalExportRegion[],maxObjectsPerView=18):TacticalExportRegion[] {
  const output:TacticalExportRegion[]=[];
  const visit=(region:TacticalExportRegion,depth:number)=>{
    if(region.objectIds.length<=maxObjectsPerView||depth>=4){output.push(region);return;}
    const split=splitStratMeetExportRegion(region,objects);
    if(split.length!==2||split[0].objectIds.length===region.objectIds.length||split[1].objectIds.length===region.objectIds.length){output.push(region);return;}
    if(split[0].bounds.left===split[1].bounds.left&&split[0].bounds.right===split[1].bounds.right
      &&split[0].bounds.top===split[1].bounds.top&&split[0].bounds.bottom===split[1].bounds.bottom){output.push(region);return;}
    visit(split[0],depth+1);visit(split[1],depth+1);
  };
  for(const region of regions)visit(region,0);
  return output.map((region,index)=>({...region,id:"detail-"+(index+1),regionNumber:index+1}));
}


export function attachCrossRegionTacticalContext(objects:ExportObject[],regions:TacticalExportRegion[]):TacticalExportRegion[] {
  return regions.map(region=>{
    const ids=new Set(region.objectIds);
    const bounds={...region.bounds};
    const includeFootprint=(item:ExportObject)=>{
      const footprint=getStratMeetExportObjectBounds(item);
      bounds.left=Math.max(0,Math.min(bounds.left,footprint.left));
      bounds.top=Math.max(0,Math.min(bounds.top,footprint.top));
      bounds.right=Math.min(1,Math.max(bounds.right,footprint.right));
      bounds.bottom=Math.min(1,Math.max(bounds.bottom,footprint.bottom));
    };
    for(const id of ids){const existing=objects.find(item=>item.id===id);if(existing)includeFootprint(existing);}
    let routeContinuationCount=0;
    const routeIds:string[]=[];
    const routeContinuationPoints:Array<{x:number;y:number;angle:number}>=[];
    for(const item of objects){
      if(ids.has(item.id))continue;
      const semanticLabel=item.regionLabel?.trim()??"";
      if(semanticLabel&&region.label&&!region.label.startsWith(semanticLabel)&&!region.label.split(" + ").includes(semanticLabel))continue;
      const footprint=getStratMeetExportObjectBounds(item);
      if(item.kind==="route"||item.kind==="draw"){
        if(pathIntersectsBounds(item,region.bounds)){
          ids.add(item.id);
          includeFootprint(item);
          routeIds.push(item.id);
          const crossings=getPathBoundaryIntersections(item,region.bounds);
          if(crossings.length){routeContinuationPoints.push(...crossings);routeContinuationCount++;}
        }
        continue;
      }
      if(!overlaps(footprint,region.bounds))continue;
      ids.add(item.id);
      includeFootprint(item);
    }
    return {...region,objectIds:[...ids],bounds,routeContinuationCount,routeIds,routeContinuationPoints};
  });
}
