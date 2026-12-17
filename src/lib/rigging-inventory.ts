import {configuredTruss,hangingPlan,mountingInfo} from './mounting.ts';
import type {Project} from './project.ts';
import {claimedSegments,defaultRigSettings,linkedTruss,objectKey,type RigSettings} from './rigs.ts';
import {drawingMotorCount,trussInventory,type ReportTruss} from './rigging-summary.ts';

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
 // Count each physical hoist once, including when a previously accepted truss
 // and an independent screen refer to the same VWX object. A manual number
 // replaces the detected set for its own run, including an explicit zero.
 function addMotors(name:string,settings:RigSettings,count:number,hash?:string,ids?:string[]){
  if(hash&&ids?.length){
   let repeated=0;
   for(const id of ids){
    const key=objectKey(hash,id);
    if(motors.has(key))repeated++;
    motors.add(key);
   }
   if(repeated){
    warnings.add(name+' · Pasikartojantis VWX motoras įtrauktas tik kartą. Patikrinkite priskyrimą.');
    count=repeated===ids.length?0:Math.max(0,count-repeated);
   }
  }
  if(!count)return;
  add('Motorai',count,'rigging',settings.supply.motors);
  add(slings(settings.slingLength),count*settings.slingsPerMotor,'rigging',settings.supply.kit);
  add('Šekeliai',count*settings.shacklesPerMotor,'rigging',settings.supply.kit);
 }
 for(const r of project.rigs??[]){
  const o=r.origin;
  if(o){
   const model=project.drawings?.vwxModels?.find(m=>m.hash===o.hash);
   if(!model)warnings.add(r.name+' · Brėžinys nepasiekiamas. Naudojami išsaugoti duomenys.');
   else if(model.settings?.excludedRigPoints?.some(id=>o.pointIds.includes(id)))warnings.add(r.name+' · Plane pasikeitė taškai. Patikrinkite motorus.');
   if(o.estimated&&o.length===r.length)warnings.add(r.name+' · Santvaros ilgis apytikslis.');
  }
  if(r.motors===null)warnings.add(r.name+' · Nenurodytas motorų kiekis. Motorai ir jų tvirtinimas neįtraukti.');
  else addMotors(r.name,r,r.motors,o?.hash,o?.pointIds);
  if(!r.model)warnings.add(r.name+' · Patikslinkite santvaros modelį.');
  if(r.length===null)warnings.add(r.name+' · Santvaros ilgis nežinomas.');
  else add(trussName(r.model),r.length,'rigging',r.supply.truss,'m');
 }
 const resolved=new Map<string,ReportTruss>();
 const unknownMotors:string[]=[];
 const partSupply=new Map<string,boolean>();
 const entries=project.screens.map(s=>{
  const current:ReportTruss=trusses.get(s.id)??configuredTruss(s,!!project.drawings?.vwxModels?.length);
  const t:ReportTruss=current.shared?current:linkedTruss(s,current,project.rigs,current.hash,current.segmentIds);
  resolved.set(s.id,t);
  return {s,t,info:mountingInfo(s,t),settings:t.shared??s.mounting?.rigging??defaultRigSettings()};
 });
 // A correction applies even when another screen sees the same hoists first.
 const independent=entries.filter(e=>e.info.mode==='hanging'&&!e.t.shared);
 for(const {s,t,settings} of independent.sort((a,b)=>Number(a.settings.motors===null)-Number(b.settings.motors===null))){
  const count=settings.motors??drawingMotorCount(t);
  if(count===null)unknownMotors.push(s.name);
  else addMotors(s.name,settings,count,t.hash,t.pointIds);
 }
 for(const {s,t,settings,info} of entries){
  if(info.mode==='standing')continue;
  if(info.mode==='unknown'){warnings.add(s.name+' · Patikslinkite montavimo būdą.');continue;}
  if(!t.shared){
   for(const {key} of t.segments??[]){
    const prev=partSupply.get(key);
    if(prev!==undefined&&prev!==settings.supply.truss)
     warnings.add('Skiriasi bendrų segmentų tiekimas. Juos įtraukėme į mūsų įrangą vieną kartą.');
    partSupply.set(key,!!prev||settings.supply.truss);
   }
   if(t.segments?.some(p=>claimed.has(p.key)))warnings.add(s.name+' · Sutampa dalis santvaros segmentų. Patikrinkite priskyrimą.');
   if(t.metres===null)warnings.add(s.name+' · Patikslinkite santvaros ilgį.');
  }
  const ours=settings.supply.screens;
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
  add(trussName(name)+' · '+length,1,'rigging',partSupply.get(part.key)??true);
 }
 for(const {info,truss,screen} of runs){
  const note=truss.source==='width'?' (pagal plotį)':'';
  add(trussName(info.trussName)+note,truss.metres??0,'rigging',screen.mounting?.rigging?.supply.truss??true,'m');
 }
 if(unknownMotors.length)warnings.add('Motorų kiekį patikslinkite prie ekranų ('+unknownMotors.join(', ')+'). Jų motorai ir tvirtinimas neįtraukti.');
 return {rows:[...rows.values()],warnings:[...warnings]};
}
