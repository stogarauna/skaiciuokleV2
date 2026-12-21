import type {CadEntity} from './dxf.ts';
import {drawExportFooter,exportFooterHeight} from './export-footer.ts';
import {exportMark} from './export-mark.ts';
import {validMapSize} from './map-layout.ts';

const background='#101923';
const palette: Record<string,string> = {
 PANELES:'#77bec2', GEOMETRIJA:'#77d8cd', MATMENYS:'#aae8b3',
 ISGAUBIMAS:'#ffcf7b', KAMPAI:'#ffcf7b', NUMERIAI:'#d4e0ee', PASTABOS:'#eef4fa'
};

const font=(height:number)=>`${height*1.3}px Arial, sans-serif`;
export const cadSizes=[4096,8192,12288,16384] as const;
export function cadBounds(entities:CadEntity[],ctx:Pick<CanvasRenderingContext2D,'font'|'measureText'>){
 if(!entities.length)throw Error('Nėra brėžinio duomenų.');
 let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
 function include(x:number,y:number){
  left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
 }
 for(const entity of entities){
  if(entity.type==='text'){
   ctx.font=font(entity.height);
   const halfWidth=ctx.measureText(entity.text).width/2;
   const halfHeight=entity.height*.9;
   const rotated=entity.rotation===90;
   const x=rotated?halfHeight:halfWidth,y=rotated?halfWidth:halfHeight;
   include(entity.at.x-x,entity.at.y-y);include(entity.at.x+x,entity.at.y+y);
  }else{
   const points=entity.type==='line'?[entity.a,entity.b]:entity.points;
   for(const point of points)include(point.x,point.y);
  }
 }
 return {left,right,top,bottom};
}

// Fit the original CAD coordinates, including text and footer, into a safe canvas.
export function cadFrame(bounds:ReturnType<typeof cadBounds>,side:number,withFooter:boolean){
 const padding=160;
 const {left,right,top,bottom}=bounds;
 const w=right-left+2*padding,h=top-bottom+2*padding;
 function frame(limit:number){
  const scale=limit/Math.max(w,h);
  const drawingWidth=Math.ceil(w*scale-1e-8),drawingHeight=Math.ceil(h*scale-1e-8);
  const width=withFooter?Math.max(480,drawingWidth):drawingWidth;
  const footer=withFooter?exportFooterHeight(width):0;
  return {scale,width,height:drawingHeight+footer,footer,drawingHeight,
   originX:(padding-left)*scale+(width-drawingWidth)/2,originY:(padding+top)*scale};
 }
 let low=1,high=side;
 while(low<high){
  const mid=Math.ceil((low+high)/2);
  const {width,height}=frame(mid);
  if(validMapSize(width,height)&&Math.max(width,height)<=side)low=mid;
  else high=mid-1;
 }
 return frame(low);
}

export function drawCad(entities: CadEntity[],canvas=document.createElement('canvas'),mark?:string,side=3200):HTMLCanvasElement{
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Nepavyko sukurti PNG brėžinio.');
 const {width,height,scale,originX,originY,drawingHeight,footer}=cadFrame(cadBounds(entities,ctx),side,!!mark);
 canvas.width=width;
 canvas.height=height;
 ctx.fillStyle=background;
 ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.setTransform(scale,0,0,scale,originX,originY);
 ctx.textAlign='center';
 ctx.textBaseline='middle';
 ctx.lineWidth=Math.max(8,1/scale);
 for(const entity of entities){
  const color=palette[entity.layer]??'#eef4fa';
  if(entity.type==='text'){
   ctx.save();
   ctx.translate(entity.at.x,-entity.at.y);
   ctx.rotate(-(entity.rotation??0)*Math.PI/180);
   ctx.font=font(entity.height);
   // CAD leaders end at the label centre. Keep the line clear of the digits on the raster.
   if(entity.layer==='KAMPAI'){
    const labelWidth=ctx.measureText(entity.text).width+entity.height*.5;
    const labelHeight=entity.height*1.6;
    ctx.fillStyle=background;
    ctx.fillRect(-labelWidth/2,-labelHeight/2,labelWidth,labelHeight);
   }
   ctx.fillStyle=color;
   ctx.fillText(entity.text,0,0);
   ctx.restore();
   continue;
  }
  const points=entity.type==='line'?[entity.a,entity.b]:entity.points;
  ctx.beginPath();
  ctx.moveTo(points[0].x,-points[0].y);
  for(const point of points.slice(1))ctx.lineTo(point.x,-point.y);
  if(entity.type==='polyline'&&entity.closed){
   ctx.closePath();
   ctx.fillStyle=entity.layer==='GEOMETRIJA'?'#1b494d':'#172f3c';
   ctx.fill();
  }
  ctx.strokeStyle=color;
  ctx.stroke();
 }
 if(mark)drawExportFooter(ctx,mark,canvas.width,drawingHeight,footer);
 return canvas;
}

export async function cadPNG(entities:CadEntity[],side=8192,revision?:string){
 const canvas=document.createElement('canvas');
 try{
  drawCad(entities,canvas,exportMark({revision}),side);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(result=>{
   if(result?.size&&result.type==='image/png')resolve(result);
   else reject(Error('Nepavyko sukurti PNG. Pasirinkite mažesnę raišką.'));
  },'image/png'));
 }finally{canvas.width=canvas.height=0;}
}
