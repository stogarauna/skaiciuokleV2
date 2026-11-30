import {isRoofStructure} from './vwx-roof.ts';
import type {VwxScene,VwxVec3} from './vwx-types.ts';
import type {AxisSegment} from './plan-snap.ts';

// Use opposite outer faces of one connected member. Never pair sides of separate beams.
function memberAxis(points:VwxVec3[],edges:readonly [number,number][]):AxisSegment|undefined{
 let length=0,ux=0,uy=0;
 for(const [i,j] of edges){
  const dx=points[j][0]-points[i][0],dy=points[j][1]-points[i][1],l=Math.hypot(dx,dy);
  if(l>length){length=l;ux=dx/l;uy=dy/l;}
 }
 if(!length)return;
 const [x,y]=points[edges[0][0]];
 const projected=new Map<number,[number,number]>();
 let lo=Infinity,hi=-Infinity,left=Infinity,right=-Infinity;
 for(const edge of edges)for(const i of edge){
  if(projected.has(i))continue;
  const dx=points[i][0]-x,dy=points[i][1]-y;
  const t=dx*ux+dy*uy,n=dy*ux-dx*uy;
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
 return [at(lo),at(hi)];
}

export function vwxBeamAxes(scene:VwxScene):AxisSegment[]{
 const axes:AxisSegment[]=[];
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
   if(axis)axes.push(axis);
  }
 }
 const layers=new Map(scene.layers.map(layer=>[layer.id,layer.name]));
 const classes=new Map(scene.classes?.map(category=>[category.id,category.name]));
 for(const obj of scene.objects){
  if(obj.kind==='hoist')continue;
  if(obj.kind!=='truss' && ![obj.name,classes.get(obj.classId??''),layers.get(obj.layerId)].some(s=>s&&isRoofStructure(s)))continue;
  if(obj.corners?.length===8){
   const axis=memberAxis(obj.corners,[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]);
   if(axis)axes.push(axis);
  }else if(obj.vertices){
   const pts=obj.vertices;
   if(pts.length>2){
    const axis=memberAxis(pts,pts.slice(1).map((_,i)=>[i,i+1]));
    if(axis){axes.push(axis);continue;}
   }
   if(/\b(axis|centerline|centreline|ašis)\b/i.test(obj.name)){
    for(let i=1;i<pts.length;i++)axes.push([{x:pts[i-1][0],y:pts[i-1][1]},{x:pts[i][0],y:pts[i][1]}]);
   }
  }
 }
 return axes;
}
