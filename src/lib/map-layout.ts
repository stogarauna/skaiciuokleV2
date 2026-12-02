import type {Screen} from './project.ts';

export type MapStyle = 'test' | 'technical';
export type MapOutput = {id:number; width:number; height:number};
export type MapSettings = {width:number; height:number; style:MapStyle; outputs?:MapOutput[]};
export type MapPosition = {output:number; x:number; y:number};
export type ScreenMap = {color?:string; position?:MapPosition};
export type Box = {x:number; y:number; width:number; height:number};
export type MapItem = Box & {screen:Screen; color:string; output:number};
export const defaultMap:MapSettings = {width:3840,height:2160,style:'test'};
export const maxMapOutputs = 50;
const palette = ['#00cfc4','#ff981d','#ab78ff','#53bcff','#e95197','#88ca40'];

export function pixelMapDimensions(s:Screen) {
 return {width:s.cols*s.panel.resX,height:s.rows*s.panel.resY};
}
export function mapColor(s:Screen,index:number) {return s.pixelMap?.color ?? palette[index%palette.length];}
export function validMapSize(w:number,h:number) {
 return [w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=16384)&&w*h<=67108864;
}
export function validMapSettings(s:MapSettings) {
 if(!s || !validMapSize(s.width,s.height) || !['test','technical'].includes(s.style))return false;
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
export function validScreenMap(s:ScreenMap) {
 if(!s || typeof s!=='object' || Array.isArray(s))return false;
 const p=s.position;
 return (s.color===undefined || /^#[0-9a-f]{6}$/i.test(s.color)) && (p===undefined ||
  (!!p && validOutputId(p.output) &&
   [p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=16384)));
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
 const items=screens.map((screen,i)=>({...pixelMapDimensions(screen),screen,color:mapColor(screen,i),
  ...(!automatic && screen.pixelMap?.position || {x:0,y:0,output:0})}));
 const placed=items.filter(item=>item.output);
 const pending=items.filter(item=>!item.output).sort((a,b)=>b.width*b.height-a.width*a.height);
 const available=Array.from({length:maxMapOutputs},(_,i)=>i+1);
 // Prefer outputs the project already uses before allocating overflow outputs.
 // Projects saved before per-output sizes keep their original ascending order.
 const preferred=settings.outputs?.length?mapOutputs(placed,settings):[];
 const outputs=[...preferred,...available.filter(id=>!preferred.includes(id))];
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
  // Projects allow at most 50 screens. Even an oversized one can be shown
  // on its own output so the editor can report its native dimensions.
  if(!item.output && firstEmpty!==undefined)item.output=firstEmpty;
  placed.push(item);
 }
 return items;
}
export function outputIssues(items:MapItem[],settings:MapSettings) {
 const issues:string[]=[];
 items.forEach((item,i)=>{
  const size=outputDimensions(settings,item.output);
  if(item.x+item.width>size.width || item.y+item.height>size.height)
   issues.push(`„${item.screen.name}“ netelpa į OUT ${item.output} (${item.width} × ${item.height} px, X ${item.x}, Y ${item.y}).`);
  for(const other of items.slice(0,i))if(item.output===other.output && overlaps(item,other))
   issues.push(`OUT ${item.output} persidengia „${other.screen.name}“ ir „${item.screen.name}“.`);
 });
 return issues;
}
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
