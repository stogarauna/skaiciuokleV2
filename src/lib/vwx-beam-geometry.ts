import {hangingPlan, type TrussLength} from './mounting.ts';
import type {Screen} from './project.ts';
import {segmentAxis, type overhead} from './vwx-overhead.ts';
import type {VwxObject, VwxPanel} from './vwx-types.ts';

type Segment = {o: VwxObject; m?: number};
type Detected = ReturnType<typeof overhead>;
type Interval = {start:number; end:number};
type WallPanel = Interval & {bottom:number; top:number};

// Scene geometry is in mm. Nominal stock lengths are in metres and determine mass.
const geometryTolerance = 2;
const jointTolerance = 10; // Some stock symbols include 8 mm of connection geometry.

// Each row must occupy the same rectangular footprint. This also catches a project
// edited to fill holes that are still present in the linked CAD drawing.
function isRectangle(panels:WallPanel[], start:number, end:number){
 const ordered=[...panels].sort((a,b)=>a.bottom-b.bottom);
 let rowEnd:number|undefined;
 for(let i=0;i<ordered.length;){
  const first=ordered[i], row:WallPanel[]=[];
  if(rowEnd!==undefined&&Math.abs(first.bottom-rowEnd)>geometryTolerance)return false;
  while(i<ordered.length&&ordered[i].bottom-first.bottom<=geometryTolerance)row.push(ordered[i++]);
  row.sort((a,b)=>a.start-b.start);
  let edge=start;
  for(const panel of row){
   if(Math.abs(panel.start-edge)>geometryTolerance||Math.abs(panel.top-first.top)>geometryTolerance)return false;
   edge=panel.end;
  }
  if(Math.abs(end-edge)>geometryTolerance)return false;
  rowEnd=first.top;
 }
 return true;
}

