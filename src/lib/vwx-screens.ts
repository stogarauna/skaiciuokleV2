import {makeScreen,type Panel,type Screen} from './project.ts';
import {compatiblePair} from './mixed-panels.ts';
import {solidFaceOf,type SolidFaceKind,type VwxScene,type VwxVec3} from './vwx-types.ts';
import {defaultMounting} from './mounting.ts';

type CadPanel=VwxScene['panels'][number];
export type VwxModel={key:string;name:string;width:number;height:number;surface?:SolidFaceKind;sectionWidths?:number[];unidentified?:boolean};
type Cell={c:number;r:number;span:number;model:string};
export type VwxRing={seams:{column:number;point:VwxVec3}[];outline:VwxVec3[];start:number};
export type VwxScreenGroup={
 id:string;layerId:string;wallIds:string[];name:string;models:VwxModel[];count:number;hiddenByClass:boolean;
 x:number;y:number;centre:VwxVec3;cols:number;rows:number;cells:Cell[];folded:boolean;issue:string;ring?:VwxRing;
};
type Measured={cad:CadPanel;model:VwxModel;low:number;high:number};
const distance=(a:VwxVec3,b:VwxVec3)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const mix=(a:VwxVec3,b:VwxVec3,t:number):VwxVec3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

// Bucket neighbours allow small model seams. Two different points must match
// before two CAD sections are considered adjacent (a shared corner is insufficient).
class Vertices {
 points:VwxVec3[]=[];
 private bins=new Map<string,number[]>();
 private tolerance:number;
 private flat:boolean;
 constructor(tolerance:number,flat=false){this.tolerance=tolerance;this.flat=flat;}
 at(p:VwxVec3){
  const t=this.tolerance,x=Math.floor(p[0]/t),y=Math.floor(p[1]/t),z=this.flat?0:Math.floor(p[2]/t);
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=this.flat?0:z-1;k<=(this.flat?0:z+1);k++){
   for(const id of this.bins.get(i+','+j+','+k)??[]){
    const q=this.points[id];
    if(Math.hypot(q[0]-p[0],q[1]-p[1],this.flat?0:q[2]-p[2])<=t)return id;
   }
  }
  const id=this.points.push(p)-1,key=x+','+y+','+z;
  if(!this.bins.has(key))this.bins.set(key,[]);
  this.bins.get(key)!.push(id);return id;
 }
}

function connected(panels:Measured[],tolerance:number){
 const vertices=new Vertices(tolerance),parent=new Map<string,string>(),at=new Map<number,Set<string>>();
 const contacts=new Map<string,number>();
 function root(w:string):string{
  let id=w;
  while(parent.has(id))id=parent.get(id)!;
  if(w!==id)parent.set(w,id);return id;
 }
 for(const {cad} of panels){
  const wall=cad.wallId;
  for(const [a,b] of [[cad.front[0],cad.front[1]],[cad.front[3],cad.front[2]]]){
   for(const t of [0,.25,.5,.75,1]){
    const v=vertices.at(mix(a,b,t));
    const owners=at.get(v)??new Set<string>();
    if(owners.has(wall))continue;
    for(const other of owners){
     const x=root(wall),y=root(other);if(x===y)continue;
     const key=JSON.stringify([wall,other].sort());
     const previous=contacts.get(key);
     if(previous!==undefined&&previous!==v)parent.set(x,y);
     else contacts.set(key,v);
    }
    owners.add(wall);at.set(v,owners);
   }
  }
 }
 const groups=new Map<string,Measured[]>();
 for(const p of panels){const key=root(p.cad.wallId);if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(p);}
 return groups.values();
}

