import {withMountSource} from './drawing-mount.ts';
import {defaultMounting} from './mounting.ts';
import type {Screen} from './project.ts';
import type {RigXY} from './vwx-rig-plan.ts';
import type {VwxViewSettings} from './vwx-view.ts';

export function editRigAssignment(settings:VwxViewSettings,id:string|undefined,at:RigXY,screenId:string,remove:boolean):VwxViewSettings {
 const points=settings.rigPlanManualPoints??[];
 const owners={...settings.rigPlanScreenAssignments};
 if (!id) {
  if (remove||!Number.isFinite(at.x)||!Number.isFinite(at.y))return settings;
  const nextId='manual-'+crypto.randomUUID();
  if(screenId)owners[nextId]=screenId;
  return {...settings,rigPlanManualPoints:[...points,{id:nextId,x:at.x,y:at.y}],rigPlanScreenAssignments:owners};
 }
 if(remove) {
  delete owners[id];
  if(points.some(p=>p.id===id)) {
   const rigPlanAxes=settings.rigPlanAxes?.map(axis=>axis.excludedIds?.includes(id)
    ?{...axis,excludedIds:axis.excludedIds.filter(pointId=>pointId!==id)}:axis);
   return {...settings,rigPlanManualPoints:points.filter(p=>p.id!==id),rigPlanScreenAssignments:owners,
    ...(rigPlanAxes?{rigPlanAxes}:{}),...(settings.excludedRigPoints?{excludedRigPoints:settings.excludedRigPoints.filter(pointId=>pointId!==id)}:{})};
  }
  const excluded=new Set(settings.excludedRigPoints);
  excluded.add(id);
  return {...settings,excludedRigPoints:[...excluded],rigPlanScreenAssignments:owners};
 }
 if(!screenId)return settings;
 if(owners[id]===screenId)delete owners[id];
 else owners[id]=screenId;
 return {...settings,rigPlanScreenAssignments:owners};
}

export function rigCountsByScreen(settings:VwxViewSettings,nativeHoists:readonly {id:string}[]) {
 const selected=new Set(nativeHoists.map(p=>p.id));
 for(const p of settings.rigPlanManualPoints??[])selected.add(p.id);
 for(const id of settings.excludedRigPoints??[])selected.delete(id);
 const counts=new Map<string,number>();
 for(const [id,screenId] of Object.entries(settings.rigPlanScreenAssignments??{})) {
  if(selected.has(id))counts.set(screenId,(counts.get(screenId)??0)+1);
 }
 return counts;
}

// A live link reads its points from the file and keeps any manual values intact.
export function withDrawingSupportCount(screen:Screen,count:number,hash?:string):Screen {
 if(hash){
  if(!Number.isInteger(count)||count<1)throw Error(screen.name+' – plane nepriskirta kabinimo taškų.');
  const linked=withMountSource(screen,'drawing',hash);
  // An explicit transfer replaces a typed estimate, even for the same file.
  return {...linked,mounting:{...linked.mounting!,drawingSupportCount:undefined}};
 }
 if(!Number.isInteger(count)||count<2||count>8)throw Error(screen.name+' – kabinimui reikia 2–8 patvirtintų taškų.');
 return {...screen,mounting:{...(screen.mounting??defaultMounting()),mode:'hanging',supportCount:count}};
}
