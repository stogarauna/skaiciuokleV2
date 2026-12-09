import type {SolidFaceKind,VwxPanel,VwxVec3} from './vwx-types.ts';

export function solidFaceKind(className:string):SolidFaceKind|undefined {
 const name=className.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-_]+/g,' ').trim();
 if(/\b(?:led\s+(?:risers?|pakyl\w*)|(?:risers?|pakyl\w*)\s+led)(?:\s+\d+)?$/.test(name))return 'riser-face';
 if(/\b(?:led\s+(?:screens?|walls?|ekran\w*|sienel\w*)|(?:screens?|walls?|ekran\w*|sienel\w*)\s+led)(?:\s+\d+)?$/.test(name))return 'screen-face';
}

// CAD solids can be extruded on any local axis. Identify width, height and
// depth after placement, so a side wall keeps its actual direction in plan.
export function solidScreenFace(points:VwxVec3[],kind:SolidFaceKind,id:string,layerId:string,classId?:string):VwxPanel|undefined {
 // Index each original corner by its local X (1), Y (2) and Z (4) edges.
 const corners=[points[0],points[1],points[4],points[5],points[3],points[2],points[7],points[6]];
 const origin=corners[0];
 const axes=[1,2,4].map(bit=>{
  const [x,y,z]=corners[bit].map((v,i)=>v-origin[i]);
  return {bit,x,y,z,length:Math.hypot(x,y,z)};
 });
 const vertical=axes.find(a=>Math.abs(a.z)>1 && Math.hypot(a.x,a.y)<=1);
 if(!vertical)return;
 const [width,depth]=axes.filter(a=>a!==vertical).sort((a,b)=>b.length-a.length);
 if(Math.abs(width.z)>1||Math.abs(depth.z)>1||depth.length<=0||depth.length>Math.min(width.length,vertical.length)/4)return;
 if(Math.abs(width.x*depth.x+width.y*depth.y)>width.length*depth.length*.001)return;
 const bottom=vertical.z<0?vertical.bit:0;
 const face=[bottom,bottom^width.bit,bottom^width.bit^vertical.bit,bottom^vertical.bit];
 return {id,wallId:id,layerId,classId,provenance:kind,model:kind==='riser-face'?'Pakylos LED sienelė':'LED sienelė',
  front:face.map(i=>corners[i]),back:face.map(i=>corners[i^depth.bit])};
}
