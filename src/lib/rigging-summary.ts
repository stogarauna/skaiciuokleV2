import type {Project} from './project.ts';
import {configuredTruss,defaultMounting,equipmentFields,hangingPlan,mountingSummary,selectedSlingLength,type EquipmentWeights,type Mounting,type TrussLength,type WeightGroup} from './mounting.ts';
import {mountingDrawingReader,vwxMounting} from './vwx-mounting.ts';

type RiggingProject=Pick<Project,'screens'|'drawings'>;
type Segment={key:string;metres:number|null;estimated:boolean};
export type ReportTruss=TrussLength & {segments?:Segment[]};
const f=(value:number)=>value.toLocaleString('lt-LT',{maximumFractionDigits:3});

export async function projectTrusses(project:RiggingProject,readDrawing:ReturnType<typeof mountingDrawingReader>){
 const trusses=new Map<string,ReportTruss>();
 const owners=new Map<string,Set<string>>();
 for(const screen of project.screens){
  if(screen.mounting?.mode==='standing')continue;
  const view=await readDrawing(project.drawings,screen.vwxSource,Object.keys(screen.mounting?.vwxTrusses??{}));
  if(!view?.scene){
   trusses.set(screen.id,configuredTruss(screen,!!project.drawings?.vwxModels?.length));
   continue;
  }
  const rig=vwxMounting(screen,view.model,view.scene);
  const byId=new Map(rig.chosen.map(p=>[p.o.id,p]));
  const segments=rig.selected.map(id=>{
   const p=byId.get(id);
   return {key:view.model.hash+'/'+id,metres:p?.m??null,estimated:p?.estimated??false};
  });
  trusses.set(screen.id,{...rig.truss,segments});
  // A manually selected subset may still belong to the same continuous run.
  for(const id of new Set([...rig.selected,...rig.detected.ids])){
   const key=view.model.hash+'/'+id;
   const screens=owners.get(key)??new Set<string>();
   screens.add(screen.id);
   owners.set(key,screens);
  }
 }
 for(const screenIds of owners.values()){
  if(screenIds.size<2)continue;
  for(const id of screenIds){
   trusses.get(id)!.beamIssue='Keli ekranai naudoja tą pačią santvarą. Reikia skaičiuoti visos santvaros apkrovas kartu.';
  }
 }
 return trusses;
}
function segmentLabel(part:Segment){
 if(part.metres===null)return 'ilgis nežinomas';
 return (part.estimated?'apie ':'')+f(part.metres)+' m';
}
function partsList(parts:Segment[]){
 const counts=new Map<string,number>();
 for(const p of parts){
  const text=segmentLabel(p);
  counts.set(text,(counts.get(text)??0)+1);
 }
 return Array.from(counts,([text,count])=>count===1?text:count+' × '+text).join(' + ');
}
export const riggingColumns=['Ekranas','Ekrano plotis','Pakabinimo rėmai','Stropai','Šekeliai','Santvaros segmentai (VWX)','Santvaros ilgis'];
export function riggingRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>,groupByConfiguration=false){
 const rows:string[][]=[];
 const grouped=new Map<string,string[]>();
 for(const [index,screen] of project.screens.entries()){
  if(screen.mounting?.mode==='standing')continue;
  const t:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const plan=hangingPlan(screen);
  const frames=[plan.fullFrames&&plan.fullFrames+' × 1 m',plan.halfFrames&&plan.halfFrames+' × 0,5 m'].filter(Boolean).join(' + ');
  const measured=t.source==='manual'||t.source==='confirmed';
  const approx=t.source==='width'||t.source==='bounds';
  let total=t.metres===null?'Nenustatytas':(approx?'apie ':'')+f(t.metres)+' m';
  if(t.source==='width')total+=' (pagal plotį)';
  if(measured)total+=' (įvesta ranka)';
  const hardware=[plan.supported?frames||'—':'Tikslinti',
   plan.supported?plan.attachments+' × '+selectedSlingLength(screen.mounting??defaultMounting())+' m':'Tikslinti',
   plan.supported?plan.attachments+' vnt.':'Tikslinti',partsList(t.segments??[])||'—',total];
  if(!groupByConfiguration){
   rows.push([screen.name,f(plan.width)+' m',...hardware]);
   continue;
  }
  // Equal counts can refer to incompatible frames or different truss types.
  const key=JSON.stringify([screen.panel.name,screen.mixed?.large.name,screen.mounting?.truss??defaultMounting().truss,
   plan.width,t.source,...hardware]);
  const existing=grouped.get(key);
  if(existing){
   existing[0]+=', '+(index+1);
  }else{
   const row=[String(index+1),...hardware];
   grouped.set(key,row);
   rows.push(row);
  }
 }
 return rows;
}

