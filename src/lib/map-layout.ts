import {automaticRegions,balancedRegions,signalRegions,regionKey} from './panel-divisions.ts';
import type {Screen} from './project.ts';

export type MapStyle = 'test' | 'technical';
export type MapOutput = {id:number; width:number; height:number};
const sceneScales = [1,2,4] as const;
export type SceneExportScale = typeof sceneScales[number];
export type MapSettings = {width:number; height:number; style:MapStyle; outputs?:MapOutput[]; sceneExportScale?:SceneExportScale};
// The editor may freeze an automatic preview while editing a different screen.
// Existing saved addresses without this flag are confirmed placements.
export type MapPosition = {output:number; x:number; y:number; suggested?:boolean};
export type SplitCount = 2 | 3 | 4;
export type SplitAxis = 'x' | 'y' | 'grid';
export type MapSplit =
 | {count:SplitCount; axis:SplitAxis; positions?:MapPosition[]}
 | {axis:'manual'; regions:Box[]; positions:MapPosition[]};
export type ScreenMap = {color?:string; secondaryColor?:string; position?:MapPosition; split?:MapSplit; outByRegion?:Record<string,MapPosition>};
export type Box = {x:number; y:number; width:number; height:number};
export type MapItem = Box & MapPosition & {screen:Screen; color:string;
 part?:{index:number;count:number;sourceX:number;sourceY:number}};
export const defaultMap:MapSettings = {width:3840,height:2160,style:'test'};
export const maxMapOutputs = 50;
const palette = ['#00cfc4','#ff981d','#ab78ff','#53bcff','#e95197','#88ca40'];

