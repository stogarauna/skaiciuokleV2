import type {Panel,Screen} from './project.ts';
import {stats} from './project.ts';
import {signalLineSummary,signalOutputs} from './signal-output.ts';
import {alreadyImported,createVwxScreen,type VwxScreenGroup} from './vwx-screens.ts';
import type {VwxPanel} from './vwx-types.ts';
import type {DrawingField} from './drawing-project.ts';

const metres=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
const pair=(a:number,b:number,unit:string)=>metres.format(a)+' × '+metres.format(b)+' '+unit;

export const drawingFields=[
 {key:'resolution',label:'Raiška (px)',prefix:''},
 {key:'dimensions',label:'Matmenys (m)',prefix:''},
 {key:'power',label:'Galia (kW)',prefix:'Galia '},
 {key:'utp',label:'UTP portai su atsarga',prefix:'UTP '}
] as const;

function lineCount(screen:Screen){
 const output=signalOutputs(screen),lines=signalLineSummary(output);
 return output.issue?'Nesuskaičiuota':lines.total+' ('+lines.count+' pagr. + '+lines.backup+' atsarg.)'+(lines.complete?'':' · nepilna');
}
export function screenFieldValues(screen:Screen,actual=stats(screen),includeUtp=true){
 return {
  resolution:pair(actual.pxW,actual.pxH,'px'),
  dimensions:(screen.vwxSource?.folded||screen.curvature?.angleDeg?'Išklotinė ':'')+pair(actual.width,actual.height,'m'),
  power:actual.power===null?'Nenurodyta':metres.format(actual.power/1000)+' kW',
  utp:includeUtp?lineCount(screen):''
 };
}

export type ExportScreen = {label:string;model:string;id?:string;values:Partial<Record<DrawingField,string>>};

export function vwxExportScreens(
 panels:VwxPanel[],groups:VwxScreenGroup[],screens:Screen[],catalog:Panel[],names:Record<string,string>,
 mapping:Record<string,string>,overrides:Record<string,Record<string,string>>,fields:DrawingField[]
){
 const wallKey=(layer:string,wall:string)=>JSON.stringify([layer,wall]);
 const visibleWalls=new Set(panels.map(p=>wallKey(p.layerId,p.wallId)));
 const entries:ExportScreen[]=[];
 const wallLabels=new Map<string,string>();
 for(const [index,g] of groups.entries()){
  const visible=g.wallIds.map(id=>wallKey(g.layerId,id)).filter(key=>visibleWalls.has(key));
  if(!visible.length)continue;
  let screen=screens.find(s=>alreadyImported(g,[s]));
  const linkedId=screen?.id;
  const name=screen?.name||names[g.id]?.trim()||g.name;
  if(!screen&&!g.issue){
   try{screen=createVwxScreen(g,name,{...mapping,...overrides[g.id]},catalog);}
   catch{/* A catalog model is optional until the screen is created. */}
  }
  const label='E'+(index+1)+' · '+name;
  const dimensions=g.cols&&g.rows?(g.folded?'Išklotinė ':'')+pair(g.cols*g.models[0].width/1000,g.rows*g.models[0].height/1000,'m'):undefined;
  entries.push({label,id:linkedId,model:screen?.panel.name??(g.models[0].surface?'Nepasirinktas':g.models.map(m=>m.name).join(' / ')),
   values:screen&&fields.length?screenFieldValues(screen,stats(screen),fields.includes('utp')):{dimensions}});
  for(const wall of visible)wallLabels.set(wall,label);
 }
 const panelLabels=new Map<string,string>();
 for(const p of panels){
  const label=wallLabels.get(wallKey(p.layerId,p.wallId));
  if(label)panelLabels.set(p.id,label);
 }
 return {entries,panelLabels};
}

export function withAssignedScreens(entries:ExportScreen[],screens:Screen[],ownerIds:Set<string>,fields:DrawingField[]){
 const linkedIds=new Set(entries.map(s=>s.id));
 return [...entries,...screens.filter(s=>ownerIds.has(s.id)&&!linkedIds.has(s.id)).map(s=>({
  label:s.name,id:s.id,model:s.panel.name,values:fields.length?screenFieldValues(s,stats(s),fields.includes('utp')):{}
 }))];
}

export function exportScreenTable(entries:ExportScreen[],keys:DrawingField[],includeModel=false){
 const fields=drawingFields.filter(f=>keys.includes(f.key));
 return {
  headings:['Ekranas',...(includeModel?['Modelis']:[]),...fields.map(f=>f.label)],
  rows:entries.map(s=>[s.label,...(includeModel?[s.model]:[]),...fields.map(f=>s.values[f.key]||'—')])
 };
}
