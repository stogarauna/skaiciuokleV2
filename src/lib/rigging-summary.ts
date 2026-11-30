import type {Project} from './project.ts';
import {configuredTruss,defaultMounting,equipmentFields,hangingPlan,selectedSlingLength,type TrussLength} from './mounting.ts';
import {mountingDrawingReader,vwxMounting} from './vwx-mounting.ts';

type Segment={key:string;metres:number|null;estimated:boolean};
export type ReportTruss=TrussLength & {segments?:Segment[]};
const f=(value:number)=>value.toLocaleString('lt-LT',{maximumFractionDigits:3});

export async function projectTrusses(project:Project,readDrawing:ReturnType<typeof mountingDrawingReader>){
 const trusses=new Map<string,ReportTruss>();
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
   return {key:view.model.hash+'/'+id,metres:p?.m??null,estimated:p?.nominal===undefined&&p?.entered===undefined};
  });
  trusses.set(screen.id,{...rig.truss,segments});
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
export function riggingRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>){
 return project.screens.filter(s=>s.mounting?.mode!=='standing').map(screen=>{
  const t:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const plan=hangingPlan(screen);
  const frames=[plan.fullFrames&&plan.fullFrames+' × 1 m',plan.halfFrames&&plan.halfFrames+' × 0,5 m'].filter(Boolean).join(' + ');
  const measured=t.source==='manual'||t.source==='confirmed';
  const approx=t.source==='width'||t.source==='bounds';
  let total=t.metres===null?'Nenustatytas':(approx?'apie ':'')+f(t.metres)+' m';
  if(t.source==='width')total+=' (pagal plotį)';
  if(measured)total+=' (įvesta ranka)';
  return [screen.name,f(plan.width)+' m',plan.supported?frames||'—':'Tikslinti',
   plan.supported?plan.attachments+' × '+selectedSlingLength(screen.mounting??defaultMounting())+' m':'Tikslinti',
   plan.supported?plan.attachments+' vnt.':'Tikslinti',partsList(t.segments??[])||'—',total];
 });
}

// Several screens can hang from one physical run. Count each model object once in the packing list.
export function trussStockRows(project:Project,trusses:ReadonlyMap<string,ReportTruss>){
 const pieces=new Map<string,{name:string;part:Segment}>();
 const lengths=new Map<string,number>();
 for(const screen of project.screens){
  if(screen.mounting?.mode==='standing')continue;
  const name=equipmentFields[(screen.mounting??defaultMounting()).truss].name;
  const t:ReportTruss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  if(!t.segments?.length){
   if(t.metres!==null){
    const key=name+' · '+(t.source==='width'?'įvertis pagal plotį':t.source==='manual'?'įvesta ranka':'pagal VWX');
    lengths.set(key,(lengths.get(key)??0)+t.metres);
   }
   continue;
  }
  for(const part of t.segments){
   const prev=pieces.get(part.key);
   if(!prev){pieces.set(part.key,{name,part});continue;}
   if(prev.name!==name)prev.name='Santvara (tipą patikslinti)';
   if(prev.part.metres!==part.metres)prev.part={...prev.part,metres:null};
  }
 }
 const counts=new Map<string,number>();
 for(const {name,part} of pieces.values()){
  const key=name+' · '+segmentLabel(part);
  counts.set(key,(counts.get(key)??0)+1);
 }
 return [...Array.from(counts,([key,count])=>[key,count+' vnt.']),
  ...Array.from(lengths,([key,metres])=>[key,f(metres)+' m'])];
}
