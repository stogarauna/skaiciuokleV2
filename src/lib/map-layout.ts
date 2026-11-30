import type {Screen} from './project.ts';

export type MapStyle = 'test' | 'technical';
export type MapSettings = {width:number; height:number; style:MapStyle};
export type MapPosition = {output:number; x:number; y:number};
export type ScreenMap = {color?:string; position?:MapPosition};
export type Box = {x:number; y:number; width:number; height:number};
export type MapItem = Box & {screen:Screen; color:string; output:number};
export const defaultMap:MapSettings = {width:3840,height:2160,style:'test'};
const palette = ['#00cfc4','#ff981d','#ab78ff','#53bcff','#e95197','#88ca40'];

export function pixelMapDimensions(s:Screen) {
 return {width:s.cols*s.panel.resX,height:s.rows*s.panel.resY};
}
export function mapColor(s:Screen,index:number) {return s.pixelMap?.color ?? palette[index%palette.length];}
export function validMapSize(w:number,h:number) {
 return [w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=16384)&&w*h<=67108864;
}
export function validMapSettings(s:MapSettings) {
 return !!s && validMapSize(s.width,s.height) && ['test','technical'].includes(s.style);
}
export function validScreenMap(s:ScreenMap) {
 if(!s || typeof s!=='object' || Array.isArray(s))return false;
 const p=s.position;
 return (s.color===undefined || /^#[0-9a-f]{6}$/i.test(s.color)) && (p===undefined ||
  (!!p && Number.isInteger(p.output) && p.output>=1 && p.output<=50 &&
   [p.x,p.y].every(n=>Number.isInteger(n)&&n>=0&&n<=16384)));
}
function overlaps(a:Box,b:Box) {
 return a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height;
}
export function outputLayout(screens:Screen[],size:MapSettings,automatic=false):MapItem[] {
 const items=screens.map((screen,i)=>({...pixelMapDimensions(screen),screen,color:mapColor(screen,i),
  ...(!automatic && screen.pixelMap?.position || {x:0,y:0,output:0})}));
 const placed=items.filter(item=>item.output);
 const pending=items.filter(item=>!item.output).sort((a,b)=>b.width*b.height-a.width*a.height);
 for(const item of pending){
  for(let output=1;output<=50;output++){
   const onPage=placed.filter(p=>p.output===output);
   // An oversized screen gets its own page, where the editor reports its actual size.
   if(!onPage.length){item.output=output;break;}
   const xs=[...new Set([0,...onPage.map(p=>p.x+p.width)])].sort((a,b)=>a-b);
   const ys=[...new Set([0,...onPage.map(p=>p.y+p.height)])].sort((a,b)=>a-b);
   for(const y of ys){
    if(y+item.height>size.height)break;
    for(const x of xs){
     if(x+item.width>size.width)break;
     if(onPage.some(p=>overlaps({...item,x,y},p)))continue;
     Object.assign(item,{output,x,y});break;
    }
    if(item.output)break;
   }
   if(item.output)break;
  }
  placed.push(item);
 }
 return items;
}
export function outputIssues(items:MapItem[],size:MapSettings) {
 const issues:string[]=[];
 items.forEach((item,i)=>{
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
