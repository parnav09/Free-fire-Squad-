export type ExportPoint = { x:number; y:number };
export type ExportObject = {
  id:string; kind:string; x:number; y:number; label?:string; layer?:string; groupId?:string; regionLabel?:string;
  points?:ExportPoint[]; width?:number; size?:number; imageWidth?:number; imageHeight?:number; visible?:boolean; rotation?:number;
};
export type ExportBounds = { left:number; top:number; right:number; bottom:number };
export type TacticalExportRegion = { id:string; label:string; objectIds:string[]; bounds:ExportBounds };
export type StratMeetExportLayerSnapshot = {
  implemented:boolean; visible:boolean; objects:ExportObject[];
  render:(context:CanvasRenderingContext2D,canvas:HTMLCanvasElement,objects:ExportObject[])=>void;
};
export type StratMeetExportLayerAdapter = {
  id:string; label:string; getSnapshot:()=>StratMeetExportLayerSnapshot;
};
const exportLayerAdapters=new Map<string,StratMeetExportLayerAdapter>();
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
export function getStratMeetExportLayerSnapshots():Array<StratMeetExportLayerAdapter&StratMeetExportLayerSnapshot> {
  const snapshots:Array<StratMeetExportLayerAdapter&StratMeetExportLayerSnapshot>=[];
  for(const adapter of exportLayerAdapters.values()){
    const snapshot=adapter.getSnapshot();
    if(!snapshot.implemented||!snapshot.visible||typeof snapshot.render!=="function"||!snapshot.objects.length)continue;
    snapshots.push({...adapter,...snapshot,objects:snapshot.objects.filter(item=>item.visible!==false)});
  }
  return snapshots;
}

const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
const overlaps=(a:ExportBounds,b:ExportBounds)=>a.left<=b.right&&a.right>=b.left&&a.top<=b.bottom&&a.bottom>=b.top;

function objectBounds(item:ExportObject):ExportBounds {
  let points=[{x:item.x,y:item.y},...(item.points??[])];
  if(item.rotation){
    const radians=item.rotation*Math.PI/180;
    points=points.map(point=>{const dx=point.x-item.x,dy=point.y-item.y;return{x:item.x+dx*Math.cos(radians)-dy*Math.sin(radians),y:item.y+dx*Math.sin(radians)+dy*Math.cos(radians)};});
  }
  const baseRadius=item.kind==="image"
    ? .055*Math.hypot(item.imageWidth??1,item.imageHeight??1)
    : item.kind==="text"
      ? Math.max(.035,Math.min(.16,(item.label?.length??8)*.0045))
      : item.kind==="route"||item.kind==="draw"
        ? Math.max(.012,(item.width??3)/1800)
        : .025*Math.max(1,item.size??1);
  const radius=Math.max(baseRadius,Math.min(.18,(item.label?.length??0)*.004));
  const stroke=(item.kind==="route"||item.kind==="draw"||item.kind==="shape"||item.kind==="zone")
    ? Math.max(.003,(item.width??3)/2200) : 0;
  return {
    left:clamp(Math.min(...points.map(point=>point.x))-radius-stroke,0,1),
    top:clamp(Math.min(...points.map(point=>point.y))-radius-stroke,0,1),
    right:clamp(Math.max(...points.map(point=>point.x))+radius+stroke,0,1),
    bottom:clamp(Math.max(...points.map(point=>point.y))+radius+stroke,0,1),
  };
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
  const eligible=objects.filter(item=>item.visible!==false&&!(["route","draw"].includes(item.kind)&&(()=>{
    const points=[{x:item.x,y:item.y},...(item.points??[])];
    if(points.length<2)return false;
    const width=Math.max(...points.map(point=>point.x))-Math.min(...points.map(point=>point.x));
    const height=Math.max(...points.map(point=>point.y))-Math.min(...points.map(point=>point.y));
    return Math.max(width,height)>.32;
  })()));
  if(!eligible.length)return [];
  const objectBoundsList=eligible.map(objectBounds);
  const clusterBounds=objectBoundsList.map(raw=>{
    const tolerance=.02;
    return {left:clamp(raw.left-tolerance,0,1),top:clamp(raw.top-tolerance,0,1),right:clamp(raw.right+tolerance,0,1),bottom:clamp(raw.bottom+tolerance,0,1)};
  });
  const parent=eligible.map((_,index)=>index);
  const find=(index:number):number=>parent[index]===index?index:(parent[index]=find(parent[index]));
  const union=(a:number,b:number)=>{const rootA=find(a),rootB=find(b);if(rootA!==rootB)parent[rootB]=rootA;};
  for(let i=0;i<eligible.length;i++)for(let j=i+1;j<eligible.length;j++){
    if(overlaps(clusterBounds[i],clusterBounds[j]))union(i,j);
  }
  const groups=new Map<number,number[]>();
  eligible.forEach((_,index)=>{const root=find(index);groups.set(root,[...(groups.get(root)??[]),index]);});
  return [...groups.values()].map((indices,index)=>{
    const selected=indices.map(i=>eligible[i]);
    const selectedBounds=indices.map(i=>objectBoundsList[i]);
    const explicitLabels=[...new Set(selected.map(item=>item.regionLabel?.trim()).filter((label):label is string=>Boolean(label)))];
    return {
      id:"region-"+(index+1),
      label:explicitLabels.length===1?explicitLabels[0]:"",
      objectIds:selected.map(item=>item.id),
      bounds:(()=>{
        const padding=.045;
        return {
          left:clamp(Math.min(...selectedBounds.map(value=>value.left))-padding,0,1),
          top:clamp(Math.min(...selectedBounds.map(value=>value.top))-padding,0,1),
          right:clamp(Math.max(...selectedBounds.map(value=>value.right))+padding,0,1),
          bottom:clamp(Math.max(...selectedBounds.map(value=>value.bottom))+padding,0,1),
        };
      })(),
    };
  }).sort((a,b)=>a.bounds.top-b.bounds.top||a.bounds.left-b.bounds.left)
    .map((region,index)=>({...region,id:"region-"+(index+1),label:region.label||"Tactical Area "+String(index+1).padStart(2,"0")}));
}

