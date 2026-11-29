import type { VwxRoofGeometry, VwxVec3 } from './vwx-types.ts';

// A lighting beam is an optical symbol. Roof classes can also contain lights,
// ducts and hanging points; these are not themselves structural members.
export function isRoofStructure(name: string) {
 const text = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_-]/g, ' ');
 if (/\b(lighting|lights?|audio|deko|deco|drape|ducts?|kanalai|pakabinimo|points?)\b/.test(text)) return false;
 return /\b(roof|roofs|rafter[s]?|girder[s]?|joist[s]?|beam[s]?|stog[a-z]*|sij[a-z]*)\b/.test(text);
}

const sane = (v: number) => Number.isFinite(v) && Math.abs(v) < 1e9;
const readPoint = (d: DataView, offset: number): VwxVec3 =>
 [d.getFloat64(offset,true), d.getFloat64(offset+8,true), d.getFloat64(offset+16,true)];

export function roofMeshVertices(d: DataView) {
 if (d.byteLength < 212) return;
 const count=d.getUint32(208,true);
 if (count < 2 || count > Math.floor((d.byteLength-212)/28)) return;
 const points=Array.from({length:count},(_,i)=>readPoint(d,212+i*28));
 return points.every(p=>p.every(sane)) ? points : undefined;
}

function normalOf(face: number[], points: VwxVec3[]): VwxVec3 | undefined {
 // Newell's normal remains stable for polygon faces starting with collinear vertices.
 let x=0, y=0, z=0;
 for(let i=0;i<face.length;i++){
  const a=points[face[i]], b=points[face[(i+1)%face.length]];
  x+=(a[1]-b[1])*(a[2]+b[2]);
  y+=(a[2]-b[2])*(a[0]+b[0]);
  z+=(a[0]-b[0])*(a[1]+b[1]);
 }
 const length=Math.hypot(x,y,z);
 return length>1e-8 ? [x/length,y/length,z/length] : undefined;
}

type Edge={a:number;b:number;count:number;normal?:VwxVec3;coplanar:boolean};

export function makeRoofGroup(layerId:string,classId?:string) {
 const vertices:VwxVec3[]=[], ids=new Map<string,number>(), edges=new Map<string,Edge>();
 function index(p:VwxVec3) {
  const xyz=p.map(n=>Math.round(n*1000)/1000) as VwxVec3;
  const key=xyz.join(',');
  let i=ids.get(key);
  if(i===undefined){i=vertices.length;vertices.push(xyz);ids.set(key,i);}
  return i;
 }
 function edge(a:number,b:number,normal?:VwxVec3){
  if(a===b)return;
  const key=a<b?a+','+b:b+','+a, previous=edges.get(key);
  if (!previous){edges.set(key,{a,b,count:1,normal,coplanar:false});return;}
  previous.count++;
  if(previous.count===2 && normal && previous.normal){
   const n=previous.normal;
   previous.coplanar=Math.abs(normal[0]*n[0]+normal[1]*n[1]+normal[2]*n[2])>.999999;
  }
 }
 return {
  addPolyline(points:VwxVec3[]){
   if(!points.every(p=>p.every(sane)))return;
   const path=points.map(index);
   for(let i=1;i<path.length;i++)edge(path[i-1],path[i]);
  },
  addMeshFace(d:DataView,points:VwxVec3[]){
   if(d.byteLength<206)return;
   const count=d.getUint16(204,true);
   if(count<2 || 206+count*4>d.byteLength)return;
   const face=Array.from({length:count},(_,i)=>d.getUint32(206+i*4,true)-1);
   if(face.some(i=>i<0||i>=points.length))return;
   const normal=count>2?normalOf(face,points):undefined;
   const path=face.map(i=>index(points[i]));
   for(let i=1;i<count;i++)edge(path[i-1],path[i],normal);
   if(count>2)edge(path[count-1],path[0],normal);
  },
  finish():VwxRoofGeometry|undefined{
   const visible:[number,number][]=[];
   for(const e of edges.values())if(e.count!==2||!e.coplanar)visible.push([e.a,e.b]);
   if(visible.length)return {id:layerId+'-roof-'+(classId??'default'),layerId,classId,vertices,edges:visible};
  }
 };
}
