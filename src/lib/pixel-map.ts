import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {drawVideoProjektaiLogo,videoProjektaiLogoAspect} from './videoprojektai-logo.ts';
import {defaultMap,mapColor,pixelMapDimensions,sceneExportScale,type Box,type MapItem,type MapSettings,type MapStyle} from './map-layout.ts';

export {pixelMapDimensions};
export type PixelMapFormat = 'png' | 'jpg';
export type MapView = 'output' | 'scene';
const metres=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:2});
const m=(n:number)=>metres.format(n);
const ui='Arial, sans-serif',mono='Consolas, "Liberation Mono", monospace';

function tint(color:string,factor:number) {
 const n=parseInt(color.slice(1),16);
 return `rgb(${Math.round((n>>16)*factor)},${Math.round(((n>>8)&255)*factor)},${Math.round((n&255)*factor)})`;
}

// Keep identification labels on a continuous area of installed cabinets, including L-shaped walls.
function labelArea(s:Screen):Box {
 if(!s.removed.length)return {x:0,y:0,width:s.cols,height:s.rows};
 const removed=new Set(s.removed),heights=Array<number>(s.cols).fill(0);
 let best={x:0,y:0,width:0,height:0};
 for(let r=0;r<s.rows;r++){
  for(let c=0;c<s.cols;c++)heights[c]=removed.has(c+','+r)?0:heights[c]+1;
  const stack:number[]=[];
  for(let c=0;c<=s.cols;c++){
   const h=c===s.cols?0:heights[c];
   while(stack.length && heights[stack[stack.length-1]]>h){
    const height=heights[stack.pop()!],x=stack.length?stack[stack.length-1]+1:0;
    if((c-x)*height>best.width*best.height)best={x,y:r-height+1,width:c-x,height};
   }
   stack.push(c);
  }
 }
 return best;
}
function badge(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,font:number,maxWidth:number,
 align:'left'|'center',light=false,bold=false) {
 if(maxWidth<2||font<=0)return;
 ctx.font=`${bold?'bold ':''}${font}px ${bold?ui:mono}`;
 const pad=font*.38,w=Math.min(maxWidth,ctx.measureText(text).width+2*pad),h=font*1.35;
 const left=align==='center'?x-w/2:x;
 ctx.fillStyle=light?'#f4f7f8':'#101920';ctx.fillRect(left,y,w,h);
 ctx.fillStyle=light?'#101920':'#f4f7f8';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(text,left+w/2,y+h*.52,Math.max(1,w-2*pad));
}
function drawSceneLabel(ctx:CanvasRenderingContext2D,area:Box,title:string,resolution:string,dimensions:string,preferredFont:number) {
 const fields=[
  {text:title,weight:'bold',scale:1.05,color:'#ffffff'},
  {text:resolution,weight:'bold',scale:1,color:'#a8f4ec'},
  {text:dimensions,weight:'normal',scale:.83,color:'#e0e9ef'}
 ];
 // Measure in ems so the same layout scales from the on-screen preview to print.
 const widths=fields.map(field=>{
  ctx.font=`${field.weight} ${100*field.scale}px ${ui}`;
  return ctx.measureText(field.text).width/100;
 });
 const width=area.width*.96,height=area.height*.91;
 // A very long screen name may use the remaining space; keep the two numeric fields legible.
 const nameWidth=Math.min(widths[0],14),pad=.48,gap=.85;
 const sideWidth=widths[1]+widths[2]+2*gap;
 const inlineFont=Math.min(preferredFont,width/(2*pad+nameWidth+sideWidth),height/1.58);
 const stackedFont=Math.min(preferredFont,width/(2*pad+Math.max(widths[1],widths[2])),height/3.85);
 const inline=area.width>=area.height*3 && inlineFont>=stackedFont;
 const font=inline?inlineFont:stackedFont;
 if(font<=0)return;
 const contentWidth=width-2*pad*font;
 const titleWidth=Math.max(0,Math.min(widths[0]*font,contentWidth-(inline?sideWidth*font:0)));
 const cardWidth=2*pad*font+(inline?titleWidth+sideWidth*font:Math.max(titleWidth,widths[1]*font,widths[2]*font));
 const cardHeight=(inline?1.58:3.85)*font;
 const cx=area.x+area.width/2,cy=area.y+area.height/2;
 const x=cx-cardWidth/2,y=cy-cardHeight/2;
 ctx.fillStyle='#101a23';ctx.fillRect(x,y,cardWidth,cardHeight);
 ctx.textAlign=inline?'left':'center';ctx.textBaseline='middle';
 const lineCentres=[.78,2.02,3.10];
 let left=x+pad*font;
 fields.forEach((field,i)=>{
  const textWidth=i===0?titleWidth:widths[i]*font;
  ctx.font=`${field.weight} ${font*field.scale}px ${ui}`;ctx.fillStyle=field.color;
  ctx.fillText(field.text,inline?left:cx,inline?cy:y+lineCentres[i]*font,Math.max(.01,textWidth));
  left+=textWidth+gap*font;
 });
}
function drawScreen(ctx:CanvasRenderingContext2D,item:MapItem,style:MapStyle,sceneFont:number) {
 const scene=sceneFont>0;
 const {screen:s,color}=item,part=scene?undefined:item.part;
 const {width:w,height:h}=part?pixelMapDimensions(s):item;
 const cw=w/s.cols,ch=h/s.rows,unit=Math.min(cw,ch);
 const cabinets=cabinetPositions(s);
 if(!cabinets.length)return;
 const test=style==='test'&&!scene;
 ctx.save();ctx.translate(item.x,item.y);
 if(part){
  // Clip the destination before translating the original pattern into place.
  ctx.beginPath();ctx.rect(0,0,item.width,item.height);ctx.clip();
  ctx.translate(-part.sourceX,-part.sourceY);
 }
 // Keep holes black in the output map and transparent in the stage composition.
 ctx.beginPath();
 if(!s.removed.length)ctx.rect(0,0,w,h);
 else for(const cab of cabinets)ctx.rect(cab.c*cw,cab.r*ch,cab.span*cw,ch);
 ctx.clip();
 const bright=tint(color,test?1:.43),dark=tint(color,test?.40:.40);
 const line=Math.min(unit*.14,Math.max(.5,unit*(test?.009:.0045)));
 let row=-1,joined=0;
 ctx.fillStyle=test?'#edf6f6':tint(color,.70);
 ctx.fillRect(0,0,w,h);
 for(const {c,r,span} of cabinets){
  if(row!==r){row=r;joined=0;}
  ctx.fillStyle=(r+c-joined)%2===0?dark:bright;
  ctx.fillRect(c*cw+line/2,r*ch+line/2,cw*span-line,ch-line);
  joined+=span-1;
 }
 ctx.strokeStyle='#e3f6f7';ctx.lineWidth=line;
 if(test){
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(w,h);ctx.moveTo(w,0);ctx.lineTo(0,h);ctx.stroke();
  ctx.globalAlpha=.80;
  for(const ratio of [.19,.33,.48]){
   ctx.setLineDash(ratio===.33?[line*4,line*4]:[]);
   ctx.beginPath();ctx.arc(w/2,h/2,Math.min(w,h)*ratio,0,Math.PI*2);ctx.stroke();
  }
  ctx.setLineDash([line*5,line*4]);ctx.beginPath();
  ctx.moveTo(w/2,0);ctx.lineTo(w/2,h);ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();ctx.setLineDash([]);
 }else if(!scene && unit>=32){
  ctx.fillStyle='rgba(255,255,255,.32)';ctx.font=`${unit*.075}px ${mono}`;ctx.textAlign='left';ctx.textBaseline='top';
  for(const cab of cabinets)ctx.fillText(`${cab.c+1}·${cab.r+1}`,cab.c*cw+unit*.06,cab.r*ch+unit*.06);
 }
 ctx.globalAlpha=1;
 ctx.strokeStyle='rgba(255,255,255,.75)';ctx.strokeRect(line/2,line/2,w-line,h-line);
 const area=labelArea(s);
 const aw=area.width*cw,ah=area.height*ch,ax=area.x*cw,ay=area.y*ch;
 const cx=ax+aw/2,cy=ay+ah/2;
 const px=pixelMapDimensions(s),res=`${px.width} × ${px.height} px`;
 const size=`${m(s.cols*s.panel.widthM)} × ${m(s.rows*s.panel.heightM)} m`;
 const grid=s.mixed?`${s.cols} × ${s.rows} lang.`:`${s.cols} × ${s.rows} panelių`;
 const xy=part?'X 0   Y 0':`X ${item.x}   Y ${item.y}`;
 const title=s.name.trim()||'Ekranas';
 if(scene){
  drawSceneLabel(ctx,{x:ax,y:ay,width:aw,height:ah},title,res,size,sceneFont);
 }else if(test){
  const font=Math.min(aw*.12,ah*.105,Math.max(14,Math.min(w,h)*.07));
  badge(ctx,title,cx,cy-font*1.29,font,aw*.94,'center',true,true);
  badge(ctx,res,cx,cy+font*.08,font*.65,aw*.94,'center');
  const corner=Math.min(font*.52,unit*.27),first=cabinets[0];
  badge(ctx,xy,first.c*cw+line,first.r*ch+line,corner,Math.min(w-first.c*cw,aw)*.98,'left');
  badge(ctx,`${size}  ·  ${grid}  ·  ${cabinets.length} vnt.`,cx,ay+ah-corner*1.38-line,corner,aw*.96,'center',true);
 }else{
  const font=Math.min(aw*.115,ah*.12,Math.max(14,Math.min(w,h)*.09));
  const cardW=Math.min(aw*.94,Math.max(font*10.4,aw*.48)),cardH=Math.min(ah*.88,font*5.1);
  const x=cx-cardW/2,y=cy-cardH/2,pad=font*.40;
  ctx.fillStyle='rgba(9,20,27,.94)';ctx.fillRect(x,y,cardW,cardH);
  ctx.textAlign='left';ctx.textBaseline='middle';
  const tx=x+pad,tw=Math.max(1,cardW-2*pad);
  const write=(text:string,offset:number,fs:number,face:string,ink:string)=>{
   ctx.font=`${fs}px ${face}`;ctx.fillStyle=ink;ctx.fillText(text,tx,y+cardH*offset,tw);
  };
  write(part?'ŠALTINIS':'OUT '+item.output,.13,font*.32,mono,color);
  ctx.font=`bold ${font}px ${ui}`;ctx.fillStyle='#fff';ctx.fillText(title,tx,y+cardH*.34,tw);
  write(res,.54,font*.62,ui,'#f3f7fa');
  ctx.fillStyle='#38505c';ctx.fillRect(x+pad,y+cardH*.65,tw,Math.max(.5,font*.018));
  write(xy,.76,font*.40,mono,color);write(`${size}  ·  ${grid}  ·  ${cabinets.length} vnt.`,.91,font*.36,ui,'#d9e3eb');
 }
 ctx.restore();
}