export function createStratMeetOverviewPage(overview:HTMLCanvasElement,regions:TacticalExportRegion[],mapName=""):HTMLCanvasElement {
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
    context.fillText(String(index+1).padStart(2,"0"),centerX,centerY);
    context.restore();
  });
  return page;
}

export function createStratMeetDetailPage(overview:HTMLCanvasElement,region:TacticalExportRegion,mapName=""):HTMLCanvasElement {
  const page=document.createElement("canvas");
  page.width=1200;page.height=825;
  const context=page.getContext("2d");
  if(!context)throw new Error("Export detail renderer is unavailable.");
  context.fillStyle="#070b13";context.fillRect(0,0,page.width,page.height);
  context.fillStyle="#eaf4ff";context.font="700 30px system-ui, sans-serif";
  context.fillText(region.label,48,56);
  context.fillStyle="#91a4bf";context.font="500 15px system-ui, sans-serif";
  context.fillText("STRAT MEET · "+(mapName?mapName.toUpperCase()+" · ":"")+"REGIONAL TACTICAL DETAIL",48,84);
  const sourceX=Math.floor(region.bounds.left*overview.width);
  const sourceY=Math.floor(region.bounds.top*overview.height);
  const sourceW=Math.max(1,Math.ceil((region.bounds.right-region.bounds.left)*overview.width));
  const sourceH=Math.max(1,Math.ceil((region.bounds.bottom-region.bounds.top)*overview.height));
  const frame={x:36,y:108,width:1128,height:675};
  const scale=Math.min(frame.width/sourceW,frame.height/sourceH);
  const drawW=sourceW*scale,drawH=sourceH*scale;
  const dx=frame.x+(frame.width-drawW)/2,dy=frame.y+(frame.height-drawH)/2;
  context.fillStyle="#0d1625";context.fillRect(frame.x,frame.y,frame.width,frame.height);
  context.drawImage(overview,sourceX,sourceY,sourceW,sourceH,dx,dy,drawW,drawH);
  context.strokeStyle="rgba(112,216,237,.55)";context.lineWidth=1.5;context.strokeRect(frame.x,frame.y,frame.width,frame.height);
  return page;
}

