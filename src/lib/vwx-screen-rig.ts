import type {VwxScene,VwxVec3} from './vwx-types.ts';

const difference=(a:VwxVec3,b:VwxVec3):VwxVec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:VwxVec3,b:VwxVec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:VwxVec3,b:VwxVec3):VwxVec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

// Test against the six faces of the placed 3D box. An overhead motor at
// the same XY as an LED truss can belong to an entirely different system.
function insideTruss(p:VwxVec3,box:VwxVec3[]){
 if(box.length!==8)return false;
 const edges=[1,3,4].map(i=>difference(box[i],box[0]));
 const delta=difference(p,box[0]);
 return edges.every((edge,i)=>{
  const normal=cross(edges[(i+1)%3],edges[(i+2)%3]);
  const end=dot(edge,normal), at=dot(delta,normal);
  const tolerance=Math.hypot(...normal); // 1 mm for rounded CAD coordinates
  return Math.abs(end)>1e-6 && at>=Math.min(0,end)-tolerance && at<=Math.max(0,end)+tolerance;
 });
}

export type VwxRigPointRole = 'video' | 'suggested-video' | 'other';

function authoredRole(label:string):'video'|'other'|undefined {
 const name=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('_',' ').toLowerCase();
 // LED also appears in the names of lighting fixtures.
 if (/\b(?:audio|sound|lighting|lights?|lx|gars\w*|apsviet\w*|svies\w*)\b/.test(name)) return 'other';
 if (/\b(?:video|led|screens?|ekran\w*|vaizdo)(?=\b|\d)/.test(name)) return 'video';
}

export function vwxRigPointRoles(scene:VwxScene):Map<string,VwxRigPointRole> {
 const layers=new Map(scene.layers.map(l=>[l.id,authoredRole(l.name)]));
 const classes=new Map(scene.classes?.map(c=>[c.id,authoredRole(c.name)]));
 const roleOf=(o:VwxScene['objects'][number])=>authoredRole(o.name)
  ??classes.get(o.classId??'')??classes.get(o.sourceClassId??'')??layers.get(o.layerId);
 const videoTrusses=scene.objects.filter(o=>o.kind==='truss'&&o.corners&&roleOf(o)==='video');
 const roles=new Map<string,VwxRigPointRole>();
 for (const o of scene.objects) {
  if (o.kind!=='hoist') continue;
  const authored=roleOf(o);
  if (authored) roles.set(o.id,authored);
  else roles.set(o.id,videoTrusses.some(t=>insideTruss(o.position,t.corners!))?'suggested-video':'other');
 }
 return roles;
}

export function vwxVideoRigCandidates(scene:VwxScene):Set<string> {
 return new Set([...vwxRigPointRoles(scene)].filter(([,role])=>role!=='other').map(([id])=>id));
}
