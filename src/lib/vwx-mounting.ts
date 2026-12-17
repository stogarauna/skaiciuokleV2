import type {DrawingProject,VwxDrawing} from './drawing-project.ts';
import {configuredTruss,defaultMounting,type TrussLength} from './mounting.ts';
import type {Screen} from './project.ts';
import {inferMount,mountScreen,planMount} from './drawing-mount.ts';
import {overhead} from './vwx-overhead.ts';
import type {VwxScene,VwxObject} from './vwx-types.ts';

type ModelView={model:VwxDrawing;scene?:VwxScene};
type SceneReader=(model:VwxDrawing)=>Promise<VwxScene>;

// Wall IDs are local to a file and layer. A folded screen can own several walls.
export function mountingPanelOwners(panels:VwxScene['panels'],screens:Screen[],hash:string,
 resolved:ReadonlyMap<string,{hash?:string}>){
 const owners=new Map<string,string|null>();
 const key=(layer:string,wall:string)=>JSON.stringify([layer,wall]);
 for(const screen of screens){
  const file=screen.mounting?.drawingHash??resolved.get(screen.id)?.hash;
  if(file&&file!==hash)continue;
  const source=mountScreen(screen).vwxSource;
  if(!source)continue;
  for(const id of source.wallIds){
   const k=key(source.layerId,id);
   owners.set(k,owners.has(k)?null:screen.id);
  }
 }
 const result=new Map<string,string>();
 for(const p of panels){
  const id=owners.get(key(p.layerId,p.wallId));
  if(id)result.set(p.id,id);
 }
 return result;
}

// Keep each scene once for a mounting view or one report, including projects with several VWX files.
export function mountingDrawingReader(read:SceneReader){
 const cache=new Map<string,Promise<VwxScene>>();
 function sceneFor(model:VwxDrawing){
  let promise=cache.get(model.hash);
  if(!promise){
   promise=read(model).catch(error=>{cache.delete(model.hash);throw error;});
   cache.set(model.hash,promise);
  }
  return promise;
 }
 return async (drawings:DrawingProject|undefined,source:Screen['vwxSource'],selectionHashes:string[]):Promise<ModelView|undefined>=>{
  const models=drawings?.vwxModels??[];
  if(!models.length)return;
  const active=models.find(m=>m.hash===drawings?.activeVwx)??models[0];
  const ordered=[active,...models.filter(m=>m!==active)];
  const manual=ordered.find(m=>selectionHashes.includes(m.hash));
  const candidates=manual?[manual]:source?ordered:[active];
  let first:ModelView|undefined;
  for(const model of candidates){
   let scene:VwxScene;
   try{scene=await sceneFor(model);}catch{first??={model};continue;}
   first??={model,scene};
   if(manual||!source)return {model,scene};
   const walls=new Set(scene.panels.filter(p=>p.layerId===source.layerId).map(p=>p.wallId));
   if(source.wallIds.every(id=>walls.has(id)))return {model,scene};
  }
  return first;
 };
}

// Pinned sources must not fall through to a different drawing revision.
export async function readMountView(screen:Screen,files:DrawingProject|undefined,read:ReturnType<typeof mountingDrawingReader>):
 Promise<({name:string}&(ModelView&{plan?:undefined}|{plan:TrussLength;scene?:undefined;model?:undefined}))|undefined>{
 const m=screen.mounting;
 if(m?.source==='manual'||!files)return;
 const hash=m?.drawingHash;
 if(m?.source==='drawing'&&files.plan&&
  (hash===files.plan||(!hash&&!screen.vwxSource&&!m.drawingWall&&files.rows.some(r=>r.target===screen.id)))){
  return {plan:planMount(screen,files),name:files.files.find(f=>f.hash===files.plan)?.name??'Planas'};
 }
 const drawings=hash?{...files,vwxModels:files.vwxModels?.filter(file=>file.hash===hash)}:files;
 const selection=Object.keys(m?.vwxTrusses??{});
 const assigned=drawings.vwxModels?.filter(model=>Object.values(model.settings?.rigPlanScreenAssignments??{}).includes(screen.id));
 const target=mountScreen(screen);
 const view=await read(drawings,target.vwxSource,selection.length?selection:assigned?.map(m=>m.hash)??[]);
 if(view)return {...view,name:view.model.name};
}

export const f45SegmentLengths=[0.5,1,2] as const;
// Some VWX symbols include an extra 8 mm in their geometry. Match a single inventory piece.
function f45Length(metres:number|undefined){
 if(metres===undefined)return;
 return f45SegmentLengths.find(length=>Math.abs(metres*1000-length*1000)<=10);
}

