import type {Screen} from './project.ts';
import type {TrussLength} from './mounting.ts';

export const supplyKeys=['motors','kit','truss','screens'] as const;
export type Supply=Record<typeof supplyKeys[number],boolean>;
export type RigSettings={
 motors:number|null;
 supply:Supply;
 slingsPerMotor:number;
 slingLength:number;
 shacklesPerMotor:number;
};
type RigValues={name:string;model:string;length:number|null;motors:number|null};
export type RigOrigin=RigValues & {
 hash:string;layer:string;segmentIds:string[];pointIds:string[];estimated:boolean;
};
export type Rig=RigValues & RigSettings & {
 id:string;
 installMotors:boolean;
 origin?:RigOrigin;
};
export const rigLimit=200;
export function defaultRigSettings():RigSettings{
 return {motors:null,supply:{motors:true,kit:true,truss:true,screens:true},slingsPerMotor:2,slingLength:2,shacklesPerMotor:3};
}
export function newRig(rigs:Rig[],origin?:RigOrigin):Rig{
 const name=uniqueRigName(rigs,origin?.name);
 return {...defaultRigSettings(),id:crypto.randomUUID(),name,model:origin?.model??'Global Truss F45',
  length:origin?.length??null,motors:origin?.motors??null,origin,installMotors:true};
}
export function uniqueRigName(rigs:Rig[],base?:string){
 const names=new Set(rigs.map(r=>r.name));
 const start=base?.trim().slice(0,100);
 if(start&&!names.has(start))return start;
 let i=1;
 const prefix=start?start.slice(0,92)+' · ':'T';
 while(names.has(prefix+i))i++;
 return prefix+i;
}
const isLabel=(value:unknown,max=100):value is string=>typeof value==='string'&&value.length<=max;
const positive=(n:number)=>Number.isFinite(n)&&n>0&&n<=10000;
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=10000;
export const validRigSettings=(r:RigSettings)=>!!r&&(r.motors===null||count(r.motors))&&
 count(r.slingsPerMotor)&&count(r.shacklesPerMotor)&&positive(r.slingLength)&&supplyKeys.every(k=>typeof r.supply?.[k]==='boolean');
const validValues=(r:RigValues)=>!!r&&isLabel(r.name)&&isLabel(r.model,200)
 &&(r.length===null||positive(r.length))&&(r.motors===null||count(r.motors));
const validIds=(ids:string[])=>Array.isArray(ids)&&ids.length<=50000&&ids.every(id=>isLabel(id,1024)&&!!id)&&ids.length===new Set(ids).size;
export function validRigs(rigs:Rig[]){
 if(!Array.isArray(rigs)||rigs.length>rigLimit)return false;
 const seen=new Set<string>(),segments=new Set<string>();
 for(const r of rigs){
  if(!validValues(r)||!r.name.trim()||!isLabel(r.id,150)||!r.id||seen.has(r.id)||!validRigSettings(r)
   ||typeof r.installMotors!=='boolean')return false;
  seen.add(r.id);
  if(r.origin===undefined)continue;
  const o=r.origin;
  if(!validValues(o)||!isLabel(o.hash,512)||!o.hash||!isLabel(o.layer,500)||typeof o.estimated!=='boolean'
   ||!validIds(o.pointIds)||!validIds(o.segmentIds)||!o.segmentIds.length)return false;
  for(const id of o.segmentIds){
   const key=objectKey(o.hash,id);
   if(segments.has(key))return false;
   segments.add(key);
  }
 }
 return true;
}
export const objectKey=(hash:string,id:string)=>hash+'/'+id;
export function claimedSegments(rigs:Rig[]){
 const keys=new Set<string>();
 for(const {origin} of rigs)if(origin)for(const id of origin.segmentIds)keys.add(objectKey(origin.hash,id));
 return keys;
}
export function rigEdited(rig:Rig){
 const o=rig.origin;
 return !!o&&(o.model!==rig.model||o.motors!==rig.motors||o.length!==rig.length);
}
// Only link a drawing implicitly if all of this screen's segments belong to
// one accepted run in this exact file. A manual link always has priority.
export function linkedTruss(screen:Screen,t:TrussLength,rigs:Rig[]|undefined,hash?:string,ids?:string[]):TrussLength{
 if(!rigs?.length||t.drawing?.mode==='standing'||(screen.mounting?.source!=='drawing'&&screen.mounting?.mode==='standing'))return t;
 let shared=rigs.find(r=>r.id===screen.mounting?.rigId);
 if(!shared&&hash&&ids?.length&&screen.mounting?.source==='drawing'){
  shared=rigs.find(({origin})=>{
   if(!origin||origin.hash!==hash)return false;
   const segments=new Set(origin.segmentIds);
   return ids.every(id=>segments.has(id));
  });
 }
 if(!shared)return t;
 const o=shared.origin;
 return {metres:shared.length,source:o&&o.length===shared.length?o.estimated?'bounds':'vwx':'manual',
  shared,drawing:t.drawing,pointIssue:'Santvaros apkrovas reikia įvertinti pagal visų jai priskirtų ekranų vietas.',
  ...(shared.length===null?{issue:'Patikslinkite santvaros ilgį.'}:{})};
}
