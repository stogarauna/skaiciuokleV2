import type {Screen} from './project.ts';
import type {Box, SplitAxis} from './map-layout.ts';
import type {SignalSettings, SignalOutputSettings} from './signal.ts';

function spans(length: number, count: number, capacity: number) {
 const spans: {start: number; size: number}[] = [];
 // Balance a tight fit, keeping full-width strips for looser automatic layouts.
 const fillToLimit = count === Math.ceil(length / capacity) && Math.ceil(length/count) < capacity;
 const base = Math.floor(length / count);
 const remainder = length % count;
 let start = 0;
 for (let i = 0; i < count; i++) {
  const size = fillToLimit ? Math.min(capacity, length - start) : base + Number(i < remainder);
  spans.push({start, size});
  start += size;
 }
 return spans;
}

type Span = {start:number; size:number};

// A vertical cut may only land between physical cabinets. If rows are
// staggered, different row bands may need different cuts.
function cabinetSpans(length:number, capacity:number, blocked:Set<number>, requested?:number):Span[]|undefined {
 const cuts=Array.from({length:length+1},(_,c)=>c).filter(c=>!blocked.has(c));
 const last=cuts.length-1,unit=cuts[1];
 if(cuts.every((cut,index)=>cut===index*unit)){
  const unitsPerPart=Math.floor(capacity/unit);
  if(!unitsPerPart)return;
  const minimum=Math.ceil(last/unitsPerPart),count=requested??minimum;
  if(count<minimum||count>last)return;
  return spans(last,count,unitsPerPart).map(({start,size})=>({start:start*unit,size:size*unit}));
 }
 const minimum=new Array<number>(cuts.length).fill(Infinity);
 minimum[last]=0;
 for(let i=last-1;i>=0;i--){
  for(let j=i+1;j<=last && cuts[j]-cuts[i]<=capacity;j++)
   minimum[i]=Math.min(minimum[i],1+minimum[j]);
 }
 const count=requested??minimum[0];
 if(!Number.isFinite(count)||count<minimum[0]||count>last)return;
 const out:Span[]=[];
 let i=0;
 for(let n=0;n<count;n++){
  const remaining=count-n-1;
  const target=count===minimum[0]?cuts[i]+capacity:(n+1)*length/count;
  let best=-1;
  for(let j=i+1;j<=last && cuts[j]-cuts[i]<=capacity;j++){
   if(minimum[j]>remaining||last-j<remaining)continue;
   if(best<0||Math.abs(cuts[j]-target)<Math.abs(cuts[best]-target))best=j;
  }
  if(best<0)return;
  out.push({start:cuts[i],size:cuts[best]-cuts[i]});
  i=best;
 }
 return out;
}

function mixedSections(screen:Screen, maxCols:number, maxRows:number, across?:number) {
 const blocked=Array.from({length:screen.rows},()=>new Set<number>());
 for(const key of screen.mixed!.anchors){
  const [c,r]=key.split(',').map(Number);
  blocked[r].add(c+1);
 }
 const perRow=blocked.map(cuts=>cabinetSpans(screen.cols,maxCols,cuts));
 const minAcross=Math.max(...perRow.map(spans=>spans?.length??0));
 const bands:{row:Span;columns:Span[]}[]=[];
 if(perRow.some(spans=>!spans))return {bands,minAcross,issue:'Į išvesties plotį netelpa plačioji panelė.'};
 for(let r=0;r<screen.rows;){
  let cuts=new Set(blocked[r]);
  let columns=cabinetSpans(screen.cols,maxCols,cuts,across);
  if(!columns)return {bands:[],minAcross,issue:'Pasirinktas dalių skaičius kirstų fizinę panelę. Pakeiskite dalių skaičių arba išvesties plotį.'};
  let end=r+1;
  while(end<screen.rows && end-r<maxRows){
   const combined=new Set([...cuts,...blocked[end]]);
   const next=cabinetSpans(screen.cols,maxCols,combined,across);
   if(!next)break;
   cuts=combined;columns=next;end++;
  }
  bands.push({row:{start:r,size:end-r},columns});r=end;
 }
 return {bands,minAcross,issue:null};
}


