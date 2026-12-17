export const vehicles = [
 ['Bus 8 EP',420,220,220,1500], ['Bus 10 EP',490,220,230,1500], ['Bus 12 EP',590,230,230,3500],
 ['Solo truck 10 EP Axle',400.8,241.2,280,10505], ['Solo truck 15 EP',620,245,240,5000],
 ['Solo truck 18 EP',720,245,240,6000], ['Solo truck 20 EP',820,245,240,8000],
 ['Set of 765x240x270',765,240,270,6000], ['Set of 775x240x305',775,240,305,6000],
 ['Standard semitrailer 33 EP',1360,245,270,24000], ['Mega semitrailer 33 EP',1360,250,300,24000]
] as const;
export type Box={name:string;l:number;w:number;h:number;kg:number|null};
// Normalize legacy case labels without changing LED panel model names.
export function cargoName(name:string){
 return name.replace(/^P3 i(?= (?:0\.5|1\.0)$|$)/i,'P3 Infiled')
  .replace(/^P3(?= (?:0\.5|1\.0|1x0\.5)$|$)/i,'P3 Vidinis');
}
export type Line=Box & {qty:number;stack:boolean;screenCase?:boolean;rotate?:boolean;maxLevel?:number};
export function isScreenCase(b:Box & {screenCase?:boolean}){
 return b.screenCase===true||/^(?:P\d+(?:[.,]\d+)?(?:[- /]|$)|TRANSPARENT(?: |$))/i.test(b.name.trim());
}
export function maxFloor(b:Line){
 return Math.min(b.maxLevel??500,isScreenCase(b)?3:500);
}
export function newLine(box:Box,qty:number,screenCase=isScreenCase(box)):Line{
 return screenCase?{...box,qty,screenCase:true,stack:true,maxLevel:3}:{...box,qty,stack:false};
}
export function normalizeScreenLine(line:Line,manual=false):Line{
 if(!isScreenCase(line))return line;
 // Old automatic plans had stacking disabled without a level setting.
 const stack=line.stack||(!manual&&line.maxLevel===undefined&&line.screenCase===undefined);
 return {...line,screenCase:true,stack,maxLevel:maxFloor(line)};
}
export type Place={key:string;x:number;y:number;z:number;l:number;w:number;h:number;level:number;line:number};
export type Plan={vehicle:number;order?:Order;limitWeight?:boolean;lines:Line[];positions?:Place[]};
export const orders={area:'Pagal pagrindo plotą',compact:'Taupyti ilgį',list:'Pagal sąrašą',volume:'Didžiausias tūris pirmiausia',weight:'Sunkiausios pirmiausia'};
export type Order=keyof typeof orders;
export function validBox(b:Box){
 return b && typeof b.name==='string' && b.name.trim().length>0 && b.name.length<=120 &&
 [b.l,b.w,b.h].every(v=>Number.isFinite(v)&&v>=1&&v<=2000) &&
 (b.kg===null||(Number.isFinite(b.kg)&&b.kg>0&&b.kg<=100000));
}
export function validPlan(v:Plan){
 return v && (v.order===undefined||Object.hasOwn(orders,v.order)) && (v.limitWeight===undefined||typeof v.limitWeight==='boolean') && Number.isInteger(v.vehicle)&&!!vehicles[v.vehicle]&&Array.isArray(v.lines)&&v.lines.length<=100 &&
 v.lines.every(l=>validBox(l)&&Number.isInteger(l.qty)&&l.qty>0&&l.qty<=250&&typeof l.stack==='boolean' && (l.screenCase===undefined||typeof l.screenCase==='boolean') &&
 (l.rotate===undefined||typeof l.rotate==='boolean') && (l.maxLevel===undefined||(Number.isInteger(l.maxLevel)&&l.maxLevel>=1&&l.maxLevel<=500))) &&
 v.lines.reduce((n,l)=>n+l.qty,0)<=500 && (v.positions===undefined||(Array.isArray(v.positions)&&v.positions.length<=500&&v.positions.every(p=>p&&typeof p.key==='string'&&[p.x,p.y,p.z,p.l,p.w,p.h,p.level,p.line].every(Number.isFinite))));
}
export function overlaps(a:Place,b:Place){
 return a.x<b.x+b.l && b.x<a.x+a.l && a.y<b.y+b.w && b.y<a.y+a.w && a.z<b.z+b.h && b.z<a.z+a.h;
}
export function supports(a:Place,b:Place){
 return a.z+a.h===b.z && a.x<=b.x && a.y<=b.y && a.x+a.l>=b.x+b.l && a.y+a.w>=b.y+b.w;
}
export function fits(p:Place,others:Place[],plan:Plan){
 const [,l,w,h]=vehicles[plan.vehicle];
 const line=plan.lines[p.line];
 if(!line||p.level>maxFloor(line)||(line.rotate===false&&(p.l!==line.l||p.w!==line.w)))return false;
 return p.x>=0&&p.y>=0&&p.z>=0&&p.x+p.l<=l&&p.y+p.w<=w&&p.z+p.h<=h&&
 !others.some(b=>overlaps(p,b)) && (p.z===0||others.some(b=>plan.lines[b.line].stack&&b.level<maxFloor(plan.lines[b.line])&&b.level+1===p.level&&supports(b,p)));
}
// Compare longitudinal lanes in both orientations. Keep old projects and
// manually positioned layouts on their original packing strategy.
function lanes(plan:Plan, count:number){
 const [,length,width,height]=vehicles[plan.vehicle];
 const b=plan.lines[0];
 const levels=b.stack?Math.min(maxFloor(b),Math.floor(height/b.h)):1;
 if(!levels||height<b.h)return [];
 const stacks=Math.ceil(count/levels);
 let best=Infinity,normal=0,turned=0;
 for(let a=0;a<=Math.min(stacks,Math.floor(width/b.w));a++){
  const c=Math.min(stacks-a,Math.floor((width-a*b.w)/b.l));
  if(!a&&!c)continue;
  const capacity=(x:number)=>a*Math.floor((x+1e-8)/b.l)+c*Math.floor((x+1e-8)/b.w);
  if(capacity(length)<stacks)continue;
  let lo=0,hi:number=length;
  for(let j=0;j<32;j++){
   const mid=(lo+hi)/2;
   if(capacity(mid)>=stacks)hi=mid;else lo=mid;
  }
  if(hi<best){best=hi;normal=a;turned=c;}
 }
 const boxes:Place[]=[];
 for(let lane=0;lane<normal+turned;lane++){
  const [l,w,y]=lane<normal?[b.l,b.w,lane*b.w]:[b.w,b.l,normal*b.w+(lane-normal)*b.l];
  for(let row=0;(row+1)*l<=best+1e-8&&boxes.length<count;row++){
   for(let z=0;z<levels&&boxes.length<count;z++){
    boxes.push({x:row*l,y,z:z*b.h,l,w,h:b.h,level:z+1,line:0,key:'0-'+boxes.length});
   }
  }
 }
 return boxes;
}
type Area={x:number;y:number;l:number;w:number;z:number;level:number;surface:string};
type Layout={placed:Place[];missed:number[];overweight:number[]};

