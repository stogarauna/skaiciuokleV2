import type {XY,AxisSegment} from './plan-snap.ts';

type Tile={x:number;y:number;width:number;height:number;data:Uint8ClampedArray};
const directions=Array.from({length:60},(_,i)=>({x:Math.cos(i*Math.PI/60),y:Math.sin(i*Math.PI/60)}));
const halfSpan=23;
// Fit two continuous dark strokes around the cursor; isolated marks and filled bands
// do not identify a centreline. All sampling coordinates are original image pixels.
export function rasterBeamAxis(tile:Tile,p:XY,tolerance:number):AxisSegment|undefined{
 const x=Math.floor(p.x)+.5,y=Math.floor(p.y)+.5;
 function grey(x:number,y:number){
  const u=Math.floor(x)-tile.x,v=Math.floor(y)-tile.y;
  if(u<0||u>=tile.width||v<0||v>=tile.height)return 255;
  const i=(v*tile.width+u)*4,d=tile.data;
  return 255-((255-Math.min(d[i],d[i+1],d[i+2]))*d[i+3]/255);
 }
 let best=Infinity,axis:AxisSegment|undefined;
 const radius=Math.min(15,Math.ceil(tolerance))+14;
 for(const {x:ux,y:uy} of directions){
  const nx=-uy,ny=ux;
  const sample=(t:number,n:number)=>grey(x+t*ux+n*nx,y+t*uy+n*ny);
  const rails:{n:number;tilt:number;quality:number}[]=[];
  for(let n=-radius;n<=radius;n++){
   const ink=sample(0,n);
   if(ink>211||Math.min(sample(0,n-3),sample(0,n+3))-ink<32)continue;
   if(sample(0,n-1)<ink||sample(0,n+1)<ink)continue;
   let sum=0,slope=0,squares=0,quality=0,valid=true;
   for(const t of [-halfSpan,-15,-8,0,8,15,halfSpan]){
    const paper=Math.min(sample(t,n-4),sample(t,n+4));
    let moment=0,weight=0;
    for(let k=-2;k<=2;k++){
     const w=Math.max(0,paper-sample(t,n+k));
     moment+=k*w;weight+=w;
    }
    if(weight<35){valid=false;break;}
    const offset=moment/weight;
    sum+=offset;slope+=t*offset;squares+=t*t;quality+=weight;
   }
   if(!valid)continue;
   const center=n+sum/7;
   if(!rails.length||Math.abs(center-rails[rails.length-1].n)>2)
    rails.push({n:center,tilt:slope/squares,quality});
  }
  for(let i=1;i<rails.length;i++){
   const a=rails[i-1],b=rails[i],w=b.n-a.n,m=(a.n+b.n)/2;
   const tilt=(a.tilt+b.tilt)/2;
   const cursorT=(p.x-x)*ux+(p.y-y)*uy,cursorN=(p.x-x)*nx+(p.y-y)*ny;
   const distance=Math.abs(m+tilt*cursorT-cursorN)/Math.hypot(1,tilt);
   if(w<4||w>26||distance>tolerance||Math.abs(a.tilt-b.tilt)>.035)continue;
   if([0,-15,15].some(t=>sample(t,m)<Math.max(sample(t,a.n+t*a.tilt),sample(t,b.n+t*b.tilt))+25))continue;
   const score=distance+1000/Math.min(a.quality,b.quality)+10*Math.abs(a.tilt-b.tilt);
   if(score>=best)continue;
   best=score;
   const at=(t:number)=>({x:x+ux*t+nx*(m+tilt*t),y:y+uy*t+ny*(m+tilt*t)});
   axis=[at(-halfSpan),at(halfSpan)];
  }
 }
 return axis;
}

export function imageBeamReader(){
 let last:HTMLImageElement|undefined,tile:Tile|undefined,canvas:HTMLCanvasElement|undefined;
 return (image:HTMLImageElement,p:XY,tolerance:number)=>{
  if(image!==last||!tile||p.x<tile.x+60||p.x>=tile.x+tile.width-60||p.y<tile.y+60||p.y>=tile.y+tile.height-60){
   canvas??=document.createElement('canvas');
   const size=256,x=Math.floor(p.x)-size/2,y=Math.floor(p.y)-size/2;
   if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size;}
   const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
   ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
   ctx.drawImage(image,-x,-y);
   tile={x,y,width:size,height:size,data:ctx.getImageData(0,0,size,size).data};last=image;
  }
  return rasterBeamAxis(tile,p,tolerance);
 };
}