// A riser has a front and two returns pointing to the same side of it. Match
// either skin of each solid at its ends, since CAD extrusions can face either way.
function riserBlocks(faces:Measured[]):Measured[][] {
 const vertices=new Vertices(10);
 type End={face:Measured; dx:number; dy:number; vertices:number[]};
 const at=new Map<number,End[]>();
 const ends=faces.map(face=>[0,1].map(i=>{
  const {front,back}=face.cad,a=front[i],b=front[1-i];
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const end={face,dx:(b[0]-a[0])/length,dy:(b[1]-a[1])/length,
   vertices:[...new Set([vertices.at(a),vertices.at(back[i])])]};
  for(const id of end.vertices){
   if(!at.has(id))at.set(id,[]);
   at.get(id)!.push(end);
  }
  return end;
 }));
 function returnsAt(end:End){
  return [...new Set(end.vertices.flatMap(id=>at.get(id)!))].filter(other=>
   other.face!==end.face && other.face.cad.classId===end.face.cad.classId &&
   other.face.model.height===end.face.model.height && Math.abs(other.face.low-end.face.low)<=2 &&
   Math.abs(other.dx*end.dx+other.dy*end.dy)<.18);
 }
 const candidates:Measured[][]=[],uses=new Map<Measured,number>();
 for(const [a,b] of ends){
  const first=returnsAt(a),last=returnsAt(b);
  if(first.length!==1||last.length!==1)continue;
  const [left]=first,[right]=last;
  if(left.face===right.face||left.dx*right.dx+left.dy*right.dy<.98)continue;
  const block=[left.face,a.face,right.face];
  candidates.push(block);
  for(const face of block)uses.set(face,(uses.get(face)??0)+1);
 }
 const groups=candidates.filter(block=>block.every(face=>uses.get(face)===1));
 const grouped=new Set(groups.flat());
 return [...groups,...faces.filter(face=>!grouped.has(face)).map(face=>[face])];
}

function riserModel(block:Measured[]):VwxModel {
 const sectionWidths=block.map(p=>p.model.width),width=sectionWidths.reduce((n,w)=>n+w,0);
 const height=block[0].model.height;
 return {name:'Pakylos išklotinė',surface:'riser-face',unidentified:true,width,height,sectionWidths,
  key:JSON.stringify(['riser',height,[...sectionWidths].sort((a,b)=>a-b)])};
}

