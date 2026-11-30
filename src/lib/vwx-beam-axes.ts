import {isRoofStructure} from './vwx-roof.ts';
import type {VwxScene,VwxVec3} from './vwx-types.ts';
import type {AxisSegment,BeamJunction} from './plan-snap.ts';

interface BeamSection {
 axis:AxisSegment;
 width:number;
 minZ:number;
 maxZ:number;
}


// Use opposite outer faces of one connected member. Never pair sides of separate beams.
function memberAxis(points:VwxVec3[],edges:readonly [number,number][]):BeamSection|undefined{
 let length=0,ux=0,uy=0;
 for(const [i,j] of edges){
  const dx=points[j][0]-points[i][0],dy=points[j][1]-points[i][1],l=Math.hypot(dx,dy);
  if(l>length){length=l;ux=dx/l;uy=dy/l;}
 }
 if(!length)return;
 const [x,y]=points[edges[0][0]];
 const projected=new Map<number,[number,number]>();
 let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const edge of edges)for(const i of edge){
  if(projected.has(i))continue;
  const dx=points[i][0]-x,dy=points[i][1]-y;
  const t=dx*ux+dy*uy,n=dy*ux-dx*uy;
  minZ=Math.min(minZ,points[i][2]);maxZ=Math.max(maxZ,points[i][2]);
  projected.set(i,[t,n]);lo=Math.min(lo,t);hi=Math.max(hi,t);left=Math.min(left,n);right=Math.max(right,n);
 }
 const width=right-left,span=hi-lo;
 if(width<.01||span<3*width)return;
 // Both sides must extend along the member, excluding bent outlines and isolated protrusions.
 const slack=Math.max(.01,width*.04);
 for(const side of [left,right]){
  let first=Infinity,last=-Infinity;
  for(const [t,n] of projected.values())if(Math.abs(n-side)<=slack){first=Math.min(first,t);last=Math.max(last,t);}
  if(last-first<span*.86)return;
 }
 const middle=(left+right)/2;
 const at=(t:number)=>({x:x+t*ux-middle*uy,y:y+t*uy+middle*ux});
 return {axis:[at(lo),at(hi)],width,minZ,maxZ};
}

// Compare finite members in their XY projection. A butt joint ends at the face of
// the receiving beam, so the two measured centreline segments may never cross.
function snapGeometry(sections:BeamSection[]){
 const members=sections.map(section=>{
  const [a,b]=section.axis,dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  const half=section.width/2;
  // Small drafting gaps are allowed at the receiving face, independently of zoom.
  const reach=half+Math.min(20,section.width*.1);
  return {...section,a,length,ux:dx/length,uy:dy/length,reach,start:0,end:length,
   left:Math.min(a.x,b.x)-reach,right:Math.max(a.x,b.x)+reach,
   bottom:Math.min(a.y,b.y)-reach,top:Math.max(a.y,b.y)+reach};
 }).sort((a,b)=>a.left-b.left);
 const junctions:BeamJunction[]=[];
 for(let i=0;i<members.length;i++){
  const a=members[i];
  for(let j=i+1;j<members.length;j++){
   const b=members[j];
   if(b.left>a.right)break;
   if(a.top<b.bottom||b.top<a.bottom||a.maxZ<b.minZ-1||b.maxZ<a.minZ-1)continue;
   const sin=a.ux*b.uy-a.uy*b.ux;
   if(Math.abs(sin)<.25)continue;
   const dx=b.a.x-a.a.x,dy=b.a.y-a.a.y;
   const t=(dx*b.uy-dy*b.ux)/sin,u=(dx*a.uy-dy*a.ux)/sin;
   const pastA=Math.max(0,-t,t-a.length),pastB=Math.max(0,-u,u-b.length);
   if(pastA>.001 && pastB>.001)continue;
   if(pastA*Math.abs(sin)>b.reach || pastB*Math.abs(sin)>a.reach)continue;
   // Make each axis selectable up to this verified joint. Only the snap geometry
   // gains this continuation; the drawing and its physical member lengths stay finite.
   a.start=Math.min(a.start,t);a.end=Math.max(a.end,t);
   b.start=Math.min(b.start,u);b.end=Math.max(b.end,u);
   junctions.push({point:{x:a.a.x+t*a.ux,y:a.a.y+t*a.uy},axes:[a.axis,b.axis],captureRadius:.38*Math.min(a.width,b.width)});
  }
 }
 // Opposing ends often differ by a few microns in VWX. Both should select the
 // same stored coordinate regardless of which side the pointer approaches from.
 junctions.sort((a,b)=>a.point.x-b.point.x||a.point.y-b.point.y);
 const unique:BeamJunction[]=[];
 for(const joint of junctions){
  let match:BeamJunction|undefined;
  for(let i=unique.length-1;i>=0;i--){
   const previous=unique[i],dx=joint.point.x-previous.point.x;
   if(dx>.1)break;
   if(Math.hypot(dx,joint.point.y-previous.point.y)<=.1){match=previous;break;}
  }
  if(match)match.captureRadius=Math.max(match.captureRadius,joint.captureRadius);
  else unique.push(joint);
 }
 const beamAxes=members.map((m):AxisSegment=>[
  m.start===0?m.axis[0]:{x:m.a.x+m.start*m.ux,y:m.a.y+m.start*m.uy},
  m.end===m.length?m.axis[1]:{x:m.a.x+m.end*m.ux,y:m.a.y+m.end*m.uy}
 ]);
 return {beamAxes,beamJunctions:unique};
}

export function vwxBeamGeometry(scene:VwxScene){
 const sections:BeamSection[]=[],axes:AxisSegment[]=[];
 for(const group of scene.roofGeometry??[]){
  const parent=group.vertices.map((_,i)=>i);
  function root(i:number):number{
   while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
   return i;
  }
  for(const [a,b] of group.edges)parent[root(a)]=root(b);
  const members=new Map<number,[number,number][]>();
  for(const edge of group.edges){
   const id=root(edge[0]),list=members.get(id);
   if(list)list.push(edge);else members.set(id,[edge]);
  }
  for(const edges of members.values()){
   const axis=memberAxis(group.vertices,edges);
   if(axis)sections.push(axis);
  }
 }
 const layers=new Map(scene.layers.map(layer=>[layer.id,layer.name]));
 const classes=new Map(scene.classes?.map(category=>[category.id,category.name]));
 for(const obj of scene.objects){
  if(obj.kind==='hoist')continue;
  if(obj.kind!=='truss' && ![obj.name,classes.get(obj.classId??''),layers.get(obj.layerId)].some(s=>s&&isRoofStructure(s)))continue;
  if(obj.corners?.length===8){
   const axis=memberAxis(obj.corners,[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]);
   if(axis)sections.push(axis);
  }else if(obj.vertices){
   const pts=obj.vertices;
   if(pts.length>2){
    const axis=memberAxis(pts,pts.slice(1).map((_,i)=>[i,i+1]));
    if(axis){sections.push(axis);continue;}
   }
   if(/\b(axis|centerline|centreline|ašis)\b/i.test(obj.name)){
    for(let i=1;i<pts.length;i++)axes.push([{x:pts[i-1][0],y:pts[i-1][1]},{x:pts[i][0],y:pts[i][1]}]);
   }
  }
 }
 const {beamAxes,beamJunctions}=snapGeometry(sections);
 return {beamAxes:[...beamAxes,...axes],beamJunctions};
}
