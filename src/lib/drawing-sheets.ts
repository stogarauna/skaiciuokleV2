import {drawAnnotations,type DrawingAnnotations} from './plan-annotations.ts';
import {exportMark} from './export-mark.ts';
import {drawExportFooter,exportFooterHeight} from './export-footer.ts';

export type DrawingSheet = {
 title:string;
 width:number;
 height:number;
 paint:(ctx:CanvasRenderingContext2D)=>void;
};

export function imageSheet(title:string,image:HTMLCanvasElement):DrawingSheet {
 return {title,width:image.width,height:image.height,paint:ctx=>ctx.drawImage(image,0,0)};
}

export function composeDrawingSheets(sheets:DrawingSheet[],format:'jpg'|'png',revision?:string){
 const combined=sheets.length>1;
 const width=Math.max(480,...sheets.map(sheet=>sheet.width));
 const titleSize=Math.max(16,Math.round(width/100)),header=combined?titleSize*2:0;
 const footerHeight=exportFooterHeight(width);
 const canvas=document.createElement('canvas');
 canvas.width=width;
 canvas.height=sheets.reduce((sum,sheet)=>sum+header+sheet.height,0)+footerHeight;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Nepavyko paruošti brėžinio vaizdo.');
 if(combined||format==='jpg'){ctx.fillStyle='white';ctx.fillRect(0,0,width,canvas.height);}
 let y=0;
 for(const sheet of sheets){
  if(combined){
   ctx.fillStyle='#eaf0f2';ctx.fillRect(0,y,width,header);
   ctx.font='600 '+titleSize+'px sans-serif';ctx.textBaseline='middle';ctx.fillStyle='#183942';
   ctx.fillText(sheet.title,titleSize,y+header/2);y+=header;
  }
  ctx.save();
  ctx.translate(Math.floor((width-sheet.width)/2),y);
  sheet.paint(ctx);
  ctx.restore();
  y+=sheet.height;
 }
 drawExportFooter(ctx,exportMark({revision}),width,y,footerHeight,true);
 return canvas;
}

export async function rasterizeRigPlan(svg:SVGSVGElement,screenNames:ReadonlyMap<string,string>){
 const byScreen=new Map<string,{x:number;y:number}[]>();
 const box=svg.viewBox.baseVal;
 for(const mark of svg.querySelectorAll<SVGGElement>('[data-owner-screen]')){
  const label=screenNames.get(mark.getAttribute('data-owner-screen')??'');
  if(!label||!mark.transform.baseVal.numberOfItems)continue;
  const {e,f}=mark.transform.baseVal.getItem(0).matrix;
  const x=(e-box.x)/box.width,y=(f-box.y)/box.height;
  if(x<0||x>1||y<0||y>1)continue;
  const points=byScreen.get(label)??[];
  points.push({x,y});byScreen.set(label,points);
 }
 const labels:DrawingAnnotations['screens']=[];
 for(const [label,points] of byScreen){
  const mean=points.reduce((sum,p)=>({x:sum.x+p.x/points.length,y:sum.y+p.y/points.length}),{x:0,y:0});
  const distance=(p:{x:number;y:number})=>Math.hypot((p.x-mean.x)*box.width,(p.y-mean.y)*box.height);
  const point=points.reduce((near,p)=>distance(p)<distance(near)?p:near);
  labels.push({label,point});
 }
 const {width,height}=svg.viewBox.baseVal;
 if(!width||!height)throw Error('Nepavyko nuskaityti 2D kabinimo plano dydžio.');
 const copy=svg.cloneNode(true) as SVGSVGElement;
 copy.querySelectorAll('[data-preview]').forEach(element=>element.remove());
 // Render at print resolution while retaining the current camera and dimension labels.
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(width*2);canvas.height=Math.round(height*2);
 copy.setAttribute('width',String(width));copy.setAttribute('height',String(height));
 const serialized=new XMLSerializer().serializeToString(copy);
 const url=URL.createObjectURL(new Blob([serialized],{type:'image/svg+xml;charset=utf-8'}));
 try{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{
   image.onload=()=>resolve();image.onerror=()=>reject(Error('Nepavyko paruošti 2D kabinimo plano vaizdo.'));
   image.src=url;
  });
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Nepavyko eksportuoti kabinimo plano.');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  if(labels.length){
   ctx.scale(2,2);
   drawAnnotations(ctx,width,height,{screens:labels,marks:[],groups:[]});
  }
  return canvas;
 }finally{URL.revokeObjectURL(url);}
}

export function annotatedImageSheet(title:string,image:HTMLCanvasElement,headings:string[],rows:string[][]):DrawingSheet {
 if(!rows.length||headings.length<=1)return imageSheet(title,image);
 const legend=screenTable(headings,rows,image.width);
 return {title,width:image.width,height:image.height+legend.height,paint(ctx){
  ctx.drawImage(image,0,0);ctx.drawImage(legend,0,image.height);
 }};
}

export function screenTable(headings:string[],rows:string[][],width=2400){
 const canvas=document.createElement('canvas');
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Nepavyko eksportuoti ekranų sąrašo.');
 const inset=24,rowHeight=47;
 canvas.width=width;canvas.height=inset*2+(rows.length+1)*rowHeight;
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.font='24px Arial, sans-serif';
 const widths=headings.map((title,col)=>Math.max(130,ctx.measureText(title).width,...rows.map(row=>ctx.measureText(row[col]).width))+2*inset);
 const total=widths.reduce((a,b)=>a+b,0);
 const draw=(cells:string[],index:number)=>{
  const y=inset+index*rowHeight;
  ctx.fillStyle=index===0?'#dfe9ed':index%2?'#fff':'#f1f5f6';
  ctx.fillRect(inset,y,width-2*inset,rowHeight);
  ctx.fillStyle='#183942';ctx.textBaseline='middle';ctx.font=(index?'':'600 ')+'24px Arial, sans-serif';
  let left=inset;
  for(const [col,cell] of cells.entries()){
   const column=widths[col]*(width-2*inset)/total;
   ctx.fillText(cell,left+12,y+rowHeight/2,column-24);left+=column;
  }
 }
 draw(headings,0);rows.forEach((row,i)=>draw(row,i+1));
 return canvas;
}
