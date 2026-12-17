import type {Project} from './project.ts';
import {configuredTruss,hangingPlan,mountingInfo,mountingSummary,trussModelKey,trussRate,trussUnitWeight,type EquipmentWeights,type Mounting,type TrussLength,type WeightGroup} from './mounting.ts';
import {claimedSegments,linkedTruss} from './rigs.ts';
import {mountingDrawingReader,readMountView,vwxMounting} from './vwx-mounting.ts';
import {trussIdentity} from './drawing-mount.ts';

type RiggingProject=Pick<Project,'screens'|'drawings'|'rigs'>;
type Segment={key:string;metres:number|null;estimated:boolean;identity?:ReturnType<typeof trussIdentity>};
export type ReportTruss=TrussLength & {segments?:Segment[];pointIds?:string[];segmentIds?:string[];hash?:string;overlap?:boolean};
const f=(value:number)=>value.toLocaleString('lt-LT',{maximumFractionDigits:3});

// Only pointIds from projectTrusses identify actual VWX hoist objects. The
// support count also includes hand-marked points and is never a motor count.
export function drawingMotorCount(t:ReportTruss){
 return t.hash&&t.drawing?.mode==='hanging'&&t.pointIds?.length?t.pointIds.length:null;
}

export function mountingRows(screens:Project['screens'],report:ReadonlyMap<string,ReportTruss>){
 return screens.map(screen=>{
  const truss:ReportTruss=report.get(screen.id)??configuredTruss(screen);
  return {screen,truss,info:mountingInfo(screen,truss),plan:hangingPlan(screen)};
 });
}

export async function projectTrusses(project:RiggingProject,readDrawing:ReturnType<typeof mountingDrawingReader>){
 const trusses=new Map<string,ReportTruss>();
 for(const screen of project.screens){
  if(screen.mounting?.source!=='drawing'&&screen.mounting?.mode==='standing')continue;
  const view=await readMountView(screen,project.drawings,readDrawing);
  if(view?.plan){trusses.set(screen.id,linkedTruss(screen,view.plan,project.rigs));continue;}
  if(!view?.scene||!view.model){
   trusses.set(screen.id,linkedTruss(screen,configuredTruss(screen,!!project.drawings?.vwxModels?.length),project.rigs));
   continue;
  }
  const rig=vwxMounting(screen,view.model,view.scene);
  const byId=new Map(rig.chosen.map(p=>[p.o.id,p]));
  const segments=rig.selected.map(id=>{
   const p=byId.get(id);
   return {key:view.model!.hash+'/'+id,metres:p?.m??null,estimated:p?.estimated??false,
    ...(p&&rig.truss.drawing?{identity:trussIdentity(p.o)}:{})};
  });
  const hash=view.model.hash;
  const truss=linkedTruss(screen,rig.truss,project.rigs,hash,rig.selected);
  const hoists=new Set(view.scene.objects.filter(o=>o.kind==='hoist').map(o=>o.id));
  trusses.set(screen.id,{...truss,segments,hash,segmentIds:rig.selected,pointIds:rig.detected.pointIds.filter(id=>hoists.has(id))});
 }
 applyDrawingTrussEdits(project,trusses);
 return trusses;
}