// Equal divisions are defined in physical grid slots. Put extra whole
// columns/rows at the start, then move cuts off staggered wide cabinets.
export function balancedRegions(screen:Screen,count:number,axis:SplitAxis):Box[] {
 const across=axis==='grid'?2:axis==='x'?count:1;
 const down=count/across;
 if(across>screen.cols || down>screen.rows || !Number.isInteger(down))return [];
 const regions:Box[]=[];
 for(const row of spans(screen.rows,down,screen.rows)){
  const blocked=new Set<number>();
  for(const key of screen.mixed?.anchors??[]){
   const [c,r]=key.split(',').map(Number);
   if(r>=row.start && r<row.start+row.size)blocked.add(c+1);
  }
  const columns=blocked.size?cabinetSpans(screen.cols,screen.cols,blocked,across):spans(screen.cols,across,screen.cols);
  if(!columns)return [];
  for(const col of columns)regions.push({x:col.start,y:row.start,width:col.size,height:row.size});
 }
 return regions;
}

// When the final strip fits the preceding port, move the boundary to
// the start of that port. No port needs to cross two different outputs.
function useLastPort(screen:Screen,settings:SignalSettings,columns:Span[],rows:number,maxCols:number) {
 const prev=columns.at(-2),tail=columns.at(-1);
 if(!prev || !tail || screen.mixed || screen.removed.length || settings.routeMode==='manual' ||
  settings.manualRoutes || settings.output?.partsAcross!==undefined ||
  (settings.entryEdge && ['left','right'].includes(settings.entryEdge)))return;
 const fullTracks=Math.floor(settings.portCapacity/(rows*screen.panel.resX*screen.panel.resY));
 const limit=Math.min(fullTracks,settings.maxTracksPerPort??fullTracks);
 if(!limit || tail.size>=limit)return;
 const ports=Math.ceil(prev.size/limit);
 // rectangularRoutes distributes columns as evenly as possible.
 const last=Math.floor(prev.size/ports);
 if(ports<2 || last+tail.size>Math.min(limit,maxCols) || Math.ceil((prev.size-last)/limit)!==ports-1)return;
 prev.size-=last;
 tail.start-=last;
 tail.size+=last;
}

export function signalRegions(screen:Screen,settings:SignalSettings,output:SignalOutputSettings) {
 const {resX,resY}=screen.panel;
 const regions:Box[]=[];
 const maxCols = Math.floor(output.width / resX);
 const maxRows = Math.floor(output.height / resY);
 if (maxCols === 0 || maxRows === 0) {
  return {regions, issue: `Į pasirinktą raišką netelpa viena ${resX} × ${resY} px panelė.`, minAcross: 0};
 }
 const mixed=screen.mixed?mixedSections(screen,maxCols,maxRows,output.partsAcross):null;
 const minAcross = mixed?.minAcross??Math.ceil(screen.cols / maxCols);
 if(mixed?.issue)return {regions,minAcross,issue:mixed.issue};
 const across = output.partsAcross ?? minAcross;
 if (across < minAcross || across > screen.cols) {
  return {
   regions, minAcross,
   issue: across < minAcross
    ? `Į ${output.width} × ${output.height} px telpa iki ${maxCols} stulp. vienoje dalyje. Pasirinkite bent ${minAcross} dalis per plotį.`
    : `Ekranas turi ${screen.cols} stulp. Pasirinkite iki ${screen.cols} dalių per plotį.`
  };
 }

 const rows = spans(screen.rows, Math.ceil(screen.rows / maxRows), maxRows);
 const bands = mixed?.bands ?? rows.map(row=>{
  const columns = spans(screen.cols, across, maxCols);
  useLastPort(screen,settings,columns,row.size,maxCols);
  return {row,columns};
 });
 for(const band of bands)for(const col of band.columns)regions.push({
  x:col.start, y:band.row.start, width:col.size, height:band.row.size
 });
 return {regions,issue:null,minAcross};
}

export const regionKey=(box:Box)=>[box.x,box.y,box.width,box.height].join(',');
