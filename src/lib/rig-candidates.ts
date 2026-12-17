import {trussIdentity} from './drawing-mount.ts';
import type {VwxDrawing} from './drawing-project.ts';
import type {Screen} from './project.ts';
import {trussParts} from './vwx-mounting.ts';
import {overhead} from './vwx-overhead.ts';
import type {VwxScene,VwxObject} from './vwx-types.ts';
import {visibleVwxScene} from './vwx-view.ts';

export type RigCandidate={
 name:string;model:string;length:number|null;motors:number|null;estimated:boolean;
 layer:string;segmentIds:string[];pointIds:string[];video:boolean;
};

// Keep the oriented footprint. A rotated beam's axis-aligned bounds can also
// enclose the motors of a neighbouring beam. All VWX coordinates here are mm.
function footprint(o:VwxObject){
 const box=o.corners;
 if(!box)return;
 const [dx,dy,dz]=[1,3,4].map(i=>box[i].map((n,k)=>n-box[0][k]))
  .sort((a,b)=>Math.hypot(...b)-Math.hypot(...a))[0];
 const span=Math.hypot(dx,dy);
 if(!span||Math.abs(dz)>span*.05)return;
 const [x,y,z]=box[0].map((_,k)=>box.reduce((s,p)=>s+p[k],0)/8);
 const ux=dx/span,uy=dy/span;
 const side=Math.max(...box.map(p=>Math.abs((p[0]-x)*uy-(p[1]-y)*ux)));
 const floor=Math.min(...box.map(p=>p[2]));
 return {x,y,z,ux,uy,side,span,floor};
}
type Part=ReturnType<typeof trussParts>[number]&{beam:ReturnType<typeof footprint>;arc:boolean};
const nonVideo=/\b(?:lighting|lights?|audio|sound|lx|sub|gars\w*|apsviet\w*|svies\w*)(?=\b|\d)/i;
const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('_',' ');
function knownLength(p:Part){
 if(p.m===undefined||p.m<=0)return false;
 if(!p.arc)return true;
 // trussParts can fall back to a general bounding box. A chord is not an arc length.
 const arc=/\bR(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+)(?:-B)? Curved\b/i.exec(p.o.trussModel??p.o.name);
 return !!arc&&Number(arc[2])*Number(arc[3])===360;
}

function runsOf(parts:Part[]){
 const parent=parts.map((_,i)=>i);
 function root(i:number){
  while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
  return i;
 }
 const named=new Map<string,number>();
 const ends:{i:number;x:number;y:number}[]=[];
 parts.forEach(({o,beam,arc},i)=>{
  // Native positions take precedence. Curved symbols use the ring centre as
  // insertion point. Keep concentric rings on different levels/layers apart.
  if(o.rigPositionId||arc){
   const key=JSON.stringify(o.rigPositionId?[o.layerId,o.rigPositionId]:
    [o.layerId,o.classId,o.trussModel??o.name,o.position.map(Math.round)]);
   parent[i]=named.get(key)??i;
   named.set(key,parent[i]);
  }else if(beam){
   for(const sign of [-1,1])ends.push({i,x:beam.x+sign*beam.ux*beam.span/2,y:beam.y+sign*beam.uy*beam.span/2});
  }
 });
 // Follow collinear touching ends only, mirroring the screen matching tolerance.
 ends.sort((a,b)=>a.x-b.x);
 for(const [index,a] of ends.entries()){
  const {o,beam:p}=parts[a.i];
  for(let j=index+1;j<ends.length&&ends[j].x-a.x<=30;j++){
   const b=ends[j],{o:next,beam:q}=parts[b.i];
   if(o.layerId!==next.layerId||o.classId!==next.classId||!p||!q||
    Math.abs(p.ux*q.ux+p.uy*q.uy)<.998||Math.hypot(a.x-b.x,a.y-b.y,p.z-q.z)>30||
    (p.x-a.x)*(q.x-b.x)+(p.y-a.y)*(q.y-b.y)>=0)continue;
   parent[root(b.i)]=root(a.i);
  }
 }
 const runs=new Map<number,Part[]>();
 parts.forEach((p,i)=>{
  const id=root(i);
  if(!runs.has(id))runs.set(id,[]);
  runs.get(id)!.push(p);
 });
 return [...runs.values()];
}