// A free rectangle belongs to the floor or to exactly one supporting case.
// Split every intersecting rectangle on that surface, then discard contained fragments.
function occupy(free:Area[],slot:Area,p:Place,line:Line,roof:number){
 const next:Area[]=[],right=p.x+p.l,end=p.y+p.w;
 for(const a of free){
  const r=a.x+a.l,t=a.y+a.w;
  if(a.surface!==slot.surface||p.x>=r||p.y>=t||right<=a.x||end<=a.y){next.push(a);continue;}
  if(p.x>a.x)next.push({...a,l:p.x-a.x});
  if(p.y>a.y)next.push({...a,w:p.y-a.y});
  if(right<r)next.push({...a,x:right,l:r-right});
  if(end<t)next.push({...a,y:end,w:t-end});
 }
 const keep=next.filter((a,i)=>a.surface!==slot.surface||!next.some((b,j)=>
  a.surface===b.surface&&b.x<=a.x&&b.y<=a.y&&b.x+b.l>=a.x+a.l&&b.y+b.w>=a.y+a.w&&
  (j<i||b.l*b.w>a.l*a.w)));
 if(line.stack&&p.level<maxFloor(line)&&p.z+p.h<roof)
  keep.push({x:p.x,y:p.y,l:p.l,w:p.w,z:p.z+p.h,level:p.level+1,surface:p.key});
 return keep;
}

