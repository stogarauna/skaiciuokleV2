export type XY={x:number;y:number};
export type AxisSegment=readonly [XY,XY];
export type BeamJunction={point:XY;captureRadius:number};
export type SnapKind='hoist'|'beam'|'crossing'|'image';
export type SnapHit={point:XY;kind:SnapKind};
export const snapRadiusPx=12;
export const snapLabels:Record<SnapKind,string>={
 hoist:'Kabinimo taško centras',beam:'Sijos ašis',crossing:'Ašių sankirta',image:'Ašis pagal vaizdą'
};

export function lockedPoint(p:XY,origin?:XY):XY{
 if(!origin)return p;
 return Math.abs(p.x-origin.x)>=Math.abs(p.y-origin.y)?{x:p.x,y:origin.y}:{x:origin.x,y:p.y};
}

// All coordinates including tolerance use the same isotropic plane (model mm or image pixels).
export function centerSnap(raw:XY,tolerance:number,marks:readonly XY[],axes:readonly AxisSegment[],origin?:XY,junctions:readonly BeamJunction[]=[]):SnapHit|undefined{
 const p=lockedPoint(raw,origin);
 const horizontal=origin && p.y===origin.y;
 const onLock=(q:XY)=>!origin||Math.abs(horizontal?q.y-origin.y:q.x-origin.x)<1e-7;
 const radius2=tolerance*tolerance;
 let distance=radius2,point:XY|undefined;
 function offer(q:XY){
  const d=(p.x-q.x)**2+(p.y-q.y)**2;
  if(d<=distance&&onLock(q)){point=q;distance=d;}
 }
 for(const q of marks)offer(q);
 if(point)return {point,kind:'hoist'};
 const nearby:AxisSegment[]=[];
 for(const edge of axes){
  const [a,b]=edge;
  if(p.x<Math.min(a.x,b.x)-tolerance||p.x>Math.max(a.x,b.x)+tolerance||
     p.y<Math.min(a.y,b.y)-tolerance||p.y>Math.max(a.y,b.y)+tolerance)continue;
  const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
  if(!len2)continue;
  let t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2));
  if(origin){
   const delta=horizontal?dy:dx;
   if(Math.abs(delta)>1e-9)t=horizontal?(origin.y-a.y)/dy:(origin.x-a.x)/dx;
   if(t<0||t>1)continue;
  }
  const q={x:a.x+t*dx,y:a.y+t*dy};
  if((q.x-p.x)**2+(q.y-p.y)**2<=radius2&&onLock(q)){offer(q);nearby.push(edge);}
 }
 const beam=point;
 point=undefined;distance=radius2;
 for(let i=0;i<nearby.length;i++){
  const [a,b]=nearby[i],dx=b.x-a.x,dy=b.y-a.y;
  for(let j=0;j<i;j++){
   const [c,d]=nearby[j],ex=d.x-c.x,ey=d.y-c.y,det=dx*ey-dy*ex;
   if(Math.abs(det)<1e-9)continue;
   const t=((c.x-a.x)*ey-(c.y-a.y)*ex)/det,u=((c.x-a.x)*dy-(c.y-a.y)*dx)/det;
   if(t>=0&&t<=1&&u>=0&&u<=1)offer({x:a.x+t*dx,y:a.y+t*dy});
  }
 }
 // At close zoom a butt joint can fill the cursor's normal snap radius.
 // Use the central area of the narrower beam, with a fixed screen-space cap.
 let crossingDistance=point?distance:Infinity;
 for(const joint of junctions){
  const q=joint.point;
  const radius=Math.max(tolerance,Math.min(4*tolerance,joint.captureRadius));
  const d=(p.x-q.x)**2+(p.y-q.y)**2;
  if(d<=radius*radius&&d<crossingDistance&&onLock(q)){point=q;crossingDistance=d;}
 }
 if(point)return {point,kind:'crossing'};
 if(beam)return {point:beam,kind:'beam'};
}