function footprint(panels:Measured[],width:number,height:number,tolerance:number){
 const vertices=new Vertices(tolerance,true),edges=new Set<string>(),panelEdges:string[][]=[];
 // A wide cabinet spans two grid edges. Even one such cabinet in any
 // row prevents its midpoint from being a valid cut through the screen.
 const interior=new Set<number>();
 let top=-Infinity;
 const adjacent=new Map<number,Set<number>>();
 function link(a:number,b:number){
  if(!adjacent.has(a))adjacent.set(a,new Set());
  adjacent.get(a)!.add(b);
 }
 for(const {cad,model,high} of panels){
  const [a,b,c,d]=cad.front,span=Math.round(model.width/width);
  if(model.height!==height||![1,2].includes(span)||Math.abs(model.width-span*width)>1)
   throw Error('Skaičiuoklėje galima derinti vienodo aukščio paneles, kurių pločiai sutampa arba skiriasi du kartus.');
  if(Math.abs(a[2]-b[2])>2||Math.hypot(d[0]-a[0],d[1]-a[1])>2||Math.hypot(c[0]-b[0],c[1]-b[1])>2)
   throw Error('Pasvirusių panelių 2D išklotinę reikia sudaryti ranka.');
  top=Math.max(top,high);
  const keys:string[]=[];
  let v=vertices.at(a);
  for(let i=1;i<=span;i++){
   const u=vertices.at(mix(a,b,i/span));
   if(u===v)throw Error('Nepavyko atskirti panelės kraštų.');
   if(i<span)interior.add(u);
   const key=Math.min(v,u)+','+Math.max(v,u);
   edges.add(key);link(v,u);link(u,v);keys.push(key);v=u;
  }
  panelEdges.push(keys);
 }
 const ends=[...adjacent.keys()].filter(v=>adjacent.get(v)!.size===1);
 const closed=ends.length===0;
 if((!closed&&ends.length!==2)||[...adjacent.values()].some(ns=>ns.size>2))
  throw Error('Išsišakojusios formos negalima išskleisti į vieną ekraną.');
 const points=vertices.points;
 // Open screens keep their leftmost end. On a loop prefer a joint at
 // the top of the plan (+Y), independent of native object traversal order.
 const starts=closed?[...adjacent.keys()].filter(v=>!interior.has(v)):ends;
 if(!starts.length)throw Error('Žiede nėra bendros sandūros per visą aukštį. Pjūvis kirstų panelę.');
 starts.sort(closed?(a,b)=>points[b][1]-points[a][1]||points[a][0]-points[b][0]
  :(a,b)=>points[a][0]-points[b][0]||points[a][1]-points[b][1]);
 const path=[starts[0]];let previous=-1,current=starts[0];
 while(true){
  const next=[...adjacent.get(current)!].find(n=>n!==previous);
  if(next===undefined)break;
  path.push(next);previous=current;current=next;
  if(current===path[0])break;
 }
 if(path.length!==edges.size+1)throw Error('Aptiktos erdvėje atskirtos panelių dalys.');
 let ring:VwxRing|undefined;
 if(closed){
  // Both ends are the same joint. Reverse the entire walk if necessary
  // so a plan viewed from above always unfolds counterclockwise.
  let area=0;
  for(let i=1;i<path.length;i++){
   const a=points[path[i-1]],b=points[path[i]];
   area+=a[0]*b[1]-a[1]*b[0];
  }
  if(area<0)path.reverse();
  ring={start:0,outline:path.slice(0,-1).map(v=>points[v]),
   seams:path.slice(0,-1).flatMap((v,column)=>interior.has(v)?[]:[{column,point:points[v]}])};
 }
 const indexes=new Map<string,number>();
 for(let i=0;i<path.length-1;i++){
  const a=path[i],b=path[i+1];
  indexes.set(Math.min(a,b)+','+Math.max(a,b),i);
 }
 const first=vertices.points[path[0]],last=vertices.points[path[path.length-1]];
 const folded=closed||path.some(i=>{
  const p=vertices.points[i],dx=last[0]-first[0],dy=last[1]-first[1];
  return Math.abs((p[0]-first[0])*dy-(p[1]-first[1])*dx)>tolerance*Math.hypot(dx,dy);
 });
 const occupied=new Set<string>(),cells:Cell[]=[];let rows=0;
 for(const [i,p] of panels.entries()){
  const xs=panelEdges[i].map(k=>indexes.get(k)!),c=Math.min(...xs),span=xs.length,r=Math.round((top-p.high)/height);
  if(Math.abs(top-p.high-r*height)>tolerance||Math.max(...xs)-c+1!==span)
   throw Error('VWX panelių žingsnis nesutampa su stačiakampiu 2D tinkleliu.');
  for(let x=c;x<c+span;x++){
   const key=x+','+r;if(occupied.has(key))throw Error('Kelios panelės užima tą pačią išklotinės vietą.');occupied.add(key);
  }
  rows=Math.max(rows,r+1);cells.push({c,r,span,model:p.model.key});
 }
 const cols=indexes.size;
 if(cols>100||rows>100||cols*rows>5000)throw Error('Išklotinė viršija leistiną projekto ekrano tinklelį.');
 return {cols,rows,cells,folded,ring};
}

// Keep the native wall IDs and the plan's origin stable. Only the flat
// panel coordinates change, including the anchors of wide cabinets.
export function withRingSeam(group:VwxScreenGroup,column:number):VwxScreenGroup {
 const {ring,cols}=group;
 if(!ring||column===ring.start)return group;
 if(!ring.seams.some(seam=>seam.column===column))throw Error('Pasirinkite žiedo panelių sandūrą.');
 const shift=ring.start-column+cols;
 return {...group,ring:{...ring,start:column},cells:group.cells.map(cell=>({...cell,c:(cell.c+shift)%cols}))};
}

