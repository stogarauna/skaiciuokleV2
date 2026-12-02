import type {jsPDF} from 'jspdf';
import {drawRouteMap} from './pdf-route-map.ts';
import type {Screen} from './project.ts';
import {routeCells,type Cell} from './signal.ts';
import type {signalOutputs} from './signal-output.ts';

type Point={x:number;y:number};
type Box=Point & {width:number;height:number};
type Leader={from:Point;to:Point};
type Wall=Box & {number:number;cw:number;ch:number;cells:Cell[]};
const badgeRadius=2.25;
const inset=9;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

function borderSlots(box:Box,required:number){
 const slots:{point:Point;horizontal:boolean}[]=[];
 function edge(horizontal:boolean,count:number){
  for(let i=0;i<count;i++){
   const fraction=(i+.5)/count,offset=badgeRadius+1;
   if(horizontal){
    const x=box.x+inset+(box.width-2*inset)*fraction;
    slots.push({point:{x,y:box.y+offset},horizontal},{point:{x,y:box.y+box.height-offset},horizontal});
   }else{
    const y=box.y+inset+(box.height-2*inset)*fraction;
    slots.push({point:{x:box.x+offset,y},horizontal},{point:{x:box.x+box.width-offset,y},horizontal});
   }
  }
 }
 const horizontal=box.width-2*inset,vertical=box.height-2*inset;
 let nx=Math.max(1,Math.floor(horizontal/5.8)),ny=Math.max(1,Math.floor(vertical/5.8));
 while(2*(nx+ny)<required){
  if(horizontal/(nx+1)>=vertical/(ny+1))nx++;else ny++;
 }
 edge(true,nx);edge(false,ny);
 return slots;
}

// Attach the pointer to an installed cabinet even on stepped or perforated walls.
function attachment(from:Point,wall:Wall):Point{
 let best={x:clamp(from.x,wall.x,wall.x+wall.width),y:clamp(from.y,wall.y,wall.y+wall.height)};
 let distance=Infinity;
 for(const cell of wall.cells){
  const x0=wall.x+cell.c*wall.cw,y0=wall.y+cell.r*wall.ch;
  const x=clamp(from.x,x0,x0+(cell.span??1)*wall.cw),y=clamp(from.y,y0,y0+wall.ch);
  const d=(x-from.x)**2+(y-from.y)**2;
  if(d<distance){distance=d;best={x,y};}
 }
 return best;
}

function entersWall(line:Leader,wall:Box){
 let start=0,end=1;
 for(const [a,b,min,max] of [[line.from.x,line.to.x,wall.x,wall.x+wall.width],[line.from.y,line.to.y,wall.y,wall.y+wall.height]]){
  if(a===b){if(a<=min||a>=max)return false;continue;}
  const t1=(min-a)/(b-a),t2=(max-a)/(b-a);
  start=Math.max(start,Math.min(t1,t2));end=Math.min(end,Math.max(t1,t2));
 }
 return end-start>1e-6;
}

function crosses(a:Leader,b:Leader){
 const side=(l:Leader,p:Point)=>(l.to.x-l.from.x)*(p.y-l.from.y)-(l.to.y-l.from.y)*(p.x-l.from.x);
 return side(a,b.from)*side(a,b.to)<0 && side(b,a.from)*side(b,a.to)<0;
}