// Object IDs are local to a VWX file. Segment keys include the model hash.
function trussInventory(project:RiggingProject,trusses:ReadonlyMap<string,ReportTruss>){
 const pieces=new Map<string,{type:Mounting['truss']|null;part:Segment}>();
 const runs:{type:Mounting['truss'];truss:ReportTruss}[]=[];
 for(const screen of project.screens){
  if(screen.mounting?.mode==='standing')continue;
  const type=(screen.mounting??defaultMounting()).truss;
  const truss:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  if(!truss.segments?.length){runs.push({type,truss});continue;}
  for(const part of truss.segments){
   const prev=pieces.get(part.key);
   if(!prev){pieces.set(part.key,{type,part});continue;}
   if(prev.type!==type)prev.type=null;
   if(prev.part.metres!==part.metres)prev.part={...prev.part,metres:null};
  }
 }
 return {pieces,runs};
}

export function projectHangingWeight(project:RiggingProject,weights:EquipmentWeights,trusses:ReadonlyMap<string,ReportTruss>){
 const groups:Record<WeightGroup,number>={panels:0,frames:0,slings:0,shackles:0,trusses:0};
 const missing=new Set<WeightGroup>();
 let estimated=false,count=0;
 for(const screen of project.screens){
  if(screen.mounting?.mode==='standing')continue;
  count++;
  const truss:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const summary=mountingSummary(screen,weights,truss);
  if(truss.metres===null||truss.issue)missing.add('trusses');
  if(!summary.framesSupported){missing.add('frames');missing.add('slings');missing.add('shackles');}
  estimated||=truss.metres!==null&&(truss.source==='width'||truss.source==='bounds');
  for(const line of summary.lines){
   if(line.kg===null)missing.add(line.group);
   else if(line.group!=='trusses')groups[line.group]+=line.quantity*line.kg;
  }
 }
 const {pieces,runs}=trussInventory(project,trusses);
 function addTruss(type:Mounting['truss']|null,metres:number|null){
  const kgPerMetre=type===null?null:weights[type];
  if(kgPerMetre===null||metres===null){missing.add('trusses');return;}
  groups.trusses+=metres*kgPerMetre;
 }
 for(const {type,part} of pieces.values())addTruss(type,part.metres);
 for(const {type,truss} of runs)addTruss(type,truss.metres);
 return {groups,total:Object.values(groups).reduce((sum,kg)=>sum+kg,0),count,missing,estimated};
}

export function trussStockRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>){
 const {pieces,runs}=trussInventory(project,trusses);
 const counts=new Map<string,number>();
 for(const {type,part} of pieces.values()){
  const name=type===null?'Santvara (tipą patikslinti)':equipmentFields[type].name;
  const key=name+' · '+segmentLabel(part);
  counts.set(key,(counts.get(key)??0)+1);
 }
 const lengths=new Map<string,number>();
 for(const {type,truss} of runs){
  if(truss.metres===null)continue;
  const key=equipmentFields[type].name+' · '+(truss.source==='width'?'įvertis pagal plotį':truss.source==='manual'?'įvesta ranka':'pagal VWX');
  lengths.set(key,(lengths.get(key)??0)+truss.metres);
 }
 return [...Array.from(counts,([key,count])=>[key,count+' vnt.']),
  ...Array.from(lengths,([key,metres])=>[key,f(metres)+' m'])];
}
