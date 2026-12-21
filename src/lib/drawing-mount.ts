import {visibleRigMarks,type DrawingProject} from './drawing-project.ts';
import {defaultMounting,equipmentFields,newMounting,trussModelKey,unresolvedMount,type DrawingMount,type Mounting,type TrussLength} from './mounting.ts';
import type {Project,Screen} from './project.ts';
import type {VwxObject,VwxScene} from './vwx-types.ts';

export function withMountSource(screen:Screen,source:Mounting['source'],drawingHash?:string):Screen{
 const m=screen.mounting??newMounting();
 const changed=drawingHash!==undefined && drawingHash!==m.drawingHash;
 return {...screen,mounting:{...m,source,...(changed?{drawingHash,drawingWall:undefined,drawingSlingM:undefined,drawingSlingWeight:undefined,drawingSupportCount:undefined,
  drawingTrussName:undefined,drawingTrussM:undefined}:{})}};
}

// Keep previously entered values available when opening an old project.
// Only an actual VWX link (not another screen's drawing) opts it into lookup.
export function restoreMountSources(project:Project){
 if(!project.drawings?.vwxModels?.length)return project;
 const screens=project.screens.map(s=>{
  if(s.mounting?.source)return s;
  const linked=s.vwxSource||Object.keys(s.mounting?.vwxTrusses??{}).length;
  return withMountSource({...s,mounting:s.mounting??defaultMounting()},linked?'drawing':'manual');
 });
 return {...project,screens};
}

export function mountScreen(screen:Screen):Screen{
 const m=screen.mounting;
 return m?.source==='drawing'&&m.drawingWall?{...screen,vwxSource:m.drawingWall}:screen;
}

export function planMount(screen:Screen,files:DrawingProject):TrussLength{
 const rows=new Set(files.rows.filter(r=>r.target===screen.id&&r.include).map(r=>r.id));
 const points=visibleRigMarks(files.marks,files.rigColors).filter(p=>rows.has(p.owner)).length;
 const drawing=unresolvedMount('Plane šiam ekranui nepriskirta kabinimo taškų.');
 if(rows.size)drawing.hash=files.plan;
 if(points)Object.assign(drawing,{mode:'hanging',points,reason:'Plane ekranui priskirti kabinimo taškai.',
  sling:screen.mounting?.drawingSlingM??null,slingUnspecified:screen.mounting?.drawingSlingM===undefined,slingNote:'Plane stropų ilgis nenurodytas.'});
 return {source:'vwx',metres:null,drawing,issue:'Iš plano taškų santvaros modelio ir ilgio nustatyti negalima.'};
}

const plain=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/_/g,' ').toLowerCase();
const accessory='(?:round[ -]?sling|sling|strap|strop|dirz|span[ -]?set)\\w*';
const length='(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|m)\\b';
const after=new RegExp('\\b'+accessory+'[ :/=-]*(?:ilgis|length)?[ :/=-]*'+length,'g');
const before=new RegExp('\\b'+length+'[ /-]*'+accessory+'\\b','g');
// Read an explicit sling dimension. Neither the frame's width nor the gap
// between the screen and beam specifies the length of a lifting sling.
export function slingLengths(name:string){
 const s=plain(name);
 const found=[...s.matchAll(after),...s.matchAll(before)].map(([,value,unit])=>
  Number(value.replace(',','.'))/(unit==='mm'?1000:unit==='cm'?100:1));
 return [...new Set(found.filter(m=>m>0&&m<=1000))];
}

export function trussIdentity(o:VwxObject):{key:Mounting['truss']|null;name:string}{
 const label=(o.trussModel||o.name).trim();
 const key=trussModelKey(label);
 if(key)return {key,name:equipmentFields[key].name};
 const name=label.replace(/\s+(?:Straight|Curved)(?: \[\w+\])?$/i,'')
  .replace(/\b(FD44|F31|F34P?|F44P?|B100RV)-(?:0?50|100|150|200|250|300|400)(?:-B)?$/i,'$1');
 return {key:null,name:/^(?:T[ -]?\d+|Truss|Santvara|N\/A|None)$/i.test(name)?'':name};
}