function mixed(plan:Plan,baseline:Layout){
 const [,length,width,roof,capacity]=vehicles[plan.vehicle];
 const priorities=[(b:Line)=>b.l*b.w,(b:Line)=>Math.max(b.l,b.w),
  (b:Line)=>b.l*b.w*b.h,(b:Line)=>b.l*b.w*(b.stack?2:1),(b:Line)=>-b.l*b.w,()=>0];
 let best=baseline,bestStats=totals(plan,baseline.placed);
 const seen=new Set<string>();
 for(const score of priorities){
  const order=plan.lines.map((_,i)=>i).sort((a,b)=>score(plan.lines[b])-score(plan.lines[a]));
  if(seen.has(order.join()))continue;
  seen.add(order.join());
  for(let mode=0;mode<4;mode++){
   let free:Area[]=[{x:0,y:0,l:length,w:width,z:0,level:1,surface:'floor'}];
   const placed:Place[]=[],missed:number[]=[],overweight=plan.lines.map(()=>0);
   let remaining:number=capacity,used=0;
   for(const i of order){
    const b=plan.lines[i],sizes=[[b.l,b.w]];
    if(b.rotate!==false&&b.l!==b.w)sizes.push([b.w,b.l]);
    for(let n=0;n<b.qty;n++){
     if(plan.limitWeight&&(b.kg??0)>remaining+1e-8){overweight[i]=b.qty-n;break;}
     let cost=Infinity,slot:Area|undefined,l=0,w=0;
     for(const a of free){
      if(a.level>maxFloor(b)||a.z+b.h>roof)continue;
      for(const [dx,dy] of sizes){
       if(dx>a.l||dy>a.w)continue;
       const end=a.x+dx,gap=a.w-dy;
       const rank=mode===0?end+a.y/1000:
        mode===1?Math.max(used,end)+gap/1000+end/1e7:
        mode===2?a.x+dy/1000+a.y/1e7:
        Math.max(used,end)+Math.min(a.l-dx,gap)/1000+a.x/1e7;
       const value=rank-(a.level>1?2000:0);
       if(value<cost){slot=a;cost=value;l=dx;w=dy;}
      }
     }
     if(!slot){missed[i]=b.qty-n;break;}
     const {x,y,z,level}=slot;
     const p={x,y,z,level,l,w,h:b.h,key:i+'-'+n,line:i};
     placed.push(p);used=Math.max(used,x+l);remaining-=b.kg??0;
     free=occupy(free,slot,p,b,roof);
    }
   }
   if(placed.length<best.placed.length)continue;
   const stats=totals(plan,placed);
   if(placed.length===best.placed.length&&(stats.volume<bestStats.volume||
    (stats.volume===bestStats.volume&&stats.used>=bestStats.used)))continue;
   if(!placed.every(p=>fits(p,placed.filter(q=>q!==p),plan)))continue;
   best={placed,missed,overweight};bestStats=stats;
  }
 }
 return best;
}

