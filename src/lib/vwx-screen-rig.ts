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

export function vwxVideoRigCandidates(scene:VwxScene):Set<string>{
 const video=/\b(?:video|led|screens?)\b|ekran/i;
 const videoLayers=new Set(scene.layers.filter(l=>video.test(l.name.replaceAll('_',' '))).map(l=>l.id));
 const videoClasses=new Set(scene.classes?.filter(c=>video.test(c.name.replaceAll('_',' '))).map(c=>c.id));
 const marked=(o:VwxScene['objects'][number])=>video.test(o.name.replaceAll('_',' '))||videoLayers.has(o.layerId)||Boolean(o.classId&&videoClasses.has(o.classId));
 const trusses=scene.objects.filter(o=>o.kind==='truss'&&marked(o)&&o.corners);
 return new Set(scene.objects.filter(o=>o.kind==='hoist'&&(marked(o)||trusses.some(t=>insideTruss(o.position,t.corners!)))).map(o=>o.id));
}