function drawNumbers(doc:jsPDF,walls:Wall[],box:Box){
 const slots=borderSlots(box,walls.length),leaders:Leader[]=[];
 const badges:{point:Point;number:number}[]=[];
 // Place small walls first: their connectors have fewer unobstructed routes.
 for(const wall of [...walls].sort((a,b)=>a.width*a.height-b.width*b.height)){
  let bestIndex=0,bestCost=Infinity,chosen:Leader|undefined;
  for(const [index,slot] of slots.entries()){
   const from=slot.point,to=attachment(from,wall),line={from,to};
   const centerOffset=slot.horizontal?Math.abs(from.x-wall.x-wall.width/2):Math.abs(from.y-wall.y-wall.height/2);
   const cost=Math.hypot(from.x-to.x,from.y-to.y)+.3*centerOffset
    +walls.filter(other=>other!==wall&&entersWall(line,other)).length*1000
    +leaders.filter(other=>crosses(line,other)).length*250;
   if(cost<bestCost){bestIndex=index;bestCost=cost;chosen=line;}
  }
  if(!chosen)continue;
  slots.splice(bestIndex,1);leaders.push(chosen);
  const {from,to}=chosen;
  badges.push({point:from,number:wall.number});
  doc.setDrawColor(255,255,255);doc.setLineWidth(.65);doc.line(from.x,from.y,to.x,to.y);
  doc.setDrawColor(36,65,72);doc.setLineWidth(.22);doc.line(from.x,from.y,to.x,to.y);
  doc.setFillColor(36,65,72);doc.circle(to.x,to.y,Math.min(.48,wall.cw*.35,wall.ch*.35),'F');
 }
 // Draw every badge above every connector; dense projects can have neighbouring leaders.
 doc.setTextColor(255,255,255);doc.setFontSize(7.5);
 for(const {point,number} of badges){
  doc.setFillColor(36,65,72);
  doc.circle(point.x,point.y,badgeRadius,'F');
  doc.text(String(number),point.x,point.y,{align:'center',baseline:'middle'});
 }
}

export function drawScreenOverview(doc:jsPDF,screens:readonly Screen[],outputs:readonly ReturnType<typeof signalOutputs>[],box:Box){
 if(!screens.length)return;
 const left=Math.min(...screens.map(s=>s.x)),top=Math.min(...screens.map(s=>s.y));
 const width=Math.max(...screens.map(s=>s.x+s.cols*s.panel.widthM))-left;
 const height=Math.max(...screens.map(s=>s.y+s.rows*s.panel.heightM))-top;
 const scale=Math.min((box.width-2*inset)/width,(box.height-2*inset)/height);
 const ox=box.x+(box.width-width*scale)/2,oy=box.y+(box.height-height*scale)/2;
 doc.saveGraphicsState();
 const walls=screens.map((s,index)=>{
  const x=ox+(s.x-left)*scale,y=oy+(s.y-top)*scale,cw=s.panel.widthM*scale,ch=s.panel.heightM*scale;
  const wall:Wall={number:index+1,x,y,width:s.cols*cw,height:s.rows*ch,cw,ch,cells:routeCells(s)};
  const parts=outputs[index]?.parts;
  const groups=parts?.length?parts:[{column:0,row:0,screen:s,plan:{cells:wall.cells,ports:[]}}];
  const owners=groups.length>1?new Uint16Array(s.cols*s.rows):null;
  for(const [index,group] of groups.entries()){
   drawRouteMap(doc,group.screen,group.plan,{x:x+group.column*cw,y:y+group.row*ch,cellWidth:cw,cellHeight:ch},undefined,'P','overview');
   if(owners)for(const cell of group.plan.cells){
    const first=(group.row+cell.r)*s.cols+group.column+cell.c;
    owners.fill(index+1,first,first+(cell.span??1));
   }
  }
  // Delineate signal parts only where two installed cabinets actually meet.
  doc.setDrawColor(36,65,72);doc.setLineWidth(Math.min(.45,cw*.22,ch*.22));
  if(owners)for(let r=0;r<s.rows;r++)for(let c=0;c<s.cols;c++){
   const i=r*s.cols+c,id=owners[i];
   if(!id)continue;
   const cx=x+c*cw,cy=y+r*ch;
   if(c>0&&owners[i-1]&&owners[i-1]!==id)doc.line(cx,cy,cx,cy+ch);
   if(r>0&&owners[i-s.cols]&&owners[i-s.cols]!==id)doc.line(cx,cy,cx+cw,cy);
  }
  if(!wall.cells.length){
   doc.setLineDashPattern([.6,.4],0);doc.rect(x,y,wall.width,wall.height,'S');doc.setLineDashPattern([],0);
  }
  return wall;
 });
 drawNumbers(doc,walls,box);
 doc.restoreGraphicsState();
}