function matchHoists(runs:Part[][],hoists:VwxObject[]){
 const matches=runs.map(()=>[] as VwxObject[]);
 for(const h of hoists){
  const [x,y,z]=h.position;
  let winner=-1,best=Infinity;
  for(const [i,parts] of runs.entries()){
   let score=Infinity;
   for(const {beam:b,o} of parts){
    if(!b||z<b.floor-1||z>b.z+1800)continue;
    const dx=x-b.x,dy=y-b.y;
    if(Math.abs(dx*b.ux+dy*b.uy)>b.span/2+1||Math.abs(dx*b.uy-dy*b.ux)>b.side+1)continue;
    score=Math.min(score,Math.abs(z-b.z)+(o.layerId===h.layerId?0:10000));
   }
   if(!Number.isFinite(score))continue;
   // Ambiguous intersections are for manual review. Never add a point twice.
   if(score<best-1){winner=i;best=score;}
   else if(Math.abs(score-best)<=1)winner=-1;
  }
  if(winner>=0)matches[winner].push(h);
 }
 return matches;
}

export function rigCandidates(scene:VwxScene,model:VwxDrawing):RigCandidate[]{
 const settings=model.settings;
 const excluded=new Set(settings?.excludedRigPoints);
 // Match before removing exclusions so a duplicate on an older layer cannot
 // silently reinstate an excluded motor.
 if(settings)scene=visibleVwxScene(scene,{...settings,excludedRigPoints:[]});
 const layers=new Map(scene.layers.map(l=>[l.id,l.name]));
 const classes=new Map(scene.classes?.map(c=>[c.id,c.name]));
 const runs=runsOf(trussParts(scene).map(p=>({...p,beam:footprint(p.o),arc:/\bCurved\b/i.test(p.o.trussModel??p.o.name)})));
 if(!runs.length)return [];
 const matched=matchHoists(runs,scene.objects.filter(o=>o.kind==='hoist'));
 const linked=new Set<string>();
 const walls=new Map<string,Set<string>>();
 for(const p of scene.panels){
  if(!walls.has(p.layerId))walls.set(p.layerId,new Set());
  walls.get(p.layerId)!.add(p.wallId);
 }
 // Use the same recognition as screen import, before a project screen exists.
 for(const [layerId,ids] of walls){
  const source={id:'',vwxSource:{layerId,wallIds:[...ids]}} as Screen;
  for(const id of overhead(scene,source).ids)linked.add(id);
 }
 const usedNames=new Map<string,number>();
 const suggestions=runs.map((parts,i)=>{
  const first=parts[0].o;
  const layer=layers.get(first.layerId)??first.layerId;
  const base=first.rigPositionName||classes.get(first.classId??'')||layer;
  const n=(usedNames.get(base)??0)+1;
  usedNames.set(base,n);
  const name=n===1?base.slice(0,100):base.slice(0,90)+' · '+n;
  const typeNames=[...new Set(parts.map(p=>trussIdentity(p.o).name).filter(Boolean))].join(' / ');
  const segmentIds=parts.map(p=>p.o.id);
  const local=matched[i].filter(o=>o.layerId===first.layerId);
  const linkedToWall=segmentIds.some(id=>linked.has(id));
  const label=normalized([layer,base,first.name,classes.get(first.sourceClassId??'')].join(' '));
  const video=linkedToWall||(/\b(?:led|video|screens?|ekran\w*|vaizdo)(?=\b|\d)/i.test(label)&&!nonVideo.test(label));
  const pointIds=matched[i].filter(o=>!excluded.has(o.id)&&!(video&&nonVideo.test(normalized(o.name)))&&
   (o.layerId===first.layerId||!local.some(p=>Math.hypot(p.position[0]-o.position[0],p.position[1]-o.position[1])<30))).map(o=>o.id);
  const metres=parts.every(knownLength)?Math.round(parts.reduce((sum,p)=>sum+p.m!,0)*1000)/1000:0;
  const length=metres>0&&metres<=10000?metres:null;
  const estimated=length!==null&&parts.some(p=>p.nominal===undefined);
  return {candidate:{name,model:typeNames.slice(0,200),length,motors:pointIds.length||null,estimated,layer:layer.slice(0,500),segmentIds,pointIds,video},linkedToWall};
 });
 return suggestions.sort((a,b)=>Number(b.linkedToWall)-Number(a.linkedToWall)||Number(b.candidate.video)-Number(a.candidate.video)||
  b.candidate.pointIds.length-a.candidate.pointIds.length).map(s=>s.candidate);
}
