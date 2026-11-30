import type {DrawingProject,VwxDrawing} from './drawing-project.ts';
import {configuredTruss,type TrussLength} from './mounting.ts';
import type {Screen} from './project.ts';
import {overhead} from './vwx-overhead.ts';
import type {VwxScene,VwxObject} from './vwx-types.ts';

type ModelView={model:VwxDrawing;scene?:VwxScene};
type SceneReader=(model:VwxDrawing)=>Promise<VwxScene>;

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

function nominalLength(name:string){
 const code=/^(?:FD44|F34)-(100|200)$/i.exec(name.trim());
 if(code)return Number(code[1])/100;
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
  const nominal=nominalLength(o.name);
  return {o,nominal,m:nominal??boxLength(o)};
 });
}
export function vwxMounting(screen:Screen,model:VwxDrawing,scene:VwxScene,catalog=trussParts(scene)){
 const overrides=screen.mounting?.vwxSegmentMetres?.[model.hash];
 const parts=catalog.map(p=>{
  const entered=p.nominal===undefined?overrides?.[p.o.id]:undefined;
  return {...p,entered,m:entered??p.m};
 });
 const manual=screen.mounting?.vwxTrusses?.[model.hash];
 const detected=overhead(scene,screen,model.settings,manual);
 const selected=manual??detected.ids;
 const ids=new Set(selected);
 const chosen=parts.filter(p=>ids.has(p.o.id));
 const walls=new Set(screen.vwxSource?.wallIds);
 for(const panel of scene.panels)if(panel.layerId===screen.vwxSource?.layerId)walls.delete(panel.wallId);
 let truss:TrussLength;
 if(!manual&&!screen.vwxSource&&!chosen.length)truss=configuredTruss(screen,true);
 else if(!manual&&walls.size)truss={source:'vwx',metres:null,issue:'Modelyje nerastos visos šio ekrano sekcijos. Patikrinkite parinktą brėžinį.'};
 else if(!chosen.length||chosen.length!==ids.size||chosen.some(p=>p.m===undefined))
  truss={source:'vwx',metres:null,issue:'Trūksta santvaros segmentų arba jų ilgių. Patikrinkite šio ekrano komplektaciją.'};
 else truss={source:chosen.some(p=>p.nominal===undefined&&p.entered===undefined)?'bounds':chosen.some(p=>p.entered!==undefined)?'confirmed':'vwx',metres:chosen.reduce((sum,p)=>sum+p.m!,0)};
 if(chosen.length&&detected.uncovered.length)truss.pointIssue='Patikrinkite taškų padėtį ant pasirinktų segmentų: '+detected.uncovered.join(', ')+'.';
 else if(chosen.length&&detected.pointIds.length<2)truss.pointIssue='VWX plane reikia bent dviejų šiam ekranui priskirtų kabinimo taškų.';
 return {manual,detected,selected,chosen,parts,truss};
}
export type VwxMounting=ReturnType<typeof vwxMounting>;