function drawSceneHeader(ctx:CanvasRenderingContext2D,size:MapSettings,name:string) {
 const {width:w,height:h}=size,unit=Math.min(w/16,h/9),margin=w*.05;
 const logoWidth=Math.min(w*.17,h*.31),logoX=w-margin-logoWidth;
 const titleWidth=logoX-unit*.36-margin;
 drawVideoProjektaiLogo(ctx,logoX,h*.106-logoWidth/videoProjektaiLogoAspect/2,logoWidth);
 ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#a4b7c1';
 ctx.font=`${unit*.16}px ${mono}`;ctx.fillText('LED STUDIJA   /   SCENINĖ KOMPOZICIJA',margin,h*.062,titleWidth);
 const title=name.trim().replace(/\s+/g,' ')||'LED projektas';
 const font=unit*.46;
 ctx.fillStyle='#f3f7fa';ctx.font=`bold ${font}px ${ui}`;
 const measured=ctx.measureText(title).width;
 if(measured<=titleWidth*1.12){
  ctx.font=`bold ${font*Math.min(1,titleWidth/measured)}px ${ui}`;
  ctx.fillText(title,margin,h*.135,titleWidth);
  return;
 }
 // Give long project names two lines inside the left portion of the header.
 const letters=Array.from(title),middle=Math.ceil(letters.length/2);
 let cut=middle;
 for(let i=0;i<middle/2;i++){
  if(letters[middle+i]===' '){cut=middle+i;break;}
  if(letters[middle-i]===' '){cut=middle-i;break;}
 }
 const lines=[letters.slice(0,cut).join('').trimEnd(),letters.slice(cut).join('').trimStart()];
 const widest=Math.max(...lines.map(line=>ctx.measureText(line).width));
 const fittedFont=Math.min(font*.76,font*titleWidth/widest);
 ctx.font=`bold ${fittedFont}px ${ui}`;
 lines.forEach((line,i)=>ctx.fillText(line,margin,h*.139+(i-.5)*fittedFont*1.15,titleWidth));
}