export function vwxBeamGeometry(
 screen:Screen, panels:VwxPanel[], chosen:Segment[], detected:Detected
):Pick<TrussLength,'beam'|'beamIssue'|'supportLayout'>{
 if(detected.missingAssignments)return {beamIssue:'Dalis ekranui priskirtų taškų nerasta šiame VWX brėžinyje.'};
 if(detected.omittedExtension)return {beamIssue:'Pasirinkite visą vientisą santvarą. Prie pasirinktų segmentų jungiasi papildomas VWX segmentas.'};
 if(!detected.assigned||detected.points.length<2)
  return {beamIssue:'Brėžinio kabinimo plane priskirkite šiam ekranui bent du tikruosius pakabinimo taškus.'};
 if(detected.unresolvedPoints.length)
  return {beamIssue:'Virš pasirinktos santvaros yra kitų taškų ('+detected.unresolvedPoints.join(', ')+'). Patikrinkite jų paskirtį kabinimo plane.'};
 if(detected.uncovered.length)return {beamIssue:'Priskirti taškai nepatenka ant pasirinktos santvaros.'};

 // Derive the local axis from the actual beam, independent of segment order or
 // mirrored CAD symbols. The screen layout also starts at the lower X, then Y end.
 const parts=[];
 for(const part of chosen){
  const axis=segmentAxis(part.o);
  if(!axis||part.m===undefined||!Number.isFinite(part.m)||part.m<=0)
   return {beamIssue:'Trūksta VWX santvaros segmento geometrijos arba ilgio.'};
  parts.push({axis,metres:part.m});
 }
 if(!parts.length)return {beamIssue:'VWX modelyje trūksta tiesios santvaros ašies geometrijos.'};
 const first=parts[0].axis;
 const ends=parts.flatMap(({axis})=>[-1,1].map(sign=>({
  x:axis.mid[0]+sign*axis.dx/2,y:axis.mid[1]+sign*axis.dy/2
 })));
 ends.sort((a,b)=>(a.x-b.x)*first.dx+(a.y-b.y)*first.dy);
 let from=ends[0],to=ends[ends.length-1];
 if((Math.abs(to.x-from.x)>geometryTolerance?to.x-from.x:to.y-from.y)<0)[from,to]=[to,from];
 // The full run gives a stable direction even when short rotated symbols are rounded to mm.
 const length=Math.hypot(to.x-from.x,to.y-from.y);
 const ux=(to.x-from.x)/length, uy=(to.y-from.y)/length,originZ=first.mid[2];
 const along=(x:number,y:number)=>(x-from.x)*ux+(y-from.y)*uy;
 const lateral=(x:number,y:number)=>(y-from.y)*ux-(x-from.x)*uy;
 const spans:(Interval & {metres:number})[]=[];
 for(const {axis,metres} of parts){
  const [x,y,z]=axis.mid;
  const half=(axis.dx*ux+axis.dy*uy)/2;
  const lateralEnd=Math.abs(lateral(x,y))+Math.abs(axis.dy*ux-axis.dx*uy)/2;
  if(lateralEnd>geometryTolerance||Math.abs(z-originZ)+Math.abs(axis.dz)/2>geometryTolerance)
   return {beamIssue:'Pasirinkti VWX segmentai turi sudaryti vieną tiesią horizontalią santvarą.'};
  const centre=along(x,y);
  if(Math.abs(2*Math.abs(half)-metres*1000)>jointTolerance)
   return {beamIssue:'VWX segmento gabaritas nesutampa su jo ilgiu. Patikrinkite pasirinktas santvaras.'};
  spans.push({start:centre-Math.abs(half),end:centre+Math.abs(half),metres});
 }
 spans.sort((a,b)=>a.start-b.start);
 for(let i=1;i<spans.length;i++){
  const left=spans[i-1],right=spans[i];
  if(Math.abs(right.start-left.end)>jointTolerance)
   return {beamIssue:'Pasirinktoje VWX santvaroje yra tarpas arba persidengiantys segmentai.'};
  left.end=right.start=(left.end+right.start)/2;
 }
 const beamStart=spans[0].start,beamEnd=spans[spans.length-1].end;
 const width=(beamEnd-beamStart)/1000;
 const metres=(mm:number)=>Math.max(0,Math.min(width,(mm-beamStart)/1000));
 const points=detected.points.map(p=>({id:p.id,name:p.name,x:along(p.x,p.y)})).sort((a,b)=>a.x-b.x);
 if(points.some((p,i)=>!Number.isFinite(p.x)||p.x<beamStart-1||p.x>beamEnd+1||(i>0&&p.x-points[i-1].x<=1)))
  return {beamIssue:'VWX taškai turi būti atskirose padėtyse išilgai pasirinktos santvaros.'};
 const supportLayout={width,points:points.map(p=>({...p,x:metres(p.x)}))};
 const wall=screen.vwxSource;
 const present=new Set(panels.map(p=>p.wallId));
 if(!wall||!panels.length||wall.wallIds.some(id=>!present.has(id)))
  return {supportLayout,beamIssue:'Apkrovoms reikia su šiuo ekranu susietų VWX panelių padėties.'};
 if(wall.folded||screen.curvature?.angleDeg||screen.removed.length)
  return {supportLayout,beamIssue:'VWX apkrovų modelis skirtas tiesiam stačiakampiam ekranui.'};

 const [anchor]=panels[0].front;
 const faceOffset=lateral(anchor[0],anchor[1]);
 const wallPanels:WallPanel[]=[];
 let start=Infinity,end=-Infinity,top=-Infinity;
 for(const panel of panels){
  const [a,b,c,d]=panel.front;
  if(panel.front.some(p=>Math.abs(lateral(p[0],p[1])-faceOffset)>geometryTolerance)
   ||Math.abs(a[2]-b[2])>geometryTolerance||Math.abs(c[2]-d[2])>geometryTolerance
   ||Math.hypot(a[0]-d[0],a[1]-d[1])>geometryTolerance||Math.hypot(b[0]-c[0],b[1]-c[1])>geometryTolerance)
   return {supportLayout,beamIssue:'VWX panelės turi būti vertikalios ir išdėstytos lygiagrečiai santvarai vienoje plokštumoje.'};
  const x1=along(a[0],a[1]),x2=along(b[0],b[1]);
  const rect={start:Math.min(x1,x2),end:Math.max(x1,x2),bottom:Math.min(a[2],d[2]),top:Math.max(a[2],d[2])};
  start=Math.min(start,rect.start);end=Math.max(end,rect.end);top=Math.max(top,rect.top);
  wallPanels.push(rect);
 }
 if(!isRectangle(wallPanels,start,end)||Math.abs(end-start-hangingPlan(screen).width*1000)>geometryTolerance)
  return {supportLayout,beamIssue:'VWX panelių išdėstymas turi sudaryti vientisą stačiakampį ir atitikti dabartinį ekrano plotį.'};
 const overhangs=[];
 if(start<beamStart-geometryTolerance)overhangs.push('pradžioje '+Math.round(beamStart-start)+' mm');
 if(end>beamEnd+geometryTolerance)overhangs.push('pabaigoje '+Math.round(end-beamEnd)+' mm');
 if(overhangs.length)return {supportLayout,beamIssue:'Ekranas išsikiša už santvaros ('+overhangs.join(', ')+'). Apkrovoms reikia faktinių vietų ant santvaros, kuriose tvirtinami ekrano rėmų stropai.'};
 if(Math.abs(faceOffset)>550||originZ-top< -100||originZ-top>1800)
  return {supportLayout,beamIssue:'Patikrinkite, ar pasirinkta VWX santvara eina virš susieto ekrano.'};
 return {supportLayout,beam:{
  ...supportLayout,screenStart:metres(start),screenEnd:metres(end),
  segments:spans.map(s=>({start:metres(s.start),end:metres(s.end),metres:s.metres}))
 }};
}
