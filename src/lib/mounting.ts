import {frameWeights} from './legacy-equipment.ts';
import {stats,type Screen} from './project.ts';
import {cabinetCounts} from './mixed-panels.ts';
import {validRigSettings,type Rig,type RigSettings} from './rigs.ts';
// Average self-weight of straight truss, kg/m. These are not load ratings.
// Prolyte X/H30 and H40 manuals, Part 2 (July 2023), Geometry tables.
// Global Truss static calculations, §1.4 (F34, F34P, F44, F44P and F45).
export const trussCatalog={
 truss30:{name:'Prolyte H30V',kgPerMetre:6.3,unit:'kg/m'},
 trussX30V:{name:'Prolyte X30V',kgPerMetre:5.1,unit:'kg/m'},
 trussH40V:{name:'Prolyte H40V',kgPerMetre:6.9,unit:'kg/m'},
 trussF34:{name:'Global Truss F34',kgPerMetre:6,unit:'kg/m'},
 trussF34P:{name:'Global Truss F34P',kgPerMetre:7,unit:'kg/m'},
 trussF44:{name:'Global Truss F44',kgPerMetre:6.5,unit:'kg/m'},
 trussF44P:{name:'Global Truss F44P',kgPerMetre:7.5,unit:'kg/m'},
 trussF45:{name:'Global Truss F45',kgPerMetre:15,unit:'kg/m'}
} as const;
export type TrussKey=keyof typeof trussCatalog;
export const trussKeys=Object.keys(trussCatalog) as TrussKey[];
export const equipmentKeys=[...trussKeys,'shackle','sling1','sling2','sling3'] as const;
export const equipmentFields={
 ...trussCatalog,
 shackle:{name:'Šekelis',unit:'kg/vnt.'},
 sling1:{name:'Stropas 1 m',unit:'kg/vnt.'},
 sling2:{name:'Stropas 2 m',unit:'kg/vnt.'},
 sling3:{name:'Stropas 3 m',unit:'kg/vnt.'}
} as const;
export type EquipmentKey=typeof equipmentKeys[number];
export type EquipmentWeights=Record<EquipmentKey,number|null>;
export const emptyWeights=():EquipmentWeights=>Object.fromEntries(equipmentKeys.map(key=>[key,null])) as EquipmentWeights;
export function catalogWeights():EquipmentWeights{
 const weights=emptyWeights();
 for(const key of trussKeys)weights[key]=trussCatalog[key].kgPerMetre;
 return {...weights,shackle:.6,sling1:1.1,sling2:1.8};
}
// Old catalogues and project snapshots only stored H30V and F45.
// Preserve positive local rates and never fill missing sling or shackle data with truss defaults.
export function resolveEquipmentWeights(saved:Partial<EquipmentWeights>|undefined,catalog:Partial<EquipmentWeights>):EquipmentWeights{
 const resolved=emptyWeights();
 for(const key of equipmentKeys)resolved[key]=saved?.[key]??catalog[key]??null;
 for(const key of trussKeys){
  const rate=[saved?.[key],catalog[key]].find(n=>typeof n==='number'&&Number.isFinite(n)&&n>0);
  resolved[key]=rate??trussCatalog[key].kgPerMetre;
 }
 return resolved;
}
export function validEquipmentWeights(value:EquipmentWeights){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return equipmentKeys.every(key=>{
  const kg=value[key];
  if(kg===undefined)return key in trussCatalog&&key!=='truss30'&&key!=='trussF45';
  return kg===null||Number.isFinite(kg)&&kg>=0;
 });
}
// Previous quantity fields remain readable for older JSON projects; current totals use hangingPlan.
export interface Mounting {
 source?:'manual'|'drawing';
 rigId?:string;
 // Independent screen settings. A shared project truss takes precedence.
 rigging?:RigSettings;
 slingCount?:number;
 // Legacy override retained for reading and round-tripping old project files.
 shackleCount?:number;
 drawingHash?:string;
 drawingWall?:Screen['vwxSource'];
 drawingTrussName?:string;
 drawingTrussM?:number;
 drawingSlingM?:number;
 drawingSlingWeight?:{metres:number;kg:number};
 customSlingM?:number;
 customTruss?:string;
 customTrussKg?:number;
 customSlingKg?:number;
 vwxSegmentMetres?:Record<string,Record<string,number>>;manualTrussM?:number;vwxTrusses?:Record<string,string[]>;
 mode:'standing'|'hanging';truss:TrussKey;length:number;shackles:number;sling1:number;sling2:number;sling3:number;
 frames:number;frameKg:number|null;frameLength?:0.5|1;slingLength?:1|2|3;frame1Kg?:number|null;frameHalfKg?:number|null;
 supportCount?:number;drawingSupportCount?:number;supportOffset?:0.5|1;
}
export function frameWeight(name:string,length:0.5|1){return frameWeights[name]?.[length===.5?0:1]??null;}
export const defaultMounting=():Mounting=>({mode:'hanging',truss:'trussF45',slingLength:2,length:0,shackles:0,sling1:0,sling2:0,sling3:0,frames:0,frameKg:null});
// An older screen with no recorded mounting still means a 2 m sling.
export const defaultScreenSlingM=1;
export const newMounting=():Mounting=>({...defaultMounting(),slingLength:defaultScreenSlingM});
export function hangingPlan(s:Screen){
 const width=stats(s).width,halfUnits=Math.round(width*2);
 const supported=Math.abs(width*2-halfUnits)<1e-7;
 // P2 XR has only 0.5 m frames. A missing weight alone does not imply that a frame size is unavailable.
 const halfOnly=s.panel.name==='P2 XR';
 const fullFrames=supported&&!halfOnly?Math.floor(halfUnits/2):0;
 const halfFrames=supported?halfUnits-fullFrames*2:0;
 const attachments=fullFrames*2+halfFrames;
 const slingCount=s.mounting?.slingCount??attachments;
 // Screen hardware only. Motor kits are counted once per rig in rigInventory.
 return {width,fullFrames,halfFrames,attachments,supported,slingCount,shackleCount:slingCount};
}
export function selectedSlingLength(m:Mounting):1|2|3{return m.slingLength??(m.sling3>0?3:m.sling2>0?2:1);}
export function hangingFrameWeight(s:Screen,length:0.5|1){
 const m=s.mounting;
 const override=length===1?m?.frame1Kg:m?.frameHalfKg;
 if(override!==undefined)return override;
 const model=length===1&&s.mixed?s.mixed.large:s.panel;
 const catalogWeight=length===1?model.frame1Kg:model.frameHalfKg;
 return catalogWeight!==undefined?catalogWeight:frameWeight(model.name,length);
}
export type DrawingMount={
 mode:Mounting['mode']|'unknown';reason:string;points:number;run:string;
 hash?:string;shared?:boolean;
 trussName:string;trussKey:Mounting['truss']|null;sling:number|null;
 slingNote?:string;proposedSling?:number;slingUnspecified?:boolean;
};
export type TrussLength={metres:number|null;source:'width'|'manual'|'vwx'|'confirmed'|'bounds';issue?:string;pointIssue?:string;drawing?:DrawingMount;shared?:Rig};
// Accept straight product codes, including VWX symbols and the F34300P naming order.
// A curved, corner or mixed run needs its own mass and must not match just the prefix.
const trussCodes=new Map(trussKeys.map(key=>[trussCatalog[key].name.split(' ').at(-1)!,key]));
export function trussModelKey(name:string):TrussKey|null{
 const code=name.trim().toUpperCase()
  .replace(/\s+STRAIGHT(?: \[\w+\])?$/,'')
  .replace(/^(?:GLOBAL\s*TRUSS\s+(?=F)|PROLYTE\s+(?=[HX]))/,'')
  .replace(/^(F34|F44)[ -]?(\d{3})P(?=-B$|$)/,'$1P-$2')
  .replace(/^(F34|F44)[ -]P\b/,'$1P')
  .replace(/(?:[ -]?L?\d{3}|[ -]\d+(?:[.,]\d+)?\s*(?:MM|CM|M))?(?:-B)?$/,'');
 return trussCodes.get(code==='HV30'?'H30V':code)??null;
}
export function trussRate(key:TrussKey|null,weights:EquipmentWeights=catalogWeights()):number|null{
 return key?weights[key]??null:null;
}
export function unresolvedMount(reason:string):DrawingMount{
 return {mode:'unknown',reason,points:0,run:'',trussName:'',trussKey:null,sling:null};
}
// The planned quantity is independent of the range supported by the beam model.
export const validSupportCount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&n<=10000;
export function withSupportCount(s:Screen,count:number|undefined,hash?:string):Mounting{
 if(count!==undefined&&!validSupportCount(count))throw Error('Įveskite teigiamą sveikąjį taškų skaičių.');
 const m=s.mounting??defaultMounting();
 return m.source==='drawing'
  ?{...m,drawingHash:hash??m.drawingHash,drawingSupportCount:count}
  :{...m,source:'manual',supportCount:count};
}
// Manual values remain separate even while the live drawing is selected.
export function mountingInfo(s:Screen,t:TrussLength):DrawingMount{
 const m=s.mounting??defaultMounting();
 const base:DrawingMount=m.source==='drawing'
  ?t.drawing??unresolvedMount('Nėra susieto brėžinio duomenų.')
  :{mode:m.mode,reason:'',points:m.mode==='hanging'?m.supportCount??2:0,run:'',
  trussName:m.customTruss??equipmentFields[m.truss].name,trussKey:m.customTruss===undefined?m.truss:trussModelKey(m.customTruss),
  sling:m.customSlingM??selectedSlingLength(m)};
 if(base.mode==='standing')return base;
 const info=t.shared?{...base,shared:true,mode:'hanging' as const,reason:'Priskirta projekto santvara.',
  trussName:t.shared.model,trussKey:trussModelKey(t.shared.model),run:t.shared.name,
  sling:base.sling??m.drawingSlingM??null}:base;
 if(info.mode!=='hanging'||m.source!=='drawing')return info;
 // Apply the project default only when no length was given. Partial or conflicting labels still require confirmation.
 return {...info,points:m.drawingSupportCount??info.points,
  sling:info.sling??(info.slingUnspecified?defaultScreenSlingM:null)};
}
export function trussUnitWeight(s:Screen,info:DrawingMount,weights:EquipmentWeights){
 const m=s.mounting;
 if(m&&m.source!=='drawing'&&!info.shared&&!m.rigId&&m.customTruss===info.trussName&&m.customTrussKg!==undefined)return m.customTrussKg;
 return trussRate(info.trussKey,weights);
}
// Previous versions saved six of the catalogue models as custom names.
// Never copy a custom rate to a different model.
export function withManualTruss(m:Mounting,model:string):Mounting{
 if(model===m.customTruss&&m.customTrussKg!==undefined)return {...m,source:'manual'};
 const key=trussKeys.find(k=>equipmentFields[k].name===model);
 return {...m,source:'manual',truss:key??m.truss,customTruss:key?undefined:model,
  customTrussKg:undefined};
}
// Warn about the original defaults without replacing the rate saved for a
// project. Manufacturer averages are for comparison, not per-piece weights.
function trussWeightNotice(info:DrawingMount,kg:number|null){
 if(info.mode!=='hanging'||!info.trussKey)return;
 // Prolyte X/H30 User Manual Part 2, Table 3. Global Truss F45 static calculation §1.4.
 if(info.trussKey==='truss30'&&kg===3.3)
  return 'Prolyte H30V · projekte 3,3 kg/m, gamintojo vidurkis 6,3 kg/m. Patikrinkite santvaros svorį.';
 if(info.trussKey==='trussF45'&&kg===14.22)
  return 'Global Truss F45 · projekte 14,22 kg/m, gamintojo skaičiavimuose apie 15 kg/m. Patikrinkite santvaros svorį.';
}
export const trussSourceLabels={width:'Įvertis pagal ekrano plotį',manual:'Įvesta ranka',vwx:'Pagal VWX segmentus',confirmed:'VWX segmentai su įvestais ilgiais',bounds:'Pagal VWX geometriją (apytiksliai)'};
export function configuredTruss(s:Screen,hasVwx=false):TrussLength{
 if(s.mounting?.source==='drawing')return {metres:null,source:'vwx',drawing:unresolvedMount('Brėžinys nepasiekiamas. Patikrinkite šaltinį arba įveskite duomenis ranka.')};
 if(s.mounting?.source!=='manual'&&(s.vwxSource||Object.keys(s.mounting?.vwxTrusses??{}).length))
  return {metres:null,source:'vwx',issue:'Nenustatytas VWX santvaros ilgis. Patikrinkite brėžinį ir parinktus segmentus.'};
 if(hasVwx&&s.mounting?.source!=='manual')return {metres:null,source:'vwx',issue:'Parinkite šio ekrano santvaros segmentus VWX brėžinyje.'};
 if(s.mounting?.manualTrussM!==undefined)return {metres:s.mounting.manualTrussM,source:'manual'};
 return {metres:hangingPlan(s).width,source:'width'};
}
export type WeightGroup='panels'|'trusses'|'frames'|'slings'|'shackles';
type WeightLine={group:WeightGroup;name:string;quantity:number;unit:string;kg:number|null};
export function enteredSlingWeight(m:Mounting|undefined,metres:number|null){
 if(m?.source==='drawing')return m.drawingSlingWeight?.metres===metres?m.drawingSlingWeight.kg:null;
 return m?.source==='manual'&&m.customSlingM===metres?m.customSlingKg??null:null;
}