function drawSceneFrame(ctx:CanvasRenderingContext2D,items:MapItem[],size:MapSettings,name:string){
 if(!items.length)return;
 drawSceneHeader(ctx,size,name);
 const {width:w,height:h}=size,unit=Math.min(w/16,h/9);
 const bottom=Math.max(...items.map(p=>p.y+p.height)),sorted=[...items].sort((a,b)=>a.x-b.x);
 const left=sorted[0].x,right=Math.max(...sorted.map(p=>p.x+p.width));
 const scale=sorted[0].width/(sorted[0].screen.cols*sorted[0].screen.panel.widthM);
 function dimension(start:number,end:number,y:number,overall:boolean){
  if(end<=start)return;
  const fs=unit*(overall?.19:.14),label=m((end-start)/scale)+' m';
  ctx.font=`${fs}px ${mono}`;ctx.textAlign='center';
  const labelW=ctx.measureText(label).width+fs*.65;
  if(!overall && labelW>end-start)return;
  ctx.strokeStyle='#839aa7';ctx.lineWidth=Math.max(.5,unit*.009);ctx.beginPath();
  ctx.moveTo(start,y);ctx.lineTo(end,y);for(const x of [start,end]){ctx.moveTo(x,y-fs*.4);ctx.lineTo(x,y+fs*.4);}ctx.stroke();
  const gap=Math.min(labelW,end-start);ctx.fillStyle='#101820';ctx.fillRect((start+end-gap)/2,y-fs*.65,gap,fs*1.3);
  ctx.fillStyle='#d3e2ea';ctx.fillText(label,(start+end)/2,y,Math.max(1,gap));
 }
 let edge=sorted[0].x+sorted[0].width;
 for(const p of sorted.slice(1)){if(p.x>edge)dimension(edge,p.x,bottom+h*.026,false);edge=Math.max(edge,p.x+p.width);}
 dimension(left,right,h*.935,true);
}
export function paintMap(ctx:CanvasRenderingContext2D,items:MapItem[],size:MapSettings,view:MapView,name:string) {
 ctx.save();ctx.fillStyle=view==='output'?'#000':'#101820';ctx.fillRect(0,0,size.width,size.height);
 if(view==='scene')drawSceneFrame(ctx,items,size,name);
 const sceneFont=view==='scene'?Math.min(size.width/94,size.height/50):0;
 for(const item of items)drawScreen(ctx,item,size.style,sceneFont);
 ctx.restore();
}
export async function exportMap(items:MapItem[],size:MapSettings,view:MapView,projectName:string,basename:string,format:PixelMapFormat) {
 const scale=view==='scene'?sceneExportScale(size):1;
 const width=size.width*scale,height=size.height*scale,canvas=document.createElement('canvas');
 try {
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Nepavyko sukurti pikselių žemėlapio.');
  if(scale!==1)ctx.scale(scale,scale);
  paintMap(ctx,items,size,view,projectName);
  const mime=format==='png'?'image/png':'image/jpeg';
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(image=>{
   if(image?.size && image.type===mime)resolve(image);
   else reject(Error('Nepavyko išsaugoti pikselių žemėlapio pasirinktu formatu.'));
  },mime,format==='jpg'?1:undefined));
  const safe=basename.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,140)||'Ekranas';
  return {blob,filename:`${safe}-${width}x${height}.${format}`};
 }finally{canvas.width=0;canvas.height=0;}
}
export async function createPixelMap(screen:Screen,format:PixelMapFormat,style:MapStyle='test',color=mapColor(screen,0)) {
 const dims=pixelMapDimensions(screen);
 return exportMap([{screen,...dims,color,output:1,x:0,y:0}],{...defaultMap,...dims,style},'output','',screen.name.trim().slice(0,90),format);
}