// A manual total replaces the inventory of an independent run. Never replace
// individual pieces with a total if any piece also belongs to another run.
function applyDrawingTrussEdits(project:RiggingProject,trusses:Map<string,ReportTruss>){
 const seen=claimedSegments(project.rigs??[]);
 const overlap=new Set<string>();
 for(const t of trusses.values()){
  if(t.shared||t.drawing?.mode!=='hanging')continue;
  for(const {key} of t.segments??[]){
   if(seen.has(key))overlap.add(key);
   seen.add(key);
  }
 }
 for(const {id,mounting:m} of project.screens){
  const t=trusses.get(id);
  if(!t?.drawing||t.shared||t.drawing.mode!=='hanging'||m?.source!=='drawing')continue;
  if(t.segments?.some(p=>overlap.has(p.key)))t.overlap=true;
  if(m.drawingTrussName){
   const name=m.drawingTrussName,key=trussModelKey(name);
   t.drawing={...t.drawing,trussName:name,trussKey:key};
   for(const p of t.segments??[])p.identity={name,key};
  }
  if(m.drawingTrussM!==undefined){
   if(t.overlap){
    t.issue='Dalis segmentų naudojama kelis kartus. Bendras įvestas ilgis netaikomas. Patikrinkite projekto santvaras.';
    continue;
   }
   t.metres=m.drawingTrussM;
   t.source='manual';
   delete t.segments;
   delete t.issue;
  }
 }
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
export const riggingColumns=['Ekranas','Ekrano plotis','Pakabinimo rėmai','Stropai','Šekeliai','Santvara ir segmentai','Santvaros ilgis','Pakabinimo taškai'];
export function riggingRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>,groupByConfiguration=false){
 const rows:string[][]=[];
 const grouped=new Map<string,string[]>();
 for(const [index,screen] of project.screens.entries()){
  const t:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const info=mountingInfo(screen,t);
  if(info.mode==='standing')continue;
  const plan=hangingPlan(screen);
  if(info.mode==='unknown'){
   rows.push([...(groupByConfiguration?[String(index+1)]:[screen.name,f(plan.width)+' m']),'Tikslinti montavimą','—','—','—','—','—']);
   continue;
  }
  const frames=[plan.fullFrames&&plan.fullFrames+' × 1 m',plan.halfFrames&&plan.halfFrames+' × 0,5 m'].filter(Boolean).join(' + ');
  const measured=t.source==='manual'||t.source==='confirmed';
  const approx=t.source==='width'||t.source==='bounds';
  let total=t.metres===null?'Nenustatytas':(approx?'apie ':'')+f(t.metres)+' m';
  if(t.source==='width')total+=' (pagal plotį)';
  if(measured)total+=' (įvesta ranka)';
  const beam=t.shared?[t.shared.name,info.trussName||'Tipą tikslinti'].join(' · '):
   t.drawing||screen.mounting?.source==='manual'?[info.trussName||'Tipą tikslinti',info.run,partsList(t.segments??[])].filter(Boolean).join(' · '):partsList(t.segments??[]);
  const points=!info.points?'Tikslinti':t.drawing&&info.points!==t.drawing.points
   ?info.points+' (plane '+t.drawing.points+')':String(info.points);
  const known=plan.supported||screen.mounting?.slingCount!==undefined;
  const slings=info.sling===null?plan.slingCount+' vnt.'+(plan.slingCount?' (ilgį tikslinti)':''):plan.slingCount+' × '+f(info.sling)+' m';
  const hardware=[plan.supported?frames||'—':'Tikslinti',known?slings:'Tikslinti',
   known?plan.shackleCount+' vnt.':'Tikslinti',beam||'—',total,points];
  if(!groupByConfiguration){
   rows.push([screen.name,f(plan.width)+' m',...hardware]);
   continue;
  }
  // Equal counts can refer to incompatible frames or different truss types.
  const key=JSON.stringify([screen.panel.name,screen.mixed?.large.name,info.trussName,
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
export function trussInventory(project:RiggingProject,trusses:ReadonlyMap<string,ReportTruss>){
 const claimed=claimedSegments(project.rigs??[]);
 const pieces=new Map<string,{type:Mounting['truss']|null;name:string;part:Segment}>();
 const runs:{screen:Project['screens'][number];info:ReturnType<typeof mountingInfo>;truss:ReportTruss}[]=[];
 for(const screen of project.screens){
  const truss:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const info=mountingInfo(screen,truss);
  if(info.mode!=='hanging'||truss.shared)continue;
  if(!truss.segments?.length){runs.push({screen,info,truss});continue;}
  for(const part of truss.segments){
   if(claimed.has(part.key))continue;
   const type=part.identity?part.identity.key:info.trussKey,name=part.identity?.name??info.trussName;
   const prev=pieces.get(part.key);
   if(!prev){pieces.set(part.key,{type,name,part});continue;}
   if(prev.type!==type||prev.name!==name){prev.type=null;prev.name='';}
   if(prev.part.metres!==part.metres)prev.part={...prev.part,metres:null};
  }
 }
 return {pieces,runs};
}

export function projectHangingWeight(project:RiggingProject,weights:EquipmentWeights,trusses:ReadonlyMap<string,ReportTruss>){
 const groups:Record<WeightGroup,number>={panels:0,frames:0,slings:0,shackles:0,trusses:0};
 const missing=new Set<WeightGroup>();
 let estimated=false,count=0,unknown=0;
 for(const screen of project.screens){
  const truss:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const info=mountingInfo(screen,truss);
  if(info.mode==='standing')continue;
  if(info.mode==='unknown'){unknown++;continue;}
  count++;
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
 function addTruss(kgPerMetre:number|null,metres:number|null){
  if(kgPerMetre===null||metres===null){missing.add('trusses');return;}
  groups.trusses+=metres*kgPerMetre;
 }
 for(const {type,part} of pieces.values())addTruss(trussRate(type,weights),part.metres);
 for(const {info,truss,screen} of runs)addTruss(trussUnitWeight(screen,info,weights),truss.metres);
 for(const r of project.rigs??[]){
  const type=trussModelKey(r.model);
  addTruss(trussRate(type,weights),r.length);
  estimated||=!!r.origin?.estimated&&r.length===r.origin.length;
 }
 return {groups,total:Object.values(groups).reduce((sum,kg)=>sum+kg,0),count,missing,estimated,unknown};
}

export function trussStockRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>){
 const {pieces,runs}=trussInventory(project,trusses);
 const counts=new Map<string,number>();
 for(const {name,part} of pieces.values()){
  const key=(name||'Santvara (tipą patikslinti)')+' · '+segmentLabel(part);
  counts.set(key,(counts.get(key)??0)+1);
 }
 const lengths=new Map<string,number>();
 for(const {info,truss} of runs){
  if(truss.metres===null)continue;
  const key=(info.trussName||'Santvara (tipą patikslinti)')+' · '+(truss.source==='width'?'įvertis pagal plotį':truss.source==='manual'?'įvesta ranka':'pagal VWX');
  lengths.set(key,(lengths.get(key)??0)+truss.metres);
 }
 for(const rig of project.rigs??[]){
  if(rig.length===null)continue;
  const key=rig.model||'Santvara (tipą patikslinti)';
  lengths.set(key,(lengths.get(key)??0)+rig.length);
 }
 return [...Array.from(counts,([key,count])=>[key,count+' vnt.']),
  ...Array.from(lengths,([key,metres])=>[key,f(metres)+' m'])];
}
