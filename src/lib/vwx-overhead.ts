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
 const selectedSegments=segments.filter(s=>selected.has(s.o.id));
 const autoSegments=segments.filter(s=>included.has(s.o.id));
 // Test each oriented segment separately. A point can be between the ends of
 // the entire run but still lie in a missing section or beside a parallel beam.
 function covers(segment:(typeof segments)[number],x:number,y:number,z?:number){
  const b=segment.b;
  const run=Math.hypot(b.dx,b.dy),ux=b.dx/run,uy=b.dy/run;
  const lateral=Math.abs((x-b.mid[0])*uy-(y-b.mid[1])*ux);
  const axial=Math.abs((x-b.mid[0])*ux+(y-b.mid[1])*uy);
  const c=segment.o.corners!;
  const halfWidth=Math.max(...c.map(p=>Math.abs((p[0]-b.mid[0])*uy-(p[1]-b.mid[1])*ux)));
  const halfLength=Math.max(...c.map(p=>Math.abs((p[0]-b.mid[0])*ux+(p[1]-b.mid[1])*uy)));
  // 1 mm compensates for rounding in the imported model. Hoists can be above the beam.
  return axial<=halfLength+1&&lateral<=halfWidth+1&&(z===undefined||(z>=Math.min(...c.map(p=>p[2]))-1&&z<=b.mid[2]+1800));
 }
 const assigned=Object.values(owners).includes(screen.id);
 const nearby=new Set<string>();
 const uncovered:string[]=[];
 const hoists=scene.objects.filter(o=>o.kind==='hoist');
 const manual=settings?.rigPlanManualPoints??[];
 function inspect(id:string,label:string,x:number,y:number,z?:number){
  if(excluded.has(id)||(owners[id]&&owners[id]!==screen.id))return;
  const supported=selectedSegments.some(s=>covers(s,x,y,z));
  if(owners[id]===screen.id){
   if(!supported)uncovered.push(label);
  }else if(!assigned&&z!==undefined){
   if(supported)nearby.add(id);
   else if(selection&&autoSegments.some(s=>covers(s,x,y,z)))uncovered.push(label);
  }
 }
 hoists.forEach((o,i)=>inspect(o.id,'T'+(i+1),...o.position));
 manual.forEach((p,i)=>inspect(p.id,'R'+(i+1),p.x,p.y));
 const points=[...scene.objects.filter(o=>o.kind==='hoist').map(o=>({id:o.id,x:o.position[0],y:o.position[1]})),...(settings?.rigPlanManualPoints??[])]
  .filter(p=>(owners[p.id]===screen.id||nearby.has(p.id))&&!excluded.has(p.id)).sort((a,b)=>along(a.x-b.x,a.y-b.y));
 const gaps=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y)/1000);
 return {ids,gaps,uncovered,pointIds:points.map(p=>p.id),assigned,linked:!!first};
}
