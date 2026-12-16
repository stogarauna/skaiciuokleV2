import type {Screen} from './project.ts';
import type {Box, SplitAxis} from './map-layout.ts';
import {defaultSignalSettings,type SignalSettings,type SignalOutputSettings} from './signal.ts';
import {portWidths,returnsToTop,verticalEntry} from './signal-blocks.ts';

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

function columnLimit(screen:Screen,settings:SignalSettings,rows:number){
 const capacity=Math.floor(settings.portCapacity/(rows*screen.panel.resX*screen.panel.resY));
 return Math.min(capacity,settings.maxTracksPerPort??capacity);
}

// In a split wall prefer full down-and-back column pairs, even when the
// pixel budget would allow one extra column on each port (e.g. at 50 Hz).
export function stripColumnLimit(screen:Screen,settings:SignalSettings,rows:number){
 const limit=columnLimit(screen,settings,rows);
 if(limit<2||rows<2||screen.mixed?.anchors.length||screen.removed.length||
  settings.routeMode==='manual'||verticalEntry(settings)!=='top')return;
 return limit-limit%2;
}

// Divide pairs of columns, leaving the unpaired column in the last strip.
// The same boundaries must be used for Pixel Map and the signal plan.
function preferTopBackups(screen:Screen,settings:SignalSettings,rows:number,maxCols:number,columns:Span[],rowStart?:number){
 if(screen.mixed?.anchors.length || screen.removed.length || columns.length<2)return columns;
 const count=columns.length;
 const pairs=Math.ceil(screen.cols/2);
 if(pairs<count)return columns;
 const paired=spans(pairs,count,pairs).map(({start,size},i)=>({
  start:start*2,size:size*2-(i===count-1?screen.cols%2:0)
 }));
 if(paired.some(col=>col.size>maxCols)||paired.every((col,i)=>col.size===columns[i].size))return columns;
 // Saved coordinates and manual paths are keyed by the original rectangle.
 // Keep their partition even if the preferred cable direction later changes.
 if(rowStart!==undefined){
  const saved=(spans:Span[])=>spans.filter(col=>{
   const key=[col.start,rowStart,col.size,rows].join(',');
   return settings.manualRoutes?.[key] || settings.output?.positions?.[key] || screen.pixelMap?.outByRegion?.[key];
  }).length;
  const a=saved(columns),b=saved(paired);
  if(a!==b)return b>a?paired:columns;
 }else if(settings.routeMode==='manual'||settings.manualRoutes)return columns;
 const entry=verticalEntry(settings);
 const limit=stripColumnLimit(screen,settings,rows)??columnLimit(screen,settings,rows);
 if(!entry || limit<2 || rows<=1)return columns;
 function score(spans:Span[],side:'top'|'bottom'){
  const widths=spans.flatMap(col=>portWidths(col.size,limit,side));
  return {ports:widths.length,lower:widths.filter(w=>!returnsToTop(w,side)).length,
   firstLower:widths.findIndex(w=>!returnsToTop(w,side))};
 }
 const current=score(columns,entry),next=score(paired,entry);
 const better=next.lower<current.lower || (next.lower===current.lower && next.firstLower>current.firstLower);
 return better && next.ports<=current.ports?paired:columns;
}

export function automaticRegions(screen:Screen,count:number,axis:SplitAxis,maxCols=Math.ceil(screen.cols/count)){
 const boxes=balancedRegions(screen,count,axis);
 if(axis!=='x'||!boxes.length)return boxes;
 const columns=preferTopBackups(screen,screen.signal??defaultSignalSettings,screen.rows,maxCols,
  boxes.map(box=>({start:box.x,size:box.width})));
 return columns.map(({start,size})=>({x:start,y:0,width:size,height:screen.rows}));
}

// When the final strip fits the preceding port, move the boundary to
// the start of that port. No port needs to cross two different outputs.
function useLastPort(screen:Screen,settings:SignalSettings,columns:Span[],rows:number,maxCols:number) {
 const prev=columns.at(-2),tail=columns.at(-1);
 if(!prev || !tail || screen.mixed || screen.removed.length || settings.routeMode==='manual' ||
  settings.manualRoutes || settings.output?.partsAcross!==undefined ||
  (settings.entryEdge && ['left','right'].includes(settings.entryEdge)))return;
 const limit=columnLimit(screen,settings,rows);
 if(!limit || tail.size>=limit)return;
 const widths=portWidths(prev.size,limit,verticalEntry(settings));
 const last=widths.at(-1)!;
 if(widths.length<2 || last+tail.size>Math.min(limit,maxCols) || Math.ceil((prev.size-last)/limit)!==widths.length-1)return;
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
 const mixed=screen.mixed?.anchors.length?mixedSections(screen,maxCols,maxRows,output.partsAcross):null;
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
  const base = spans(screen.cols, across, maxCols);
  // Keep the existing last-port packing for loose fits (e.g. five UHD strips).
  const columns=across===minAcross && Math.ceil(screen.cols/across)<maxCols
   ?base:preferTopBackups(screen,settings,row.size,Math.ceil(screen.cols/across),base,row.start);
  useLastPort(screen,settings,columns,row.size,maxCols);
  return {row,columns};
 });
 for(const band of bands)for(const col of band.columns)regions.push({
  x:col.start, y:band.row.start, width:col.size, height:band.row.size
 });
 return {regions,issue:null,minAcross};
}

export const regionKey=(box:Box)=>[box.x,box.y,box.width,box.height].join(',');