export function detectVwxScreens(scene:VwxScene):VwxScreenGroup[]{
 const layers=new Map<string,Measured[]>(),groups:VwxScreenGroup[]=[];
 const hiddenClasses=new Set(scene.classes?.filter(c=>c.nativeVisibility==='hidden').map(c=>c.id));
 let minSceneX=Infinity,maxSceneZ=-Infinity;
 for(const cad of scene.panels){
  const width=Math.round(distance(cad.front[0],cad.front[1])),height=Math.round(distance(cad.front[0],cad.front[3]));
  const zs=cad.front.map(p=>p[2]),low=Math.min(...zs),high=Math.max(...zs);
  const surface=solidFaceOf(cad),unidentified=!!cad.provenance;
  const model={name:cad.model,width,height,unidentified,surface,key:JSON.stringify([cad.model,width,height,unidentified])};
  if(!layers.has(cad.layerId))layers.set(cad.layerId,[]);
  layers.get(cad.layerId)!.push({model,cad,low,high});
  for(const pt of cad.front)minSceneX=Math.min(minSceneX,pt[0]);
  maxSceneZ=Math.max(maxSceneZ,high);
 }
 for(const [layerId,members] of layers){
  const minEdge=members.reduce((n,p)=>Math.min(n,p.model.width,p.model.height),Infinity);
  const tolerance=Math.max(.5,Math.min(35,minEdge*.07));
  // A Spotlight LED Screen already establishes the whole screen boundary. Two
  // adjacent authored screens may intentionally use different rental models.
  const screensByOwner=new Map<string,Measured[]>(),sections:Measured[]=[],risers:Measured[]=[];
  for(const tile of members){
   if(tile.model.surface==='riser-face'){risers.push(tile);continue;}
   if(!tile.model.unidentified){sections.push(tile);continue;}
   const wall=tile.cad.wallId;
   if(!screensByOwner.has(wall))screensByOwner.set(wall,[]);
   screensByOwner.get(wall)!.push(tile);
  }
  for(const block of [...screensByOwner.values(),...connected(sections,tolerance),...riserBlocks(risers)]){
   const riser=block.length>1&&block[0].model.surface==='riser-face';
   const models=riser?[riserModel(block)]:[...new Map(block.map(p=>[p.model.key,p.model])).values()].sort((a,b)=>a.width-b.width);
   const wallIds=[...new Set(block.map(p=>p.cad.wallId))].sort();
   const shape={cols:0,rows:0,cells:[] as Cell[],folded:false,issue:''};
   if(riser){shape.cols=1;shape.rows=1;shape.folded=true;}
   else try{Object.assign(shape,footprint(block,models[0].width,models[0].height,tolerance));}
   catch(e){shape.issue=e instanceof Error?e.message:'Nepavyko sudaryti išklotinės.';}
   const lo:VwxVec3=[Infinity,Infinity,Infinity],hi:VwxVec3=[-Infinity,-Infinity,-Infinity];
   for(const p of block)for(const q of p.cad.front)for(let axis=0;axis<3;axis++){
    lo[axis]=Math.min(lo[axis],q[axis]);hi[axis]=Math.max(hi[axis],q[axis]);
   }
   const centre=mix(lo,hi,.5);
   const x=(centre[0]-minSceneX-shape.cols*models[0].width/2)/1000,y=(maxSceneZ-hi[2])/1000;
   if(Math.abs(x)>1000||Math.abs(y)>1000)shape.issue='Ekrano padėtis viršija projekto koordinačių ribas.';
   const hiddenByClass=block.some(({cad})=>hiddenClasses.has(cad.classId??'')||hiddenClasses.has(cad.sourceClassId??''));
   groups.push({id:JSON.stringify([layerId,wallIds]),layerId,wallIds,name:'',models,count:models[0].surface?0:block.length,hiddenByClass,x,y,centre,...shape});
  }
 }
 groups.sort((a,b)=>a.x-b.x||a.y-b.y||a.id.localeCompare(b.id));
 let screens=0,faces=0,risers=0;
 return groups.map(g=>({...g,name:g.models[0].sectionWidths?'Pakyla '+(++risers):g.models[0].surface?g.models[0].name+' '+(++faces):'Ekranas '+(++screens)}));
}

export function vwxScreenLayers(scene:VwxScene,groups:VwxScreenGroup[]){
 const byLayer=new Map<string,VwxScreenGroup[]>();
 for(const group of groups){
  const members=byLayer.get(group.layerId)??[];
  members.push(group);
  byLayer.set(group.layerId,members);
 }
 return scene.layers.filter(layer=>byLayer.has(layer.id)).map(layer=>({...layer,groups:byLayer.get(layer.id)!}));
}

export function initialVwxScreenSelection(layers:ReturnType<typeof vwxScreenLayers>):Record<string,boolean>{
 // A sole LED layer can be hidden while the drafter works on a different
 // discipline. With multiple LED layers, respect the saved layer alternatives.
 return Object.fromEntries(layers.flatMap(layer=>layer.groups.map(g=>[g.id,
  !g.issue&&!g.hiddenByClass&&(layer.nativeVisibility!=='hidden'||layers.length===1)
 ])));
}