export function mountingSummary(s:Screen,weights:EquipmentWeights=catalogWeights(),truss=configuredTruss(s)){
 const m=mountingInfo(s,truss),t=stats(s),plan=hangingPlan(s);
 const lines:WeightLine[]=s.mixed?cabinetCounts(s).map(({panel,count}):WeightLine=>({
  group:'panels',name:'LED panelės · '+panel.name,quantity:count,unit:'vnt.',kg:panel.weightKg
 })): [{group:'panels',name:'LED panelės',quantity:t.n,unit:'vnt.',kg:s.panel.weightKg}];
 const issues:string[]=[];
 const trussKg=trussUnitWeight(s,m,weights);
 if(m.mode==='unknown')issues.push(m.reason);
 if(m.mode==='hanging'){
 const sling=m.sling;
 const slingKg=sling===1||sling===2||sling===3?weights[`sling${sling}`]:enteredSlingWeight(s.mounting,sling);
 if(plan.slingCount&&sling===null)issues.push(m.slingNote||'Nežinomas stropų ilgis.');
 if(!m.trussName)issues.push('Nenustatytas santvaros tipas.');
 else if(trussKg===null)issues.push('Šios santvaros svoris nenurodytas.');
 if(plan.slingCount&&sling!==null&&slingKg===null)issues.push('Šio ilgio stropų svoris nenurodytas.');
 if(truss.issue)issues.push(truss.issue);
 if(!plan.supported)issues.push('Ekrano plotis nesidalija iš 0,5 m. Reikia patikslinti pakabinimo rėmų komplektaciją.');
 lines.push(
 {group:'trusses',name:m.trussName||'Santvara (tikslinti)',quantity:truss.metres??0,unit:'m',kg:trussKg},
 {group:'shackles',name:'Šekeliai',quantity:plan.shackleCount,unit:'vnt.',kg:weights.shackle},
 {group:'slings',name:sling===null?'Stropai (ilgį tikslinti)':`Stropai ${sling.toLocaleString('lt-LT')} m`,quantity:plan.slingCount,unit:'vnt.',kg:slingKg},
 {group:'frames',name:'Pakabinimo rėmai 1 m',quantity:plan.fullFrames,unit:'vnt.',kg:hangingFrameWeight(s,1)},
 {group:'frames',name:'Pakabinimo rėmai 0,5 m',quantity:plan.halfFrames,unit:'vnt.',kg:hangingFrameWeight(s,.5)});
 }
 const active=lines.filter(l=>l.quantity>0);
 return {lines:active,total:active.reduce((sum,l)=>sum+l.quantity*(l.kg??0),0),incomplete:issues.length>0||active.some(l=>l.kg===null),
  mode:m.mode,issues,weightNotice:trussWeightNotice(m,trussKg),framesSupported:plan.supported};
}
export function validateMounting(m:Mounting){
 const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const validLength=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1000;
 if(!m || (m.source!==undefined&&m.source!=='manual'&&m.source!=='drawing')||
  (m.rigId!==undefined&&(typeof m.rigId!=='string'||!m.rigId.trim()))||
  (m.rigging!==undefined&&!validRigSettings(m.rigging))||
  (m.drawingSlingWeight!==undefined&&(!validLength(m.drawingSlingWeight?.metres)||!validLength(m.drawingSlingWeight?.kg)))||
  [m.slingCount,m.shackleCount].some(n=>n!==undefined&&(!Number.isInteger(n)||n<0||n>10000))||
  (m.drawingHash!==undefined&&(typeof m.drawingHash!=='string'||!m.drawingHash))||
  (m.customTruss!==undefined&&(typeof m.customTruss!=='string'||m.customTruss.length>100))||
  (m.drawingTrussName!==undefined&&(typeof m.drawingTrussName!=='string'||!m.drawingTrussName.trim()||m.drawingTrussName.length>100))||
  [m.drawingTrussM,m.drawingSlingM,m.customSlingM,m.customSlingKg,m.customTrussKg].some(n=>n!==undefined&&!validLength(n)))return false;
 const wall=m.drawingWall;
 if(wall!==undefined&&(!wall||typeof wall.layerId!=='string'||!wall.layerId||!Array.isArray(wall.wallIds)||
  !wall.wallIds.length||!wall.wallIds.every(id=>typeof id==='string'&&!!id)||new Set(wall.wallIds).size!==wall.wallIds.length||
  (wall.folded!==undefined&&typeof wall.folded!=='boolean')))return false;
 const overrides=m?.vwxSegmentMetres;
 if(overrides!==undefined&&(!isRecord(overrides)||!Object.values(overrides).every(row=>isRecord(row)&&Object.values(row).every(validLength))))return false;
 const optionalWeight=(v:unknown)=>v===undefined||v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0);
 return !!m&&(m.manualTrussM===undefined||validLength(m.manualTrussM))&&(m.vwxTrusses===undefined||(m.vwxTrusses!==null&&typeof m.vwxTrusses==="object"&&!Array.isArray(m.vwxTrusses)&&Object.values(m.vwxTrusses).every(ids=>Array.isArray(ids)&&ids.every(id=>typeof id==="string"))))&&(m.supportOffset===undefined||m.supportOffset===0.5||m.supportOffset===1)&&(m.supportCount===undefined||validSupportCount(m.supportCount))&&(m.drawingSupportCount===undefined||validSupportCount(m.drawingSupportCount))&&(m.slingLength===undefined||[1,2,3].includes(m.slingLength))&&optionalWeight(m.frame1Kg)&&optionalWeight(m.frameHalfKg)&&(m.frameLength===undefined||m.frameLength===.5||m.frameLength===1)&&['standing','hanging'].includes(m.mode)&&trussKeys.includes(m.truss)&&Number.isFinite(m.length)&&m.length>=0&&m.length<=1000&&[m.shackles,m.sling1,m.sling2,m.sling3,m.frames].every(n=>Number.isInteger(n)&&n>=0&&n<=10000)&&(m.frameKg===null||(Number.isFinite(m.frameKg)&&m.frameKg>=0));
}