export function pixelMapDimensions(s:Screen) {
 return {width:s.cols*s.panel.resX,height:s.rows*s.panel.resY};
}
export function mapItemKey(item:MapItem) {return JSON.stringify([item.screen.id,item.part?.index??null]);}
export function mapItemName(item:MapItem) {
 return item.part?`${item.screen.name} · ${item.part.index+1}/${item.part.count}`:item.screen.name;
}
export function mapColor(s:Screen,index:number) {return s.pixelMap?.color ?? palette[index%palette.length];}
export function shadeMapColor(color:string,factor:number) {
 const channels=[1,3,5].map(start=>parseInt(color.slice(start,start+2),16));
 return '#'+channels.map(value=>Math.round(value*factor).toString(16).padStart(2,'0')).join('');
}
export function mapSecondaryColor(item:MapItem) {
 return item.screen.pixelMap?.secondaryColor ?? shadeMapColor(item.color,.4);
}
export function validMapSize(w:number,h:number) {
 return [w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=16384)&&w*h<=67108864;
}
export function sceneExportScales(size:MapSettings) {
 return sceneScales.filter(scale=>validMapSize(size.width*scale,size.height*scale));
}
export function sceneExportScale(size:MapSettings) {
 const available=sceneExportScales(size);
 if(size.sceneExportScale && available.includes(size.sceneExportScale))return size.sceneExportScale;
 // Default to an 8K-class image for common project formats, keeping the project's aspect ratio.
 return available.filter(scale=>Math.max(size.width,size.height)*scale<=8192).at(-1)??1;
}
export function validMapSettings(s:MapSettings) {
 if(!s || !validMapSize(s.width,s.height) || !['test','technical'].includes(s.style))return false;
 if(s.sceneExportScale!==undefined && !sceneScales.includes(s.sceneExportScale))return false;
 if(s.outputs===undefined)return true;
 if(!Array.isArray(s.outputs) || s.outputs.length>maxMapOutputs)return false;
 const ids=new Set<number>();
 for(const output of s.outputs){
  if(!output || !validOutputId(output.id) || ids.has(output.id) || !validMapSize(output.width,output.height))return false;
  ids.add(output.id);
 }
 return true;
}
function validOutputId(id:number) {
 return Number.isInteger(id) && id>=1 && id<=maxMapOutputs;
}
export function outputDimensions(settings:MapSettings,id:number) {
 const {width,height}=settings.outputs?.find(output=>output.id===id)??settings;
 return {width,height,style:settings.style};
}
export function mapOutputs(items:MapItem[],settings:MapSettings):number[] {
 const ids=new Set(settings.outputs?.map(output=>output.id));
 for(const item of items)if(item.output)ids.add(item.output);
 return ids.size?[...ids].sort((a,b)=>a-b):[1];
}
// Regions use source grid slots, including holes. OUT addresses use native pixels.
export function validRegions(screen:Screen,regions:Box[]) {
 if(!Array.isArray(regions)||regions.length<2||regions.length>screen.cols*screen.rows)return false;
 const owners=new Uint16Array(screen.cols*screen.rows);
 for(const [index,box] of regions.entries()){
  if(!box||![box.x,box.y,box.width,box.height].every(Number.isInteger)||
   box.x<0||box.y<0||box.width<1||box.height<1||box.x+box.width>screen.cols||box.y+box.height>screen.rows)return false;
  for(let r=box.y;r<box.y+box.height;r++){
   for(let c=box.x;c<box.x+box.width;c++){
    const slot=r*screen.cols+c;
    if(owners[slot])return false;
    owners[slot]=index+1;
   }
  }
 }
 if(owners.includes(0))return false;
 return !screen.mixed?.anchors.some(key=>{
  const [c,r]=key.split(',').map(Number),slot=r*screen.cols+c;
  return owners[slot]!==owners[slot+1];
 });
}
export function validScreenMap(s:ScreenMap,screen?:Screen) {
 if(!s || typeof s!=='object' || Array.isArray(s))return false;
 for(const color of [s.color,s.secondaryColor]){
  if(color!==undefined && (typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)))return false;
 }
 if(s.position!==undefined && !validPosition(s.position))return false;
 const byRegion=s.outByRegion;
 if(byRegion!==undefined && (!byRegion || typeof byRegion!=='object' || Array.isArray(byRegion) ||
   Object.entries(byRegion).some(([key,p])=>!/^\d{1,3},\d{1,3},\d{1,3},\d{1,3}$/.test(key)||!validPosition(p))))return false;
 const split=s.split;
 if(split===undefined)return true;
 if(split?.axis==='manual')return !!screen && validRegions(screen,split.regions) &&
  Array.isArray(split.positions)&&split.positions.length===split.regions.length&&Array.from(split.positions).every(validPosition);
 if(!split || !validSplitShape(split.count,split.axis))return false;
 return split.positions===undefined || (Array.isArray(split.positions) && split.positions.length===split.count &&
  Array.from(split.positions).every(validPosition));
}
function validPosition(p:MapPosition) {
 return !!p && validOutputId(p.output) && (p.suggested===undefined||typeof p.suggested==='boolean') && [p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=16384);
}
function validSplitShape(count:SplitCount,axis:SplitAxis) {
 return [2,3,4].includes(count) && (axis==='x' || axis==='y' || (axis==='grid' && count===4));
}
export function canSplitScreen(screen:Screen,count:1|SplitCount,axis:SplitAxis) {
 if(count===1)return true;
 if(!validSplitShape(count,axis))return false;
 return balancedRegions(screen,count,axis).length===count;
}
export function mapRegions(screen:Screen):Box[] {
 const split=screen.pixelMap?.split;
 if(split?.axis==='manual')return split.regions;
 if(split)return split.positions?balancedRegions(screen,split.count,split.axis):automaticRegions(screen,split.count,split.axis);
 const signal=screen.signal;
 if(!signal?.output)return [];
 return signalRegions(screen,signal,signal.output).regions;
}
export function screenOutputItems(screen:Screen,screenIndex:number,automatic=false):MapItem[] {
 const {width,height}=pixelMapDimensions(screen),color=mapColor(screen,screenIndex);
 const unplaced={output:0,x:0,y:0,...(automatic?{}:{suggested:true})},map=screen.pixelMap;
 const regions=mapRegions(screen);
 if(regions.length<2)return [{screen,color,width,height,...(!automatic&&map?.position||unplaced)}];
 const {resX,resY}=screen.panel;
 return regions.map((box,index)=>{
  const saved=map?.split?map.split.positions?.[index]:map?.outByRegion?.[regionKey(box)];
  return {screen,color,part:{index,count:regions.length,sourceX:box.x*resX,sourceY:box.y*resY},
   width:box.width*resX,height:box.height*resY,...(!automatic&&saved||unplaced)};
 });
}
function overlaps(a:Box,b:Box) {
 return a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height;
}
export function findOutputSpace(item:Pick<Box,'width'|'height'>,placed:Box[],size:Pick<Box,'width'|'height'>) {
 if(item.width>size.width || item.height>size.height)return;
 const xs=[...new Set([0,...placed.map(p=>p.x+p.width)])].sort((a,b)=>a-b);
 const ys=[...new Set([0,...placed.map(p=>p.y+p.height)])].sort((a,b)=>a-b);
 for(const y of ys){
  if(y+item.height>size.height)break;
  for(const x of xs){
   if(x+item.width>size.width)break;
   const candidate={x,y,width:item.width,height:item.height};
   if(!placed.some(p=>overlaps(candidate,p)))return {x,y};
  }
 }
}
export function outputLayout(screens:Screen[],settings:MapSettings,automatic=false):MapItem[] {
 return packItems(screens.flatMap((screen,i)=>screenOutputItems(screen,i,automatic)),settings);
}
export function packItems(items:MapItem[],settings:MapSettings,preferredOutput?:number):MapItem[] {
 const placed=items.filter(item=>item.output);
 const pending=items.filter(item=>!item.output).sort((a,b)=>b.width*b.height-a.width*a.height);
 const available=Array.from({length:maxMapOutputs},(_,i)=>i+1);
 // Prefer outputs the project already uses before allocating overflow outputs.
 // Projects saved before per-output sizes keep their original ascending order.
 const preferred=settings.outputs?.length?mapOutputs(placed,settings):[];
 const outputs=[...new Set([...(preferredOutput?[preferredOutput]:[]),...preferred,...available])];
 for(const item of pending){
  let firstEmpty:number|undefined;
  for(const output of outputs){
   const onPage=placed.filter(p=>p.output===output);
   if(!onPage.length && firstEmpty===undefined)firstEmpty=output;
   const position=findOutputSpace(item,onPage,outputDimensions(settings,output));
   if(!position)continue;
   Object.assign(item,position,{output});
   break;
  }
  // An oversized or overflow piece stays visible for diagnostics and manual placement.
  if(!item.output){item.output=firstEmpty??outputs[0];item.suggested=true;}
  placed.push(item);
 }
 return items;
}
export function mapAddress(p:MapItem):MapPosition {
 return {output:p.output,x:p.x,y:p.y,...(p.suggested?{suggested:true}:{})};
}
export function withMapPositions(screens:Screen[],items:MapItem[]):Screen[] {
 const byScreen=new Map<string,MapItem[]>();
 for(const item of items){
  const list=byScreen.get(item.screen.id)??[];
  list.push(item);byScreen.set(item.screen.id,list);
 }
 return screens.map(screen=>{
  const list=byScreen.get(screen.id);
  if(!list?.length)return screen;
  const split=screen.pixelMap?.split;
  if(!split && list[0].part){
   const regions=mapRegions(screen);
   const outByRegion=Object.fromEntries(list.map(p=>[regionKey(regions[p.part!.index]),mapAddress(p)]));
   return {...screen,pixelMap:{...screen.pixelMap,outByRegion}};
  }
  if(split && list[0].part){
   const positions=list.sort((a,b)=>a.part!.index-b.part!.index).map(mapAddress);
   return {...screen,pixelMap:{...screen.pixelMap,split:{...split,positions}}};
  }
  return {...screen,pixelMap:{...screen.pixelMap,position:mapAddress(list[0])}};
 });
}
export function changeMapSplit(screens:Screen[],settings:MapSettings,screenId:string,count:1|SplitCount,axis:SplitAxis):Screen[] {
 const index=screens.findIndex(screen=>screen.id===screenId);
 if(index<0 || !canSplitScreen(screens[index],count,axis))return screens;
 const previous=screens[index].pixelMap?.split;
 if(count===1?!previous&&!screens[index].signal?.output:previous?.axis===axis&&previous.count===count)return screens;
 const current=outputLayout(screens,settings);
 const frozen=withMapPositions(screens,current);
 const screen=frozen[index],first=current.find(item=>item.screen.id===screenId)!;
 const anchor=mapAddress(first);
 // Keep the whole screen's original placement so joining works after pieces move to other outputs.
 const {split:oldSplit,outByRegion,...map}=screen.pixelMap??{};
 map.position??=anchor;
 if(count===1){
  frozen[index]={...screen,pixelMap:map};
  if(screen.signal?.output)frozen[index].signal={...screen.signal,output:undefined};
  return frozen;
 }
 // Store the actual boundaries, so moving a part or changing the signal
 // settings cannot reinterpret an automatic division as old equal strips.
 const regions=automaticRegions(screen,count,axis);
 const newScreen:Screen={...screen,pixelMap:{...map,split:{axis:'manual',regions,positions:[]}}};
 frozen[index]=newScreen;
 const others=current.filter(item=>item.screen.id!==screenId);
 const occupied=others.filter(item=>item.output===anchor.output);
 const size=outputDimensions(settings,anchor.output);
 const parts=screenOutputItems(newScreen,index);
 for(const item of parts){
  const candidate={...item,x:anchor.x+item.part!.sourceX,y:anchor.y+item.part!.sourceY};
  if(candidate.x+item.width<=size.width && candidate.y+item.height<=size.height && !occupied.some(other=>overlaps(candidate,other))){
   Object.assign(item,{x:candidate.x,y:candidate.y,output:anchor.output,suggested:anchor.suggested});
  }
 }
 return withMapPositions(frozen,packItems([...others,...parts],settings,anchor.output));
}
type PlacementProblem='Netelpa'|'Persidengia';
function checkOutput(items:MapItem[],settings:MapSettings,issues?:string[]){
 const problems=new Map<MapItem,PlacementProblem>();
 const byOutput=new Map<number,MapItem[]>();
 for(const item of items){
  const size=outputDimensions(settings,item.output);
  if(item.x+item.width>size.width || item.y+item.height>size.height){
   problems.set(item,'Netelpa');
   issues?.push(`„${mapItemName(item)}“ netelpa į OUT ${item.output} (${item.width} × ${item.height} px, X ${item.x}, Y ${item.y}).`);
  }
  const peers=byOutput.get(item.output)??[];
  for(const other of peers)if(overlaps(item,other)){
   if(!problems.has(item))problems.set(item,'Persidengia');
   if(!problems.has(other))problems.set(other,'Persidengia');
   issues?.push(`OUT ${item.output} persidengia „${mapItemName(other)}“ ir „${mapItemName(item)}“.`);
  }
  peers.push(item);
  byOutput.set(item.output,peers);
 }
 return problems;
}
export function outputIssues(items:MapItem[],settings:MapSettings) {
 const issues:string[]=[];
 checkOutput(items,settings,issues);
 return issues;
}