export function composeStratMeetSmartPng(overview:HTMLCanvasElement,detailPages:HTMLCanvasElement[],targetWidth=Math.max(2048,overview.width),regions:TacticalExportRegion[]=[],mapName=""):HTMLCanvasElement {
  const width=Math.max(1,Math.floor(targetWidth));
  const overviewHeight=Math.max(1,Math.round(overview.height*(width/overview.width))),scale=width/2048;
  const gap=32,header=132,overviewGap=48,columns=width<1440?1:2;
  const cardWidth=columns===1?width-96:Math.floor((width-144-gap)/2),cardHeight=Math.round(cardWidth*.70);
  const rows=Math.ceil(detailPages.length/columns);
  const height=header+overviewHeight+overviewGap+(detailPages.length?rows*(cardHeight+gap)+48:48);
  if(width*height>48_000_000||height>24000)throw new Error("This tactical plan is too large for one PNG. Choose PDF to preserve every detail across pages.");
  const output=document.createElement("canvas");output.width=width;output.height=height;
  const context=output.getContext("2d");
  if(!context)throw new Error("Smart export composition is unavailable.");
  context.fillStyle="#070b13";context.fillRect(0,0,width,height);
  context.fillStyle="#eaf4ff";context.font="700 42px system-ui, sans-serif";context.fillText("STRAT MEET · "+(mapName?mapName.toUpperCase()+" · ":"")+"TACTICAL PLAN",64,62);
  context.fillStyle="#91a4bf";context.font="500 20px system-ui, sans-serif";context.fillText("FULL MAP OVERVIEW"+(detailPages.length?"  ·  "+detailPages.length+" REGIONAL DETAILS":""),64,100);
  context.drawImage(overview,0,header,width,overviewHeight);
  if(detailPages.length){
    const top=header+overviewHeight+overviewGap;
    regions.forEach((region,index)=>{
      const column=index%columns,row=Math.floor(index/columns),targetX=48+column*(cardWidth+gap)+cardWidth/2,targetY=top+row*(cardHeight+gap);
      const sourceX=(region.bounds.left+region.bounds.right)/2*width,sourceY=header+(region.bounds.top+region.bounds.bottom)/2*overviewHeight;
      context.beginPath();context.moveTo(sourceX,sourceY);context.bezierCurveTo(sourceX,sourceY+28*scale,targetX,targetY-36*scale,targetX,targetY);
      context.strokeStyle="rgba(112,216,237,.28)";context.lineWidth=Math.max(1.5,width/1400);context.stroke();
    });
    detailPages.forEach((page,index)=>{
      const column=index%columns,row=Math.floor(index/columns),x=48+column*(cardWidth+gap),y=top+row*(cardHeight+gap);
      context.drawImage(page,x,y,cardWidth,cardHeight);
      context.strokeStyle="rgba(112,216,237,.38)";context.lineWidth=2;context.strokeRect(x,y,cardWidth,cardHeight);
    });
  }
  return output;
}

const encoder=new TextEncoder();
const ascii=(value:string)=>encoder.encode(value).buffer as ArrayBuffer;

export async function createStratMeetPdfBlob(pages:HTMLCanvasElement[],onPageProgress?:(completed:number,total:number)=>void):Promise<Blob> {
  if(!pages.length)throw new Error("There are no export pages.");
  const images:ArrayBuffer[]=[];
  for(const page of pages){
    const blob=await new Promise<Blob|null>((resolve,reject)=>{try{page.toBlob(resolve,"image/jpeg",.9);}catch(error){reject(error);}});
    if(!blob||blob.size===0||blob.type!=="image/jpeg")throw new Error("A PDF page could not be encoded.");
    const bitmap=await createImageBitmap(blob);
    const valid=bitmap.width===page.width&&bitmap.height===page.height;bitmap.close();
    if(!valid)throw new Error("A PDF page failed image validation.");
    images.push(await blob.arrayBuffer());
    onPageProgress?.(images.length,pages.length);
  }
  const pageCount=pages.length,objects:ArrayBuffer[][]=[];
  const pageIds=pages.map((_,index)=>3+index*3);
  objects[1]=[ascii("<< /Type /Catalog /Pages 2 0 R >>")];
  objects[2]=[ascii("<< /Type /Pages /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] /Count "+pageCount+" >>")];
  pages.forEach((page,index)=>{
    const pageId=pageIds[index],contentId=pageId+1,imageId=pageId+2;
    const scale=Math.min(842/page.width,595/page.height),drawW=page.width*scale,drawH=page.height*scale,x=(842-drawW)/2,y=(595-drawH)/2;
    const stream=ascii("q "+drawW.toFixed(3)+" 0 0 "+drawH.toFixed(3)+" "+x.toFixed(3)+" "+y.toFixed(3)+" cm /Im0 Do Q");
    objects[pageId]=[ascii("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 "+imageId+" 0 R >> >> /Contents "+contentId+" 0 R >>")];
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
  const trailer=ascii(xref+"trailer\n<< /Size "+objects.length+" /Root 1 0 R >>\nstartxref\n"+xrefOffset+"\n%%EOF");
  parts.push(trailer);
  return new Blob(parts,{type:"application/pdf"});
}
