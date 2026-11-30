import type {jsPDF} from 'jspdf';
import autoTable, {type RowInput} from 'jspdf-autotable';
import type {Screen} from './project.ts';
import type {RouteMap} from './signal.ts';
import type {SignalOutputPart} from './signal-output.ts';
import {drawRouteMap} from './pdf-route-map.ts';

export interface RoutingWall {
 screen: Screen;
 parts: {column:number; row:number; plan:RouteMap; numbering?:SignalOutputPart}[];
 summary: string;
 entries: string[];
 notes: string[];
}

function drawProjectMap(doc:jsPDF, walls:RoutingWall[], prefix:'P'|'M', chartHeight:number) {
 const top=23, left=12, width=273, pad=3, labelSpace=5;
 doc.setDrawColor(210,220,225);
 doc.setFillColor(247,250,252);
 doc.setLineWidth(0.2);
 doc.rect(left,top,width,chartHeight,'FD');
 const rects=walls.map(({screen:s})=>({x:s.x,y:s.y,w:s.cols*s.panel.widthM,h:s.rows*s.panel.heightM}));
 const minX=Math.min(...rects.map(r=>r.x)),minY=Math.min(...rects.map(r=>r.y));
 const modelW=Math.max(...rects.map(r=>r.x+r.w))-minX;
 const modelH=Math.max(...rects.map(r=>r.y+r.h))-minY;
 const usableW=width-2*pad,usableH=chartHeight-2*pad;
 let scale=Math.min(usableW/modelW,(usableH-labelSpace)/modelH);
 let origins=rects.map(r=>({
  x:left+pad+(usableW-modelW*scale)/2+(r.x-minX)*scale,
  y:top+pad+labelSpace+(usableH-labelSpace-modelH*scale)/2+(r.y-minY)*scale
 }));

 // Some imported and older projects put several screens at the same coordinates.
 const overlap=rects.some((r,i)=>rects.slice(0,i).some(other=>
  r.x<other.x+other.w && other.x<r.x+r.w &&
  r.y-labelSpace/scale<other.y+other.h && other.y-labelSpace/scale<r.y+r.h));
 if(overlap){
  const maxW=Math.max(...rects.map(r=>r.w)),maxH=Math.max(...rects.map(r=>r.h));
  let bestScale=0,columns=1;
  for(let n=1;n<=rects.length;n++){
   const candidate=Math.min((usableW/n-2)/maxW,(usableH/Math.ceil(rects.length/n)-labelSpace-1)/maxH);
   if(candidate>bestScale){bestScale=candidate;columns=n;}
  }
  scale=bestScale;
  const slotW=usableW/columns,slotH=usableH/Math.ceil(rects.length/columns);
  origins=rects.map((r,i)=>({
   x:left+pad+(i%columns)*slotW+(slotW-r.w*scale)/2,
   y:top+pad+Math.floor(i/columns)*slotH+labelSpace+(slotH-labelSpace-r.h*scale)/2
  }));
 }
 for(const [i,{screen,parts}] of walls.entries()){
  const {x,y}=origins[i], cellWidth=screen.panel.widthM*scale, cellHeight=screen.panel.heightM*scale;
  doc.setFontSize(8);doc.setTextColor(36,67,79);
  const id='E'+(i+1),label=screen.name;
  doc.text(label && doc.getTextWidth(label)<=rects[i].w*scale?label:id,x,y-1.3);
  for(const {column,row,plan,numbering} of parts){
   const partX=x+column*cellWidth,partY=y+row*cellHeight;
   drawRouteMap(doc,screen,plan,{x:partX,y:partY,cellWidth,cellHeight},
    numbering?{original:screen,part:numbering}:undefined,prefix);
   if(numbering && parts.length>1){
    doc.setFontSize(Math.min(7,cellHeight*0.75));
    const tag='D'+numbering.number, tagWidth=doc.getTextWidth(tag)+1;
    if(tagWidth<numbering.screen.cols*cellWidth && cellHeight>=3.5){
     const bottom=partY+numbering.screen.rows*cellHeight;
     const tagHeight=Math.min(2.7,cellHeight*0.32);
     doc.setFillColor(36,67,79);doc.rect(partX,bottom-tagHeight,tagWidth,tagHeight,'F');
     doc.setTextColor(255,255,255);doc.text(tag,partX+0.5,bottom-tagHeight/2,{baseline:'middle'});
    }
   }
  }
 }
}

export function appendRoutingSheet(doc:jsPDF, walls:RoutingWall[], prefix:'P'|'M',
 title:string, total:string, summaryLabel:string, entryLabel:string) {
 if(!walls.length)return;
 doc.addPage();doc.setFont('OpenSans');doc.setTextColor(36,67,79);
 doc.setFontSize(15);doc.text(title,12,16);
 doc.setFontSize(10);doc.text(total,285,16,{align:'right'});

 const body:RowInput[]=[];
 for(const [index,wall] of walls.entries()){
  const id='E'+(index+1), name=id+' · '+wall.screen.name;
  // Small rows let long port lists flow onto the next page with their screen ID.
  for(let n=0;n<Math.max(1,wall.entries.length);n+=3){
   body.push([n?id:name,n?'':wall.summary,...Array.from({length:3},(_,k)=>wall.entries[n+k]??'')]);
  }
  for(const note of wall.notes)body.push([id,{content:note,colSpan:4}]);
 }
 const chartHeight=Math.max(80,Math.min(125,158-body.length*7));
 drawProjectMap(doc,walls,prefix,chartHeight);
 autoTable(doc,{
  startY:23+chartHeight+4,head:[['Ekranas',summaryLabel,{content:entryLabel,colSpan:3}]],body,
  margin:{top:12,left:12,right:12,bottom:15},rowPageBreak:'avoid',
  styles:{font:'OpenSans',fontStyle:'normal',fontSize:8,cellPadding:1.3},
  headStyles:{fillColor:[35,65,72]},
  columnStyles:{0:{cellWidth:43},1:{cellWidth:48},2:{cellWidth:60},3:{cellWidth:60},4:{cellWidth:62}}
 });
}