export function outputRoster(items:MapItem[],settings:MapSettings){
 const problems=checkOutput(items,settings);
 const byScreen=new Map<string,MapItem[]>();
 const outputs=new Map<number,{assigned:number;pending:number;problems:number}>();
 for(const id of mapOutputs(items,settings))outputs.set(id,{assigned:0,pending:0,problems:0});
 for(const item of items){
  const list=byScreen.get(item.screen.id)??[];
  list.push(item);
  byScreen.set(item.screen.id,list);
  const out=outputs.get(item.output)!;
  if(item.suggested)out.pending++;else out.assigned++;
  if(problems.has(item))out.problems++;
 }
 const screens=Array.from(byScreen.values(),(parts,index)=>({
  screen:parts[0].screen,index,parts,pending:parts.filter(p=>p.suggested).length
 }));
 return {screens,outputs,problems,pending:screens.filter(s=>s.pending>0).length};
}
// All project views share one output layout. Looking at a card never saves a suggestion.
export function projectOutputs(screens:Screen[],settings:MapSettings=defaultMap){
 const packed=outputLayout(screens,settings);
 return {packed,roster:outputRoster(packed,settings)};
}
export type ProjectOutputs=ReturnType<typeof projectOutputs>;
export function selectedMapItem(items:MapItem[],screenId:string,partKey:string){
 return items.find(item=>item.screen.id===screenId&&mapItemKey(item)===partKey)
  ??items.find(item=>item.screen.id===screenId)??items[0];
}
export type OutputOverview={roster:ProjectOutputs['roster'];page:number;selectedKey:string};

export function sceneLayout(screens:Screen[],size:MapSettings) {
 const boxes=screens.map((s,i)=>({x:s.x,y:s.y,width:s.cols*s.panel.widthM,height:s.rows*s.panel.heightM,
  screen:s,color:mapColor(s,i),output:0}));
 const left=Math.min(...boxes.map(b=>b.x)),top=Math.min(...boxes.map(b=>b.y));
 const width=Math.max(...boxes.map(b=>b.x+b.width))-left,height=Math.max(...boxes.map(b=>b.y+b.height))-top;
 const scale=boxes.length?Math.min(size.width*.90/width,size.height*.65/height):1;
 const ox=(size.width-width*scale)/2,oy=size.height*.21+(size.height*.65-height*scale)/2;
 const items=boxes.map(b=>({...b,x:ox+(b.x-left)*scale,y:oy+(b.y-top)*scale,width:b.width*scale,height:b.height*scale}));
 return {items,scale,span:boxes.length?width:0};
}