// A solid describes the whole screen. Only a selected rental cabinet establishes
// the panel grid. Allow millimetre rounding over the complete dimension.
export function solidPanelGrid(face:VwxModel,panel:Panel){
 const width=1000*panel.widthM,height=1000*panel.heightM;
 const sections=face.sectionWidths??[face.width];
 const counts=sections.map(w=>Math.round(w/width));
 if(counts.some((n,i)=>n<1||Math.abs(n*width-sections[i])>1))return;
 const cols=counts.reduce((sum,n)=>sum+n,0),rows=Math.round(face.height/height);
 if(!(cols>=1&&cols<=100&&rows>=1&&rows<=100&&cols*rows<=5000))return;
 if(Math.abs(rows*height-face.height)<=1)return {cols,rows};
}
export const matchingVwxModels=(model:VwxModel,catalog:Panel[])=>catalog.filter(
 p=>model.surface?!!solidPanelGrid(model,p):Math.abs(1000*p.widthM-model.width)<=1&&Math.abs(1000*p.heightM-model.height)<=1);
export function suggestedVwxModel(model:VwxModel,catalog:Panel[]){
 if(model.unidentified)return '';
 const choices=matchingVwxModels(model,catalog),normal=(s:string)=>s.replace(/[^\p{L}\d]/gu,'').toLowerCase();
 const matches=choices.filter(p=>normal(p.name)===normal(model.name)||
  (/\bunilumin\s+xv\b/i.test(model.name)&&/^(?:P3\s*\/\s*7\s+)?Transparent\s*(?:\(|\d)/i.test(p.name)));
 return matches.length===1?matches[0].name:'';
}
export function alreadyImported(group:VwxScreenGroup,screens:Screen[]){
 if(group.models[0].sectionWidths)return screens.some(s=>s.vwxSource?.layerId===group.layerId&&
  group.wallIds.every(id=>s.vwxSource!.wallIds.includes(id)));
 const ids=new Set(group.wallIds);
 return screens.some(s=>s.vwxSource?.layerId===group.layerId&&s.vwxSource.wallIds.some(id=>ids.has(id)));
}
export function previousRiserFaces(group:VwxScreenGroup,screens:Screen[]){
 if(!group.models[0].sectionWidths)return [];
 return screens.filter(s=>s.vwxSource?.layerId===group.layerId&&s.vwxSource.wallIds.length===1&&group.wallIds.includes(s.vwxSource.wallIds[0]));
}
export function createVwxScreen(group:VwxScreenGroup,name:string,mapping:Record<string,string>,catalog:Panel[]):Screen{
 if(group.issue)throw Error(group.issue);
 const selected=group.models.map(m=>matchingVwxModels(m,catalog).find(p=>p.name===mapping[m.key]));
 if(!selected.every((p):p is Panel=>!!p))throw Error('Parinkite katalogo modelį kiekvienam VWX panelių tipui.');
 const distinct=[...new Map(selected.map(p=>[p.name,p])).values()];
 const base=distinct[0],wide=distinct[1];
 if(distinct.length>2||wide&&compatiblePair(base,[wide])?.large.name!==wide.name)
  throw Error('Šių katalogo modelių negalima derinti viename ekrane.');
 if(!name.trim())throw Error('Įrašykite ekrano pavadinimą.');
 const linked={...makeScreen(base),name:name.trim(),x:group.x,y:group.y,
  vwxSource:{layerId:group.layerId,wallIds:[...group.wallIds],folded:group.folded,
   ...(group.ring?{ringSeam:group.ring.start}:{})}};
 const face=group.models[0];
 if(face.surface){
  const grid=solidPanelGrid(face,base);
  if(!grid)throw Error('Parinktos panelės neužpildo visos sienelės.');
  return {...linked,...grid,...(face.surface==='riser-face'?{mounting:{...defaultMounting(),mode:'standing' as const}}:{})};
 }
 const {cols,rows}=group,occupied=new Set<string>(),anchors:string[]=[];
 for(const {c,r,span} of group.cells){for(let dx=0;dx<span;dx++)occupied.add(c+dx+','+r);if(span===2)anchors.push(c+','+r);}
 const removed:string[]=[];
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)if(!occupied.has(c+','+r))removed.push(c+','+r);
 return {...linked,cols,rows,removed,...(wide?{mixed:{large:structuredClone(wide),anchors}}:{})};
}
