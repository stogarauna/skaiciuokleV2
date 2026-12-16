import type {Project,Screen} from './project.ts';
import {automaticRegions,balancedRegions} from './panel-divisions.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {
 defaultMap, mapRegions, maxMapOutputs, outputDimensions, outputLayout, packItems, screenOutputItems, validRegions, withMapPositions,
 type Box, type MapItem, type MapPosition, type MapSettings
} from './map-layout.ts';
import {signalOutputs} from './signal-output.ts';
import {signalPartKey, type Cell} from './signal.ts';

export const wholeGrid = (s:Screen):Box => ({x:0,y:0,width:s.cols,height:s.rows});

function contains(outer:Box,inner:Box){
 return outer.x<=inner.x && outer.y<=inner.y &&
  inner.x+inner.width<=outer.x+outer.width && inner.y+inner.height<=outer.y+outer.height;
}

export function sourceRegions(screen:Screen):Box[] {
 const regions=mapRegions(screen);
 return regions.length?regions:[wholeGrid(screen)];
}

// Expand the entire edge when the selection touches a two-slot cabinet.
// A staggered row can require another expansion on the next pass.
export function snapRegion(screen:Screen,box:Box):Box {
 let left=box.x,right=box.x+box.width;
 const blocked=new Set<number>();
 for(const anchor of screen.mixed?.anchors??[]){
  const [col,row]=anchor.split(',').map(Number);
  if(row>=box.y && row<box.y+box.height)blocked.add(col+1);
 }
 while(blocked.has(left))left--;
 while(blocked.has(right))right++;
 return {...box,x:left,width:right-left};
}

function subtract(box:Box,selection:Box):Box[]{
 const x=Math.max(box.x,selection.x),y=Math.max(box.y,selection.y);
 const right=box.x+box.width,bottom=box.y+box.height;
 const endX=Math.min(right,selection.x+selection.width),endY=Math.min(bottom,selection.y+selection.height);
 if(endX<=x || endY<=y)return [box];
 // Top and bottom retain their full widths so unrelated rows aren't cut.
 return [
  {...box,height:y-box.y},
  {x:box.x,y,width:x-box.x,height:endY-y},
  {x:endX,y,width:right-endX,height:endY-y},
  {...box,y:endY,height:bottom-endY}
 ].filter(piece=>piece.width>0 && piece.height>0);
}

export function cutRegions(screen:Screen,selection:Box){
 const cut=snapRegion(screen,selection);
 const cabinets=cabinetPositions(screen);
 const installed=cabinets.filter(({c,r})=>c>=cut.x && c<cut.x+cut.width && r>=cut.y && r<cut.y+cut.height);
 if(!installed.length)throw Error('Pažymėtoje srityje nėra panelių.');
 if(installed.length===cabinets.length)throw Error('Pažymėkite mažesnę ekrano dalį.');
 const regions=sourceRegions(screen).flatMap(box=>subtract(box,cut));
 regions.push(cut);
 regions.sort((a,b)=>a.y-b.y||a.x-b.x);
 return {regions,index:regions.indexOf(cut)};
}

// A route is local to its part. Translate via the physical grid and start a
// new port whenever a path crosses a cut, keeping the cabinet order intact.
function transferRoutes(before:Screen,after:Screen,regions:Box[]){
 const routes=before.signal?.manualRoutes;
 if(!routes || !after.signal)return after;
 const owners=new Map<number,Box>();
 for(const box of regions){
  for(let r=box.y;r<box.y+box.height;r++){
   for(let c=box.x;c<box.x+box.width;c++)owners.set(r*before.cols+c,box);
  }
 }
 const next:Record<string,Cell[][]>={};
 const {parts}=signalOutputs(before);
 if(!parts.some(part=>routes[signalPartKey(part)]?.length))return after;
 for(const part of parts){
  for(const port of routes[signalPartKey(part)]??[]){
   let previous:Box|undefined;
   let run:Cell[]=[];
   for(const cell of port){
    const c=part.column+cell.c,r=part.row+cell.r;
    if(cell.c>=part.screen.cols || cell.r>=part.screen.rows)continue;
    const owner=owners.get(r*before.cols+c);
    if(!owner)continue;
    if(previous!==owner){
     const key=[owner.x,owner.y,owner.width,owner.height].join(',');
     run=[];
     (next[key]??=[]).push(run);
     previous=owner;
    }
    run.push({c:c-owner.x,r:r-owner.y});
   }
  }
 }
 return {...after,signal:{...after.signal,manualRoutes:next}};
}

function address(item:MapItem):MapPosition {
 return {output:item.output,x:item.x,y:item.y};
}

function share(before:Screen,regions:Box[],positions:MapPosition[],position:MapPosition){
 const next:Screen={...before,pixelMap:{...before.pixelMap,position,outByRegion:undefined,
  split:{axis:'manual',regions,positions}}};
 if(next.signal?.output)next.signal={...next.signal,output:undefined};
 return transferRoutes(before,next,regions);
}