function nominalLength(name:string){
 // The nominal size in these straight-part codes is in centimetres. Native
 // VWX symbol bounds can include connectors (24 mm extra on some F45-B symbols).
 const symbol=name.trim().replace(/\s+Straight(?: \[[a-z]{2}\])?$/i,'');
 const globalTruss=/^(?:(?:Global Truss|Prolyte) )?(?:FD44|F31|F34P?|F44P?|F45|H30V|HV30|X30V|H40V)-?L?(0?50|100|150|200|250|300|350|400|450|500)(?:-B)?$/i.exec(symbol);
 if(globalTruss)return Number(globalTruss[1])/100;
 const suffixP=/^(?:Global Truss )?F(?:34|44)(050|100|150|200|250|300|350|400|450|500)P(?:-B)?$/i.exec(symbol);
 if(suffixP)return Number(suffixP[1])/100;
 if(/^(?:Prolyte )?B100RV-300$/i.test(symbol))return 3;
 const values=[...name.matchAll(/(?:^|[\s_-])(\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?=$|[\s_/-])/gi)];
 if(values.length!==1)return;
 const [,value,unit]=values[0];
 const metres=Number(value.replace(',','.'))/({mm:1000,cm:100,m:1}[unit.toLowerCase()]??1);
 return metres>0?metres:undefined;
}
function boxLength(object:VwxObject){
 const corners=object.corners;
 if(!corners)return;
 const lengths=[1,3,4].map(i=>Math.hypot(...corners[i].map((v,k)=>v-corners[0][k]))).sort((a,b)=>b-a);
 return lengths[0]>1.1*lengths[1]?lengths[0]/1000:undefined;
}
export function trussParts(scene:VwxScene){
 return scene.objects.filter(o=>o.kind==='truss').map(o=>{
  const nominal=nominalLength(o.trussModel??o.name)??nominalLength(o.name);
  const cornerBlock=/^(?:Global Truss )?F34Box(?: Corner)?$/i.test(o.name.trim());
  // An arc code describes a radius, angle and number of elements. Do not
  // substitute the side of the bounding rectangle for the length of an arc.
  const arc=/\bR(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+)(?:-B)? Curved\b/i.exec(o.trussModel??o.name);
  const approx=arc&&Number(arc[2])*Number(arc[3])===360?Number(arc[1])*2*Math.PI/Number(arc[3]):boxLength(o);
  return {o,nominal,m:nominal??(cornerBlock?undefined:approx)};
 });
}
export function vwxMounting(screen:Screen,model:VwxDrawing,scene:VwxScene,catalog=trussParts(scene)){
 screen=mountScreen(screen);
 const manual=screen.mounting?.vwxTrusses?.[model.hash];
 const detected=overhead(scene,screen,model.settings,manual);
 const selected=manual??detected.ids;
 const ids=new Set(selected);
 const drawing=screen.mounting?.source==='drawing'?inferMount(screen,scene,catalog.filter(p=>ids.has(p.o.id)).map(p=>p.o),
  detected.pointIds.length,detected.assigned,!!manual):undefined;
 const overrides=screen.mounting?.vwxSegmentMetres?.[model.hash];
 const isF45=drawing?drawing.trussKey==='trussF45':(screen.mounting??defaultMounting()).truss==='trussF45';
 const parts=catalog.map(p=>{
  const nominal=isF45?f45Length(p.nominal):p.nominal;
  const saved=nominal===undefined?overrides?.[p.o.id]:undefined;
  const entered=isF45?f45Length(saved):saved;
  const m=nominal??entered??(isF45?f45Length(p.m):p.m);
  const estimated=m!==undefined&&!isF45&&nominal===undefined&&entered===undefined;
  return {o:p.o,nominal,entered,m,estimated};
 });
 const chosen=parts.filter(p=>ids.has(p.o.id));
 const walls=new Set(screen.vwxSource?.wallIds);
 for(const panel of scene.panels)if(panel.layerId===screen.vwxSource?.layerId)walls.delete(panel.wallId);
 let truss:TrussLength;
 if(!manual&&!screen.vwxSource&&!chosen.length)truss=configuredTruss(screen,true);
 else if(!manual&&walls.size)truss={source:'vwx',metres:null,issue:'Modelyje nerastos visos šio ekrano sekcijos. Patikrinkite parinktą brėžinį.'};
 else if(!chosen.length||chosen.length!==ids.size||chosen.some(p=>p.m===undefined))
  truss={source:'vwx',metres:null,issue:'Trūksta santvaros segmentų arba jų ilgių. Patikrinkite šio ekrano komplektaciją.'};
 else truss={source:chosen.some(p=>p.estimated)?'bounds':chosen.some(p=>p.entered!==undefined)?'confirmed':'vwx',metres:chosen.reduce((sum,p)=>sum+p.m!,0)};
 if(chosen.length&&detected.uncovered.length)truss.pointIssue='Patikrinkite taškų padėtį ant pasirinktų segmentų: '+detected.uncovered.join(', ')+'.';
 else if(chosen.length&&detected.pointIds.length<2)truss.pointIssue='VWX plane reikia bent dviejų šiam ekranui priskirtų kabinimo taškų.';
 if(drawing)truss.drawing={...drawing,hash:model.hash};
 return {manual,detected,selected,chosen,parts,truss,isF45};
}
export type VwxMounting=ReturnType<typeof vwxMounting>;

export async function mountingOverviewObjects(screens:Screen[],drawings:DrawingProject|undefined,model:VwxDrawing,readDrawing:ReturnType<typeof mountingDrawingReader>){
 const ids=new Set<string>();
 for(const screen of screens){
  if(screen.mounting?.source!=='drawing'&&screen.mounting?.mode==='standing')continue;
  const view=await readMountView(screen,drawings,readDrawing);
  if(!view?.scene||!view.model||view.model.hash!==model.hash)continue;
  const rig=vwxMounting(screen,view.model,view.scene);
  if(rig.truss.drawing&&rig.truss.drawing.mode!=='hanging')continue;
  for(const part of rig.chosen)ids.add(part.o.id);
  for(const id of rig.detected.pointIds)ids.add(id);
 }
 return ids;
}
