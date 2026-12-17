import {configuredTruss,hangingPlan,mountingInfo} from './mounting.ts';
import type {Project} from './project.ts';
import {claimedSegments,linkedTruss,objectKey} from './rigs.ts';
import {trussInventory,type ReportTruss} from './rigging-summary.ts';

export type RigInventoryRow={name:string;unit:string;rigging:number;screens:number;total:number;ours:number;others:number};
const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:6});
const slings=(n:number|null)=>n===null?'Stropai (ilgį tikslinti)':'Stropai '+f(n)+' m';
const trussName=(name:string)=>name||'Santvara (tipą tikslinti)';

// A project run is a physical assembly, independent of how many screens hang
// on it. Installation responsibility never changes who supplies the material.
export function rigInventory(project:Project,trusses:ReadonlyMap<string,ReportTruss>){
 const rows=new Map<string,RigInventoryRow>();
 const warnings=new Set<string>(),motors=new Set<string>();
 const claimed=claimedSegments(project.rigs??[]);
 function add(name:string,quantity:number,where:'rigging'|'screens',ours:boolean,unit='vnt.'){
  if(!quantity)return;
  const key=JSON.stringify([name,unit]);
  const row=rows.get(key)??{name,unit,rigging:0,screens:0,total:0,ours:0,others:0};
  row[where]+=quantity;
  row[ours?'ours':'others']+=quantity;
  row.total+=quantity;
  rows.set(key,row);
 }
 for(const r of project.rigs??[]){
  const o=r.origin;
  let count=r.motors;
  if(o){
   const model=project.drawings?.vwxModels?.find(m=>m.hash===o.hash);
   if(!model)warnings.add(r.name+' · Brėžinys nepasiekiamas. Naudojami išsaugoti duomenys.');
   else if(model.settings?.excludedRigPoints?.some(id=>o.pointIds.includes(id)))warnings.add(r.name+' · Plane pasikeitė taškai. Patikrinkite motorus.');
   if(o.estimated&&o.length===r.length)warnings.add(r.name+' · Santvaros ilgis apytikslis.');
   if(o.motors===count&&count===o.pointIds.length){
    for(const id of o.pointIds){
     const key=objectKey(o.hash,id);
     if(motors.has(key)){
      count--;
      warnings.add(r.name+' · Pasikartojantis VWX motoras įtrauktas tik kartą. Patikrinkite priskyrimą.');
     }
     motors.add(key);
    }
   }
  }
  if(count===null)warnings.add(r.name+' · Nenurodytas motorų kiekis. Motorai ir jų tvirtinimas neįtraukti.');
  else{
   add('Motorai',count,'rigging',r.supply.motors);
   add(slings(r.slingLength),count*r.slingsPerMotor,'rigging',r.supply.kit);
   add('Šekeliai',count*r.shacklesPerMotor,'rigging',r.supply.kit);
  }
  if(!r.model)warnings.add(r.name+' · Patikslinkite santvaros modelį.');
  if(r.length===null)warnings.add(r.name+' · Santvaros ilgis nežinomas.');
  else add(trussName(r.model),r.length,'rigging',r.supply.truss,'m');
 }
 const resolved=new Map<string,ReportTruss>();
 const unlinked:string[]=[];
 for(const s of project.screens){
  const current:ReportTruss=trusses.get(s.id)??configuredTruss(s,!!project.drawings?.vwxModels?.length);
  const t=current.shared?current:linkedTruss(s,current,project.rigs,current.hash,current.segmentIds);
  resolved.set(s.id,t);
  const info=mountingInfo(s,t);
  if(info.mode==='standing')continue;
  if(info.mode==='unknown'){warnings.add(s.name+' · Patikslinkite montavimo būdą.');continue;}
  if(!t.shared){
   unlinked.push(s.name);
   if(current.segments?.some(p=>claimed.has(p.key)))warnings.add(s.name+' · Sutampa dalis santvaros segmentų. Patikrinkite priskyrimą.');
   if(t.metres===null)warnings.add(s.name+' · Patikslinkite santvaros ilgį.');
  }
  const ours=t.shared?.supply.screens??true;
  const plan=hangingPlan(s);
  if(!plan.supported)warnings.add(s.name+' · Patikslinkite rėmus ir tvirtinimo kiekius.');
  if(plan.slingCount&&info.sling===null)warnings.add(s.name+' · Patikslinkite stropų ilgį.');
  add(slings(info.sling),plan.slingCount,'screens',ours);
  add('Šekeliai',plan.shackleCount,'screens',ours);
  add('Pakabinimo rėmai 1 m · '+(s.mixed?.large.name??s.panel.name),plan.fullFrames,'screens',ours);
  add('Pakabinimo rėmai 0,5 m · '+s.panel.name,plan.halfFrames,'screens',ours);
 }
 // Preserve the segment lists on older drawings that have no project runs.
 const {pieces,runs}=trussInventory(project,resolved);
 for(const {part,name} of pieces.values()){
  const length=part.metres===null?'ilgį tikslinti':(part.estimated?'apie ':'')+f(part.metres)+' m';
  add(trussName(name)+' · '+length,1,'rigging',true);
 }
 for(const {info,truss} of runs){
  const note=truss.source==='width'?' (pagal plotį)':'';
  add(trussName(info.trussName)+note,truss.metres??0,'rigging',true,'m');
 }
 if(unlinked.length)warnings.add('Nepriskirta projekto santvara ('+unlinked.join(', ')+'). Motorai neįtraukti, ekrano komplektaciją tiekiame mes.');
 return {rows:[...rows.values()],warnings:[...warnings]};
}