// Saved projects used to store two independent splits. Keep OUT addresses
// and translate their existing signal paths to the new whole-cabinet cuts.
export function shareSavedSplits(project:Project){
 const legacy=(s:Screen)=>s.pixelMap?.split && s.pixelMap.split.axis!=='manual';
 if(!project.screens.some(legacy))return project;
 const items=outputLayout(project.screens,project.pixelMap??defaultMap);
 const screens=project.screens.map(s=>{
  if(!legacy(s))return s;
  const regions=mapRegions(s);
  if(regions.length<2)return s;
  const positions=items.filter(p=>p.screen===s).map(address);
  return share(s,regions,positions,s.pixelMap?.position??positions[0]);
 });
 return {...project,screens};
}

export function placeRegions(screens:Screen[],settings:MapSettings,id:string,regions:Box[]){
 const index=screens.findIndex(s=>s.id===id);
 const before=screens[index];
 if(!before || !validRegions(before,regions))throw Error('Dalių ribos turi sutapti su panelių kraštais.');
 const current=outputLayout(screens,settings);
 const frozen=withMapPositions(screens,current);
 const existing=current.filter(p=>p.screen.id===id);
 const first=existing[0];
 const position=before.pixelMap?.position??address(first);
 frozen[index]=share(before,regions,regions.map(()=>position),position);
 const pieces=screenOutputItems(frozen[index],index,true);
 const others=current.filter(p=>p.screen.id!==id);
 // Keep each fragment where its pixels were. Repack only pieces which
 // previously extended outside an OUT or combine several separate sources.
 for(const item of pieces){
  const source={x:item.part!.sourceX,y:item.part!.sourceY,width:item.width,height:item.height};
  const parent=existing.find(p=>contains({x:p.part?.sourceX??0,y:p.part?.sourceY??0,width:p.width,height:p.height},source));
  if(!parent)continue;
  const x=parent.x+source.x-(parent.part?.sourceX??0);
  const y=parent.y+source.y-(parent.part?.sourceY??0);
  const size=outputDimensions(settings,parent.output);
  if(x+item.width<=size.width && y+item.height<=size.height)Object.assign(item,{x,y,output:parent.output});
 }
 return withMapPositions(frozen,packItems([...others,...pieces],settings,first.output));
}

export function joinRoutes(before:Screen,after:Screen){
 return transferRoutes(before,after,[wholeGrid(after)]);
}

// A 4096-wide output can sometimes replace two UHD outputs. Offer the
// change explicitly and never resize an output belonging to another wall.
export function stripPreset(project:Project,screen:Screen){
 const settings=project.pixelMap??defaultMap;
 const {resX,resY}=screen.panel;
 const across=Math.floor(4096/resX);
 if(!across || screen.cols<=across)return;
 const count=Math.ceil(screen.cols/across),height=screen.rows*resY;
 if(height*count>2160 || Math.ceil(screen.cols/count)*resX<=3840)return;
 const regions=automaticRegions(screen,count,'x',across);
 if(!regions.length || regions.some(box=>box.width>across))return;
 const layout=outputLayout(project.screens,settings);
 const items=layout.filter(p=>p.screen.id===screen.id);
 const taken=new Set(layout.filter(p=>p.screen.id!==screen.id).map(p=>p.output));
 const output=items.find(p=>!taken.has(p.output))?.output ??
  Array.from({length:maxMapOutputs},(_,i)=>i+1).find(n=>!taken.has(n)&&!settings.outputs?.some(o=>o.id===n));
 if(!output)return;
 const size=outputDimensions(settings,output);
 const isStack=size.width>=4096 && size.height>=count*height && items.length===count &&
  items.every((p,i)=>p.output===output&&p.x===0&&p.y===i*height&&p.height===height);
 if(isStack&&items.every((p,i)=>p.width===regions[i].width*resX))return;
 // Only reapply a previous automatic stack on explicit recalculation.
 // Arbitrary cuts, moved parts and hand-drawn signal paths stay untouched.
 const balanced=balancedRegions(screen,count,'x');
 const replacesBalancedStack=isStack && !screen.signal?.routeMode && !screen.signal?.manualRoutes &&
  items.every((p,i)=>p.part?.sourceX===balanced[i].x*resX && p.width===balanced[i].width*resX);
 const width=Math.max(4096,size.width),outHeight=replacesBalancedStack?size.height:Math.max(2160,size.height);
 if(width*outHeight>67108864)return;
 const positions=regions.map((_,i)=>({output,x:0,y:i*height}));
 return {regions,positions,replacesBalancedStack,definition:{id:output,width,height:outHeight},
  label:`Sutalpinti į OUT ${output} · ${width} × ${outHeight} px`,
  description:regions.map(r=>r.width).join(' + ')+` stulp. · ${count} × ${height} px`};
}

export function stackStrips(project:Project,screen:Screen,preset:NonNullable<ReturnType<typeof stripPreset>>):Project{
 const {regions,positions,definition}=preset;
 const settings=project.pixelMap??defaultMap;
 const outputs=[...(settings.outputs??[]).filter(o=>o.id!==definition.id),definition];
 const screens=placeRegions(project.screens,settings,screen.id,regions).map(s=>s.id!==screen.id?s:{
  ...s,pixelMap:{...s.pixelMap,split:{axis:'manual' as const,regions,positions}}
 });
 return {...project,screens,pixelMap:{...settings,outputs}};
}
