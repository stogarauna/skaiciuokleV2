import type {Box} from './map-layout.ts';

// Only parse arithmetic. Project data and pasted text never run as code.
export function mapNumber(text:string):number {
 if(text.length>100)return NaN;
 const input=text.replace(/,/g,'.').replace(/[xX×]/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
 let pos=0;
 function take(token:string){
  while(/\s/.test(input.charAt(pos)))pos++;
  if(input[pos]!==token)return false;
  pos++;return true;
 }
 function value():number {
  if(take('-'))return -value();
  if(take('+'))return value();
  if(take('(')){
   const result=sum();
   return take(')')?result:NaN;
  }
  const number=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(input.slice(pos));
  if(!number)return NaN;
  pos+=number[0].length;
  return Number(number[0]);
 }
 function product(){
  let result=value();
  while(true){
   if(take('*'))result*=value();
   else if(take('/'))result/=value();
   else return result;
   if(!Number.isFinite(result))return NaN;
  }
 }
 function sum(){
  let result=product();
  while(true){
   if(take('+'))result+=product();
   else if(take('-'))result-=product();
   else return result;
  }
 }
 const result=sum();
 if(pos!==input.length || !Number.isFinite(result))return NaN;
 // Ignore floating point noise around a whole pixel, never round a partial pixel.
 return Math.abs(result-Math.round(result))<1e-10?Math.round(result):result;
}

type Size=Pick<Box,'width'|'height'>;
type Point=Pick<Box,'x'|'y'>;
export type MapGuides={x?:number;y?:number};

// Coordinates are native OUT pixels. Use the same grab distance on every preview scale.
export function snapOutput(box:Box,others:Box[],size:Size,preview:Size,enabled=true){
 const {width:w,height:h}=box;
 const x=Math.max(0,Math.min(Math.round(box.x),size.width-w));
 const y=Math.max(0,Math.min(Math.round(box.y),size.height-h));
 const guides:MapGuides={};
 if(!enabled || !preview.width || !preview.height)return {x,y,guides};
 const tx=8*size.width/preview.width,ty=8*size.height/preview.height;
 function axis(origin:number,length:number,bound:number,tolerance:number){
  let best:{position:number;edge:number}|undefined;
  function offer(edge:number,offset:number){
   const position=edge-offset;
   if(position<0||position+length>bound||Math.abs(position-origin)>tolerance)return;
   if(!best||Math.abs(position-origin)<Math.abs(best.position-origin))best={position,edge};
  }
  offer(0,0);offer(bound,length);
  return {offer,result:()=>best};
 }
 const horizontal=axis(x,w,size.width,tx),vertical=axis(y,h,size.height,ty);
 for(const p of others){
  const right=p.x+p.width,bottom=p.y+p.height;
  if(right<x-tx||p.x>x+w+tx||bottom<y-ty||p.y>y+h+ty)continue;
  horizontal.offer(right,0);horizontal.offer(p.x,w);
  vertical.offer(bottom,0);vertical.offer(p.y,h);
  // Match equal edges when the perpendicular edges are close to touching.
  if(Math.abs(y-bottom)<=ty||Math.abs(y+h-p.y)<=ty){
   horizontal.offer(p.x,0);horizontal.offer(right,w);
  }
  if(Math.abs(x-right)<=tx||Math.abs(x+w-p.x)<=tx){
   vertical.offer(p.y,0);vertical.offer(bottom,h);
  }
 }
 const sx=horizontal.result(),sy=vertical.result();
 const overlaps=(a:Point,b:Box)=>a.x<b.x+b.width && a.x+w>b.x && a.y<b.y+b.height && a.y+h>b.y;
 // A nearby third piece must not turn a clear placement into an overlap.
 const clear=(a:Point)=>!others.some(b=>overlaps(a,b)&&!overlaps({x,y},b));
 if(sx&&sy&&clear({x:sx.position,y:sy.position})){
  return {x:sx.position,y:sy.position,guides:{x:sx.edge,y:sy.edge}};
 }
 if(sx&&clear({x:sx.position,y}))return {x:sx.position,y,guides:{x:sx.edge}};
 if(sy&&clear({x,y:sy.position}))return {x,y:sy.position,guides:{y:sy.edge}};
 return {x,y,guides};
}