export function inferMount(screen:Screen,scene:VwxScene,parts:VwxObject[],points:number,assigned:boolean,selected:boolean):DrawingMount{
 const src=screen.vwxSource,walls=new Set(src?.wallIds);
 const matches=(a:{layerId:string;wallId:string})=>a.layerId===src?.layerId && walls.has(a.wallId);
 const panels=scene.panels.filter(matches);
 const linked=walls.size>0&&new Set(panels.map(p=>p.wallId)).size===walls.size;
 const direct=selected&&parts.length>0 || assigned&&points>0;
 if(!linked&&!direct)return unresolvedMount(src?'Šiame brėžinyje trūksta ekrano sekcijų.':'Pasirinkite ekraną brėžinyje arba priskirkite jam taškus.');
 const accessories=linked?scene.ledAccessories?.filter(matches)??[]:[];
 const layers=new Map(scene.layers.map(c=>[c.id,c.name]));
 const classes=new Map(scene.classes?.map(c=>[c.id,c.name]));
 const labels=new Map<string,Set<string>>();
 for(const p of panels){
  for(const name of [layers.get(p.layerId),classes.get(p.classId??''),classes.get(p.sourceClassId??'')]){
   if(!name)continue;
   if(!labels.has(name))labels.set(name,new Set());
   labels.get(name)!.add(p.wallId);
  }
 }
 const names=[...labels.keys()].map(plain);
 const standing=panels.some(p=>p.provenance==='riser-face')||
  accessories.some(a=>a.support==='ground'||/\b(?:ground support|ground stack|standing|statom\w*)\b/.test(plain(a.name)))||
  names.some(n=>/\b(?:risers?|pakyl\w*|statom\w*|ground (?:support|stack\w*)|led floor|grindys)\b/.test(n));
 const top=accessories.some(a=>a.support==='top'||/\b(?:hanging|top support|kabin\w*)\b/.test(plain(a.name))||slingLengths(a.name).length);
 const hangingLabel=names.some(n=>/\b(?:hanging|flown|pakabint\w*|kabinam\w*)\b/.test(n)||slingLengths(n).length);
 if(standing){
  if(top||direct||hangingLabel)return unresolvedMount('Brėžinyje yra ir statymo, ir kabinimo požymių. Patikslinkite montavimo būdą ranka.');
  return {...unresolvedMount('Brėžinyje pažymėta pakyla arba apatinė atrama.'),mode:'standing'};
 }
 if(!parts.length&&!points&&!top&&!hangingLabel)return unresolvedMount('Brėžinyje nėra aiškių montavimo žymų. Patikslinkite būdą ranka.');
 const specs=parts.map(trussIdentity),types=new Set(specs.map(p=>p.name));
 const trussKey=types.size===1?specs[0].key:null;
 const trussName=[...types].filter(Boolean).join(' / ');
 const runs=new Set(parts.map(o=>o.rigPositionName||classes.get(o.classId??'')||
  (parts.length===1&&o.trussModel&&/^T[ -]?\d+$/i.test(o.name)?o.name:undefined)||layers.get(o.layerId)).filter(Boolean));
 const lengths=new Set<number>(),marked=new Set<string>();
 for(const a of accessories)for(const length of slingLengths(a.name)){
  lengths.add(length);marked.add(a.wallId);
 }
 // A class may cover only one face of a multi-section wall.
 for(const [name,sections] of labels)for(const n of slingLengths(name)){
  lengths.add(n);
  for(const id of sections)marked.add(id);
 }
 const proposedSling=lengths.size===1?[...lengths][0]:undefined;
 const complete=linked&&marked.size===walls.size;
 const sling=screen.mounting?.drawingSlingM??(complete?proposedSling:undefined)??null;
 const slingNote=lengths.size>1?'Nurodyti skirtingi ilgiai – '+[...lengths].map(m=>m.toLocaleString('lt-LT')+' m').join(', ')+'.':
  proposedSling!==undefined&&!complete?proposedSling.toLocaleString('lt-LT')+' m įrašyta '+marked.size+' iš '+walls.size+' sekcijų.':
  !proposedSling?'Brėžinyje nerastas stropų ilgis.':undefined;
 return {mode:'hanging',reason:top?'Ekrano pakabinimo įranga':assigned?'Priskirti kabinimo taškai':selected?'Pasirinkti segmentai':hangingLabel?'Sluoksnio arba klasės žyma':'Santvara virš ekrano',
  run:[...runs].filter(n=>!/^\s*(?:None|N\/A)\s*$/i.test(n??'')).join(' / '),points,trussKey,trussName,sling,proposedSling,slingNote,slingUnspecified:sling===null&&!lengths.size};
}
