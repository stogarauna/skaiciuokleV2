import type {Screen} from './project.ts';
import type {VwxScene,VwxObject} from './vwx-types.ts';
import type {VwxViewSettings} from './vwx-view.ts';



function beam(o:VwxObject){
 const c=o.corners;
 if(!c)return;
 const edges=[1,3,4].map(i=>c[i].map((v,k)=>v-c[0][k])).sort((a,b)=>Math.hypot(...b)-Math.hypot(...a));
 const [dx,dy,dz]=edges[0],len=Math.hypot(dx,dy,dz);
 if(len<1||len<1.5*Math.hypot(...edges[1])||Math.abs(dz)>len*.05)return;
 const mid=c[0].map((_,k)=>c.reduce((s,p)=>s+p[k],0)/8);
 return {dx,dy,len,mid};
}
export function overhead(scene:VwxScene,screen:Screen,settings?:VwxViewSettings, selection?:string[]){
 const source=screen.vwxSource;
 const walls=new Set(source?.wallIds);
 const panels=scene.panels.filter(p=>p.layerId===source?.layerId&&walls.has(p.wallId));
 // Stack rows normally have the same XY footprint. Only test the top panel in each column.
 const columns=new Map<string,(typeof panels)[number]>();
 for(const panel of panels){
  const key=panel.front.slice(0,2).map(p=>p.slice(0,2).map(Math.round).join(',')).sort().join('/');
  const prior=columns.get(key);
  if(!prior||Math.max(...panel.front.map(p=>p[2]))>Math.max(...prior.front.map(p=>p[2])))columns.set(key,panel);
 }
 const tops=[...columns.values()];
 const ids:string[]=[];
 const first=panels[0];
 const dx=first?first.front[1][0]-first.front[0][0]:1,dy=first?first.front[1][1]-first.front[0][1]:0;
 const norm=Math.hypot(dx,dy)||1;
 const along=(x:number,y:number)=>(x*dx+y*dy)/norm;
 for(const o of scene.objects){
  if(o.kind!=='truss')continue;
  const b=beam(o);
  if(!b)continue;
  if(tops.some(p=>{
   const [a,end]=p.front;
   const x=end[0]-a[0],y=end[1]-a[1],w=Math.hypot(x,y);
   if(!w||Math.abs(x*b.dx+y*b.dy)<.98*w*b.len)return false;
   const rise=b.mid[2]-Math.max(...p.front.map(v=>v[2]));
   if(rise< -100||rise>1800)return false;
   const mx=b.mid[0]-a[0],my=b.mid[1]-a[1],s=(mx*x+my*y)/w;
   return Math.abs(mx*y-my*x)/w<=550 && s+b.len/2>25 && s-b.len/2<w-25;
  }))ids.push(o.id);
 }
 // Follow the straight truss beyond the wall footprint, matching actual end faces.
 const segments=scene.objects.filter(o=>o.kind==='truss').flatMap(o=>{
  const b=beam(o);
  if(!b)return [];
  const ends=[-1,1].map(sign=>[b.mid[0]+sign*b.dx/2,b.mid[1]+sign*b.dy/2,b.mid[2]]);
  return [{o,b,ends}];
 });
 const included=new Set(ids);
 const pending=segments.filter(s=>included.has(s.o.id));
 for(let i=0;i<pending.length;i++){
  const a=pending[i];
  for(const s of segments){
   if(included.has(s.o.id)||a.o.layerId!==s.o.layerId)continue;
   if(Math.abs(a.b.dx*s.b.dx+a.b.dy*s.b.dy)<.998*a.b.len*s.b.len)continue;
   if(!a.ends.some(p=>s.ends.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<=30)))continue;
   included.add(s.o.id);ids.push(s.o.id);pending.push(s);
  }
 }
 const owners=settings?.rigPlanScreenAssignments??{},excluded=new Set(settings?.excludedRigPoints);
 const selected=new Set(selection??ids);
 const beams=scene.objects.filter(o=>o.kind==='truss'&&selected.has(o.id)).map(beam).filter(b=>b!==undefined);
 const assigned=Object.values(owners).includes(screen.id);
 const nearby=new Set<string>();

 if(!assigned)for(const o of scene.objects){
  if(o.kind!=='hoist'||owners[o.id]||excluded.has(o.id))continue;
  if(beams.some(b=>{
   const x=o.position[0]-b.mid[0],y=o.position[1]-b.mid[1],z=o.position[2]-b.mid[2];
   const n=Math.hypot(b.dx,b.dy);
   const lateral=Math.abs(x*b.dy-y*b.dx)/n;
   const pastEnd=Math.abs(x*b.dx+y*b.dy)/n-n/2;
   return lateral<=350&&pastEnd<=100&&z>=-350&&z<=1800;
  }))nearby.add(o.id);
 }
 const points=[...scene.objects.filter(o=>o.kind==='hoist').map(o=>({id:o.id,x:o.position[0],y:o.position[1]})),...(settings?.rigPlanManualPoints??[])]
  .filter(p=>(owners[p.id]===screen.id||nearby.has(p.id))&&!excluded.has(p.id)).sort((a,b)=>along(a.x-b.x,a.y-b.y));
 const gaps=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y)/1000);
 return {ids,gaps,pointIds:points.map(p=>p.id),assigned,linked:!!first};
}