function initial(plan:Plan):Layout{
 const placed:Place[]=[];const missed:number[]=[];
 const priority=(b:Line)=>plan.order==='list'?0:plan.order==='weight'?b.kg??-1:b.l*b.w*(plan.order==='volume'?b.h:1);
 const order=plan.lines.map((b,i)=>({b,i})).sort((a,b)=>priority(b.b)-priority(a.b));
 let remaining:number=vehicles[plan.vehicle][4];
 const overweight=plan.lines.map(()=>0);
 const corners=[{x:0,y:0,z:0,level:1}];
 for(const {b,i} of order)for(let n=0;n<b.qty;n++){
  if(plan.limitWeight&&(b.kg??0)>remaining+1e-8){
   overweight[i]+=b.qty-n;break;
  }
  let best:Place|undefined;
  const sizes=[[b.l,b.w]];
  if(b.rotate!==false&&b.l!==b.w)sizes.push([b.w,b.l]);
  for(const c of corners)for(const [l,w] of sizes){
   const p={...c,l,w,h:b.h,line:i,key:i+'-'+n};
   if(best&&(p.x+l>best.x+best.l||(p.x+l===best.x+best.l&&p.y>=best.y)))continue;
   if(fits(p,placed,plan))best=p;
  }
  if(!best){missed[i]=b.qty-n;break;}
  const p=best;placed.push(p);remaining-=b.kg??0;
  const k=corners.findIndex(c=>c.x===p.x&&c.y===p.y&&c.z===p.z);corners.splice(k,1);
  corners.push({x:p.x+p.l,y:p.y,z:p.z,level:p.level},{x:p.x,y:p.y+p.w,z:p.z,level:p.level});
  if(b.stack&&p.level<maxFloor(b))corners.push({x:p.x,y:p.y,z:p.z+p.h,level:p.level+1});
 }
 if(plan.order==='compact'&&plan.lines.length===1&&plan.lines[0].rotate!==false){
  const count=plan.lines[0].qty-overweight[0];
  const alt=lanes(plan,count);
  if(alt.length===count&&count>0&&(alt.length>placed.length||totals(plan,alt).used<totals(plan,placed).used)
   &&alt.every(p=>fits(p,alt.filter(b=>p!==b),plan))){
   placed.splice(0,placed.length,...alt);
   missed[0]=0;
  }
 }
 return {placed,missed,overweight};
}

export function pack(plan:Plan):Layout{
 const original=initial(plan);
 const optimized=plan.order==='compact'&&plan.lines.length>1?mixed(plan,original):original;
 for(const {placed,missed,overweight} of optimized===original?[original]:[optimized,original]){
 // Manual changes may move or rotate boxes within their original layer.
 if(plan.positions?.length===placed.length){
  const auto=new Map(placed.map(b=>[b.key,b]));
  const seen=new Set<string>();
  const manual=plan.positions;
  if(manual.every((p,i)=>{
   const a=auto.get(p.key);
   if(!a||seen.has(p.key)||a.line!==p.line||a.z!==p.z||a.level!==p.level||a.h!==p.h)return false;
   seen.add(p.key);
   return ((a.l===p.l&&a.w===p.w)||(a.l===p.w&&a.w===p.l))&&fits(p,manual.filter((_,j)=>j!==i),plan);
  }))return {placed:manual,missed,overweight};
 }
 }
 return optimized;
}

export function totals(plan:Plan,placed:Place[]){
 const [,length,width,height,capacity]=vehicles[plan.vehicle];
 const used=Math.max(0,...placed.map(p=>p.x+p.l));
 let kg=0,unknown=0,volume=0,floor=0;
 for(const p of placed){
  const mass=plan.lines[p.line].kg;
  if(mass===null)unknown++;else kg+=mass;
  volume+=p.l*p.w*p.h;
  if(p.z===0)floor+=p.l*p.w;
 }
 return {used:used/100,free:(length-used)/100,kg,unknown,capacity,
  volume:volume/1e6,totalVolume:length*width*height/1e6,freeFloor:(length*width-floor)/1e4};
}

export type Fleet=Plan|{trucks:Plan[];active:number};
export function validFleet(value:Fleet){
 if(!value||typeof value!=='object')return false;
 if(!('trucks' in value))return validPlan(value);
 return Array.isArray(value.trucks)&&Number.isInteger(value.active)&&value.active>=0&&
  value.active<value.trucks.length&&value.trucks.every(p=>validPlan(p)&&!('trucks' in p));
}
export function trucksOf(value:Fleet):Plan[]{
 return 'trucks' in value?value.trucks:[value];
}
export function fleetOf(trucks:Plan[],active:number):Fleet{
 if(!trucks.length)throw Error('Reikia bent vienos transporto priemonės.');
 return trucks.length===1?trucks[0]:{trucks,active:Math.max(0,Math.min(active,trucks.length-1))};
}
export function splitRemainder(plan:Plan,result:Layout):[Plan,Plan]{
 const kept:Line[]=[],rest:Line[]=[];
 plan.lines.forEach((line,i)=>{
  const left=(result.missed[i]??0)+(result.overweight[i]??0);
  if(left<line.qty)kept.push({...line,qty:line.qty-left});
  if(left)rest.push({...line,qty:left});
 });
 return [{...plan,positions:undefined,lines:kept},{...plan,positions:undefined,lines:rest}];
}
