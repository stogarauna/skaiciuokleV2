<script lang="ts">
 import {emptyRules,type CaseRules} from './case-needs';
 import Transport from '$lib/TransportFleet.svelte';
 import {trucksOf,type Box as CargoBox} from '$lib/transport';
 import {replaceState} from '$app/navigation';
 import ProjectPixelMap from '$lib/ProjectPixelMap.svelte';
 import MapScreenList from '$lib/MapScreenList.svelte';
 import ProjectTextField from '$lib/ProjectTextField.svelte';
 import ReportExportDialog from '$lib/ReportExportDialog.svelte';
 import type {ReportSelection} from '$lib/report-sections';
 import {defaultProjectRevision,exportMark,getProjectRevision,maxRevisionLength,projectCopyright,reportDateVersion} from '$lib/export-mark';
 import {mapItemKey,projectOutputs,selectedMapItem,validRegions,type MapItem,type ProjectOutputs} from '$lib/map-layout';
 import {stripPreset,stackStrips,shareSavedSplits} from '$lib/screen-parts';
 import {stageboxPlan} from '$lib/stagebox';
 import PanelSpecs from '$lib/PanelSpecs.svelte';
 import ScreenGrid from '$lib/ScreenGrid.svelte';
 import {compatiblePair,enableMixed,disableMixed,autoPlaceMixed,mergeCabinets,splitCabinet,reconcileMixed,cabinetCounts} from '$lib/mixed-panels';
 import {frontPNG,type DrawingViews,type FohView} from '$lib/project-export';
 import RiggingSummary from '$lib/RiggingSummary.svelte';
 import ConnectionSummary from '$lib/ConnectionSummary.svelte';
 import RiggingPlanner from '$lib/RiggingPlanner.svelte';
 import ProjectStart from '$lib/ProjectStart.svelte';
 import {projectTrusses} from '$lib/rigging-summary';
 import ModelViewBar from '$lib/ModelViewBar.svelte';
 import {resolveEquipmentWeights,type Mounting as MountSettings,type EquipmentWeights} from '$lib/mounting';
 import Power from '$lib/Power.svelte';
 import {defaultPowerSettings,type powerPlan,type PowerSettings} from '$lib/power';
 import type {PowerCircuitSelectionChange} from '$lib/manual-power';
 import RoutingOverview from '$lib/RoutingOverview.svelte';
 import Signal from '$lib/Signal.svelte';
 import PlanImport from '$lib/PlanImport.svelte';
 import {drawingLayoutReference,drawingSources,remapVwxMounting,type DrawingProject} from '$lib/drawing-project';
 import {decodeDrawingImage,readDrawingImage,readVwxScene,openProjectFile,projectPackage,retireDrawingImages,startDrawingCacheSession} from '$lib/drawing-files';
 import {mountingDrawingReader} from '$lib/vwx-mounting';
 import {restoreMountSources,withMountSource} from '$lib/drawing-mount';
 import {frontDrawingHeight,layoutFromDrawing} from '$lib/drawing-layout';
 import Geometry from '$lib/Geometry.svelte';
 import ZoomControls from '$lib/ZoomControls.svelte';
 import {screenCentreOffset,snapScreenPosition,type CentreGuides} from '$lib/screen-alignment';
 import {angleIssue,geometry} from '$lib/geometry';
 import {onMount,tick,type Snippet} from 'svelte';
 import {defaultProjectName,emptyProject,hasProjectContent,makeScreen,stats,parseProject,resolvePanelDepth,uid,type Panel,type Screen,type Project} from '$lib/project';
 export let betaTitle='';
 export let children:Snippet<[{project:Project;updateBeta:typeof updateBeta;undo:typeof undo;redo:typeof redo;canUndo:boolean;canRedo:boolean}]>|undefined=undefined;
 export let fohView:FohView|undefined=undefined;
 export let data:{caseRules?:CaseRules;cargo?:CargoBox[];canManageCargo?:boolean;catalogNotice?:string|null;panels:Panel[];equipmentWeights:EquipmentWeights;user:{username:string;role:'admin'|'user'}};
 $: catalog=data.panels;
 $: depthCatalog=data.catalogNotice?[]:catalog;
 $: equipmentWeights=resolveEquipmentWeights(project.equipmentWeights,data.equipmentWeights);
 let project:Project=emptyProject();
 let selected='';
 export let updateAvailable=false;
 let ready=false;let savedLocally=false;let saveState='';let message='';let showCatalog=false;let query='';
 let failedRestore:Project|undefined;
 let clearedProject:Project|undefined;
 let transportRevision=0;
 const viewTabs=[{id:'screen',label:'Ekranas'},{id:'project',label:'Projektas'}] as const;
 const workTabs=[{id:'mounting',label:'Kabinimas'},{id:'geometry',label:'Lenkimas'},{id:'signal',label:'Komutacija'},{id:'power',label:'Maitinimas'},{id:'importPlan',label:'Brėžiniai'},{id:'pixelMap',label:'Pixel Map'},{id:'transport',label:'Transportas'}] as const;
 type BaseView=(typeof viewTabs)[number]['id'];
 type WorkTab=(typeof workTabs)[number]['id'];
 type WorkspaceMode=BaseView|WorkTab;
 let baseView:BaseView='screen';
 let sectionViews:Partial<Record<WorkTab,boolean>>={};
 function openBase(view:BaseView){
  if(view!==baseView)sectionViews={};
  baseView=view;
  mode=view;
  zoom=100;
 }
 function sectionOverview(tab:WorkTab,overrides:Partial<Record<WorkTab,boolean>>,base:BaseView){
  return overrides[tab]??(base==='project');
 }
 function toggleSection(tab:WorkTab){
  sectionViews={...sectionViews,[tab]:!sectionOverview(tab,sectionViews,baseView)};
 }
 const modeTitles:Record<WorkspaceMode,string>={
  screen:'Ekrano išklotinė',project:'Projekto vaizdas',signal:'Signalo komutacija',
  power:'Maitinimo komutacija',geometry:'Forma ir lenkimas',mounting:'Montavimas ir svoris',importPlan:'Brėžiniai',pixelMap:'Pixel Map',transport:'Transportas'
 };
 let mode:WorkspaceMode='screen';let tool:'select'|'edit'|'size'='select';let numbers=true;let dimensions=true;let zoom=100;
 let planImport:PlanImport;
 let mountingPlanner:RiggingPlanner|undefined;
 $: mountOverview=sectionViews.mounting??(project.screens.length>1||baseView==='project');
 $: hasRigs=!!project.rigs?.length;
 $: hasContent=hasProjectContent(project);
 $: clearDisabled=!ready||drawingBusy||fileBusy||opening;
 $: hasCargo=!!project.transport&&trucksOf(project.transport).some(plan=>plan.lines.length);
 $: hasTransport=!!project.transport||!!Object.keys(project.caseRules?.sizes??{}).length||!!Object.keys(project.caseRules?.links??{}).length;
 $: hasDrawings=!!(project.drawings?.files.length||project.drawings?.vwxModels?.length);
 $: starting=!betaTitle&&!project.screens.length&&!hasDrawings&&!hasRigs&&(mode==='screen'||mode==='project');
 async function openRigging(){
  mode='mounting';
  await tick();
  mountingPlanner?.showRigs();
 }
 function openScreenMount(id:string){
  selected=id;
  mode='mounting';
 }
 function openWithoutScreens(){
  if(betaTitle||project.screens.length)return;
  if(project.rigs?.length)openRigging();
  else if(project.drawings?.files.length||project.drawings?.vwxModels?.length)mode='importPlan';
  else openBase('screen');
 }
 $: showRoutingModel=(mode==='signal'||mode==='power')&&sectionOverview(mode,sectionViews,baseView);
 let routingViewButton:HTMLButtonElement|undefined;
 async function toggleRoutingModel(){
  if(mode!=='signal'&&mode!=='power')return;
  toggleSection(mode);
  await tick();
  routingViewButton?.focus();
 }
 let reportDialog:ReportExportDialog;
 let mapper:ProjectPixelMap|undefined;
 let outputPage:number|undefined;
 let drawingViews:DrawingViews={};
 let signalMap=false;
 let cutting=false;
 let selectedPiece='';
 $: preset=screen&&(mode==='signal'||mode==='pixelMap')?stripPreset(project,screen):undefined;
 function stackOutput(){
  if(!screen||!preset)return;
  selectedPiece=JSON.stringify([screen.id,0]);
  changeProject(stackStrips(project,screen,preset));
 }
 $: if(mode!=='signal')signalMap=false;
 function editParts(manual:boolean,part?:number){
  if(part!==undefined)selectedPiece=JSON.stringify([screen.id,part-1]);
  cutting=manual;
  signalMap=true;
 }
 let drawingsVisited=false,drawingBusy=false,drawingRevision=0,fileBusy=false,opening=false,openRequest=0;
 let layoutBusy=false;
 let pointRequest:{hash:string;screenId:string}|undefined;
 $: if(mode==='importPlan')drawingsVisited=true;else pointRequest=undefined;
 function markScreenPoints(hash:string,screenId:string){
  selected=screenId;
  pointRequest={hash,screenId};
  sectionViews={...sectionViews,importPlan:false};
  mode='importPlan';
 }
 function changeMounting(id:string,mounting:MountSettings){
  if(!project.screens.some(s=>s.id===id))return;
  selected=id;
  changeProject({...project,equipmentWeights:project.equipmentWeights??structuredClone(data.equipmentWeights),
   screens:project.screens.map(s=>s.id===id?{...s,mounting}:s)});
 }
 function changeBeam(id:string,patch:{model:string}|{length:number|null}){
  if(!project.rigs?.some(r=>r.id===id))return;
  changeProject({...project,equipmentWeights:project.equipmentWeights??structuredClone(equipmentWeights),
   rigs:project.rigs.map(r=>r.id===id?{...r,...patch}:r)});
 }
 let pending:{id:string;c:number;r:number}|null=null;
 let specSize:'small'|'large'='small';
 let units:'panels'|'meters'='panels';let targetW=4;let targetH=2.5;
 type PowerHistory = {screenId:string;routes:PowerSettings['manualRoutes'];selection:PowerCircuitSelectionChange};
 type HistoryEntry = {project:string} | PowerHistory;
 let undoStack:HistoryEntry[]=[];
 let redoStack:HistoryEntry[]=[];
 let powerEditor:Power|undefined;
 let svg:SVGSVGElement;
 type Point={x:number;y:number};
 let drag:{id:string;pointerId:number;start:Point;origin:Point;offset:Point;targets:Point[];guides:CentreGuides;viewBox:string;moved:boolean}|null=null;
 $: if(mode!=='project'||tool!=='select')drag=null;
 const f=(n:number,d=2)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:d}).format(n);
 $: screen=project.screens.find(s=>s.id===selected)??project.screens[0];
 // A drag on the 2D plan only moves the wall. Keep the routes stable until drop.
 let layout:ProjectOutputs=projectOutputs([]);
 $: if(!drag?.moved)layout=projectOutputs(project.screens,project.pixelMap);
 $: editingOutputs=(mode==='pixelMap'||signalMap)&&outputPage!==undefined;
 $: listedItem=selectedMapItem(layout.packed,screen?.id??'',selectedPiece);
 $: screenOverview={roster:layout.roster,page:(editingOutputs?outputPage:undefined)??listedItem?.output??1,
  selectedKey:listedItem?mapItemKey(listedItem):''};
 function showScreenCard(item:MapItem){
  if(editingOutputs){mapper?.showOutputItem(item);return;}
  selected=item.screen.id;
  selectedPiece=mapItemKey(item);
 }
 // Screen edits replace their snapshot. Reuse the other walls' routes while drawing.
 const powerPlans=new WeakMap<Screen,ReturnType<typeof powerPlan>>();
 $: distribution=mode==='power'?stageboxPlan(project.screens,powerPlans):null;
 $: pair=screen?compatiblePair(screen.panel,catalog):undefined;
 $: panelSpecs=screen?resolvePanelDepth(specSize==='large'&&screen.mixed?screen.mixed.large:screen.panel,depthCatalog):null;
 $: if(tool==='size'&&!screen?.mixed)tool='select';
 $: if(pending&&(tool!=='size'||selected!==pending.id||!['screen','project'].includes(mode)))pending=null;
 $: actualModels=screen?.mixed?cabinetCounts(screen):[];
 $: result=screen?stats(screen):null;
 $: ratioRows=screen?Math.max(1,Math.min(100,Math.floor(5000/screen.cols),Math.round(screen.cols*screen.panel.widthM*9/(16*screen.panel.heightM)))):1;
 $: ratioExact=screen?Math.abs(screen.cols*screen.panel.widthM*9-ratioRows*screen.panel.heightM*16)<1e-8:false;
 $: totals=project.screens.reduce((a,s)=>{const t=stats(s);return {n:a.n+t.n,area:a.area+t.area,weight:a.weight+(t.weight??0),power:a.power+(t.power??0),missingWeight:a.missingWeight||(t.n>0&&t.weight===null),missingPower:a.missingPower||(t.n>0&&t.power===null)};},{n:0,area:0,weight:0,power:0,missingWeight:false,missingPower:false});
 $: visible=mode==='project'?project.screens:screen?[{...screen,x:0,y:0}]:[];
 $: bounds=visible.length?{minX:Math.min(...visible.map(s=>s.x)),minY:Math.min(...visible.map(s=>s.y)),maxX:Math.max(...visible.map(s=>s.x+s.cols*s.panel.widthM)),maxY:Math.max(...visible.map(s=>s.y+s.rows*s.panel.heightM))}:{minX:0,minY:0,maxX:4,maxY:3};
 $: boxW=Math.max(5,bounds.maxX-bounds.minX+2.6)*100/zoom;
 $: boxH=Math.max(4,bounds.maxY-bounds.minY+2.6)*100/zoom;
 $: viewBox=drag?drag.viewBox:`${(bounds.minX+bounds.maxX-boxW)/2} ${(bounds.minY+bounds.maxY-boxH)/2} ${boxW} ${boxH}`;
 $: filtered=catalog.filter(p=>p.name.toLowerCase().includes(query.toLowerCase()));
 $: if(ready){persist(project);}
 let sharedCases:CaseRules=data.caseRules??emptyRules();
 onMount(()=>{
  try{
   const saved=localStorage.getItem('led-studija-project-v1');
   if(saved){project=restoreMountSources(shareSavedSplits(parseProject(JSON.parse(saved),depthCatalog)));selected=project.screens[0]?.id??'';}
  }catch{failedRestore=project;saveState='Nepavyko atkurti projekto';message='Nepavyko atkurti išsaugoto projekto. Galite atidaryti projekto JSON.';}
  if(!betaTitle&&location.hash==='#transport')mode='transport';
  else if(!betaTitle&&location.hash==='#rigging')openRigging();
  else if(!betaTitle&&location.hash==='#kabinimas'&&(selected||project.rigs?.length||project.drawings))openScreenMount(selected);
  else openWithoutScreens();
  ready=true;
  if(!failedRestore)return startDrawingCacheSession(()=>drawingSources(project.drawings));
 });
 $: if(ready&&!betaTitle&&typeof window!=='undefined'){
  if(mode==='transport'&&location.hash!=='#transport')replaceState('#transport',{});
  else if(mode==='mounting'&&location.hash!=='#kabinimas')replaceState('#kabinimas',{});
  else if(mode!=='mounting'&&['#rigging','#kabinimas'].includes(location.hash))replaceState(location.pathname+location.search,{});
  else if(mode!=='transport'&&location.hash==='#transport')replaceState(location.pathname+location.search,{});
 }
 function focusModal(node:HTMLElement){const previous=document.activeElement as HTMLElement;const get=()=>Array.from(node.querySelectorAll<HTMLElement>('button,input,select,[tabindex="0"]')).filter(e=>!e.hasAttribute('disabled'));get()[0]?.focus();const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'){showCatalog=false;}if(e.key==='Tab'){const items=get();const first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}};node.addEventListener('keydown',handler);return {destroy(){node.removeEventListener('keydown',handler);previous?.focus();}};}
 function persist(p:Project){
  savedLocally=false;
  if(p===failedRestore)return;
  try{
   localStorage.setItem('led-studija-project-v1',JSON.stringify(p));
   savedLocally=true;
   saveState='Išsaugota šiame įrenginyje';
  }catch{saveState='Nepavyko išsaugoti';}
 }
 function checkpoint(entry:HistoryEntry={project:JSON.stringify(project)}){
  undoStack=[...undoStack.slice(-39),entry];
  redoStack=[];
 }
 function changeProject(next:Project,record=true){
  if(record)checkpoint();
  project=next;
 }
 function updateBeta(changes:Partial<Pick<Project,'fohDiagram'|'transport'|'bridle'>>){
  if(!('bridle' in changes))checkpoint();
  project={...project,...changes};
 }
 function saveDrawings(drawings:DrawingProject,replacedModels?:ReadonlyMap<string,string>){
  checkpoint();
  const screens=replacedModels?.size?project.screens.map(s=>remapVwxMounting(s,replacedModels)):project.screens;
  const rigs=replacedModels?.size?project.rigs?.map(rig=>{
   const origin=rig.origin,hash=origin&&replacedModels.get(origin.hash);
   return origin&&hash?{...rig,origin:{...origin,hash}}:rig;
  }):project.rigs;
  project=restoreMountSources({...project,drawings,screens,rigs});
 }
 type LayoutReference=NonNullable<ReturnType<typeof drawingLayoutReference>>;
 function arrangedScreens(screens:Screen[],ref:LayoutReference,image:HTMLImageElement,drawings:DrawingProject){
  const aspect=image.naturalWidth/image.naturalHeight;
  const metresPerImageHeight=ref.view==='front'?frontDrawingHeight(drawings,screens,ref.pins,aspect):
   drawings.scale>0?image.naturalHeight*drawings.scale:undefined;
  const positions=layoutFromDrawing(screens,ref.pins,aspect,metresPerImageHeight);
  if(!positions.size)throw Error('Nepavyko sutalpinti pažymėtų ekranų. Patikrinkite ekranų dydžius ir jiems priskirtas žymes.');
  const result=screens.map(s=>{
   const position=positions.get(s.id);
   return position&&(s.x!==position.x||s.y!==position.y)?{...s,...position}:s;
  });
  return result.some((s,i)=>s!==screens[i])?result:screens;
 }
 let mergedRiserProject:Project|undefined;
 function applyDrawingScreens(items:Screen[],action:'create'|'mounting',drawings:DrawingProject,images:Partial<Record<'front'|'plan',HTMLImageElement>>,merged?:Map<string,string>){
  const replacements=new Map(items.map(s=>[s.id,s]));
  if(merged?.size){
   const keep=project.screens.filter(s=>!merged.has(s.id)||replacements.has(s.id));
   const screens=keep.map(s=>{
    const next=replacements.get(s.id);
    if(!next)return s;
    return s.mounting?.rigId&&next.mounting?{...next,mounting:{...next.mounting,rigId:s.mounting.rigId}}:next;
   });
   const rows=drawings.rows.map(row=>merged.has(row.target)?{...row,target:merged.get(row.target)!}:row);
   const vwxModels=drawings.vwxModels?.map(model=>{
    const owners=model.settings?.rigPlanScreenAssignments;
    if(!owners)return model;
    const rigPlanScreenAssignments=Object.fromEntries(Object.entries(owners).map(([id,owner])=>[id,merged.get(owner)??owner]));
    return {...model,settings:{...model.settings!,rigPlanScreenAssignments}};
   });
   checkpoint();
   replaceProject({...project,screens,drawings:{...drawings,rows,vwxModels}},merged.get(selected)??selected);
   mergedRiserProject=project;
   message='Sujungta pakylų: '+items.length+'.';
   return;
  }
  const additions=items.filter(s=>!project.screens.some(old=>old.id===s.id));
  let screens=[...project.screens.map(s=>replacements.get(s.id)??s),...additions];
  if(screens.length>50)throw Error('Projekte leidžiama iki 50 ekranų.');
  let layoutIssue='';
  if(additions.length){
   try{
    const ref=drawingLayoutReference(drawings,screens);
    const image=ref&&images[ref.view];
    if(ref&&image&&additions.some(s=>ref.pins.has(s.id)))screens=arrangedScreens(screens,ref,image,drawings);
   }catch(e){layoutIssue=e instanceof Error?e.message:'Nepavyko išdėstyti ekranų pagal brėžinį.';}
  }
  if(screens.some(s=>Math.abs(s.x)>1000||Math.abs(s.y)>1000))throw Error('Viršytos projekto ribos.');
  checkpoint();
  project=restoreMountSources({...project,drawings,screens});
  selected=items[0].id;
  if(action==='mounting'){openScreenMount(selected);message='Kabinimo taškai perkelti.';}
  else message='Projekte sukurta ekranų: '+additions.length+'.';
  if(layoutIssue)message+=' '+layoutIssue;
 }
 async function arrangeProject(){
  const snapshot=project,drawings=snapshot.drawings;
  if(!drawings||layoutBusy||drag)return;
  layoutBusy=true;
  try{
   const ref=drawingLayoutReference(drawings,snapshot.screens);
   if(!ref){message='Skiltyje „Brėžiniai“ susiekite bent du projekto ekranus su priekinio vaizdo žymėmis arba su kabinimo taškais plane.';return;}
   const picture=await decodeDrawingImage(ref.source,await readDrawingImage(ref.source));
   try{
    if(project!==snapshot||mode!=='project'||drag)return;
    const screens=arrangedScreens(snapshot.screens,ref,picture.img,drawings);
    if(screens!==snapshot.screens){checkpoint();project={...snapshot,screens};}
    message=ref.view==='front'?'Ekranai išdėstyti pagal priekinį vaizdą.':'Ekranai išdėstyti pagal kabinimo taškus plane iš viršaus.';
   }finally{URL.revokeObjectURL(picture.url);}
  }catch(e){message=e instanceof Error?e.message:'Nepavyko išdėstyti ekranų pagal brėžinį.';}
  finally{layoutBusy=false;}
 }
 function replaceProject(next:Project,preferred=selected){
  drag=null;pending=null;
  project=next;
  selected=next.screens.some(s=>s.id===preferred)?preferred:next.screens[0]?.id??'';
  drawingRevision++;
  drawingsVisited=mode==='importPlan';drawingBusy=false;
 }
 function update(patch:Partial<Screen>,entry?:PowerHistory){
  if(!screen)return;
  if(patch.panel&&screen.mounting)patch={...patch,mounting:{...screen.mounting,frame1Kg:undefined,frameHalfKg:undefined}};
  const issue=angleIssue({...screen,...patch});
  if(issue){
   if(!patch.panel){message=issue;return;}
   patch={...patch,curvature:{angleDeg:0}};
   message='Naujam modeliui lenkimas grąžintas į 0°. '+issue;
  }
  checkpoint(entry);
  project={...project,equipmentWeights:project.equipmentWeights??(patch.mounting?structuredClone(data.equipmentWeights):undefined),
   screens:project.screens.map(s=>s.id===screen.id?checkParts(s,{...s,...patch}):s)};
 }
 function updatePower(powerRouting:PowerSettings,selection?:PowerCircuitSelectionChange){
  const entry=selection?{screenId:screen.id,routes:screen.powerRouting?.manualRoutes,selection}:undefined;
  update({powerRouting},entry);
 }
 function replaceScreen(next:Screen){
  const issue=angleIssue(next);
  if(issue){message=issue;return;}
  checkpoint();
  project={...project,screens:project.screens.map(s=>s.id===next.id?checkParts(s,next):s)};
 }
 function checkParts(previous:Screen,next:Screen){
  const split=next.pixelMap?.split;
  if(split?.axis!=='manual')return next;
  if(previous.cols===next.cols&&previous.rows===next.rows&&previous.mixed===next.mixed)return next;
  if(!previous.mixed&&next.mixed&&previous.cols*2===next.cols){
   const regions=split.regions.map(box=>({...box,x:box.x*2,width:box.width*2}));
   return {...next,pixelMap:{...next.pixelMap,split:{...split,regions}}};
  }
  if(validRegions(next,split.regions))return next;
  message='Pasikeitė panelių tinklelis. Ekrano dalys sujungtos. Pakeitimą galima atšaukti.';
  return {...next,pixelMap:{...next.pixelMap,split:undefined}};
 }
 function setMixed(enabled:boolean){
  if(!screen)return;
  try{
   if(enabled&&pair){replaceScreen(enableMixed(screen,pair));}
   else if(!enabled&&screen.mixed)replaceScreen(disableMixed(screen));
   pending=null;specSize='small';
  }catch(error){message=error instanceof Error?error.message:'Nepavyko pakeisti panelių išdėstymo.';}
 }
 function packMixed(){
  if(!screen?.mixed)return;
  try{replaceScreen(autoPlaceMixed(screen));pending=null;}
  catch(error){message=error instanceof Error?error.message:'Nepavyko išdėstyti panelių.';}
 }
 function resize(cols:number,rows:number){
  cols=Math.max(1,Math.min(100,Math.round(cols)||1));rows=Math.max(1,Math.min(100,Math.round(rows)||1));
  if(cols*rows>5000){message='Ekrano tinklelyje gali būti iki 5 000 langelių.';return;}
  const next=reconcileMixed({...screen,cols,rows,removed:screen.removed.filter(k=>{const [c,r]=k.split(',').map(Number);return c<cols&&r<rows;})});
  pending=null;
  update({cols,rows,removed:next.removed,mixed:next.mixed});
 }
 function metricSize(){resize(Math.ceil((targetW||0.5)/screen.panel.widthM),Math.ceil((targetH||0.5)/screen.panel.heightM));}
 function editCell(id:string,c:number,r:number,span:number,off:boolean){
  const target=project.screens.find(s=>s.id===id);if(!target)return;
  selected=id;
  if(tool==='edit'){
   const keys=Array.from({length:span},(_,i)=>`${c+i},${r}`);
   const removed=off?target.removed.filter(k=>!keys.includes(k)):[...target.removed,...keys];
   replaceScreen(reconcileMixed({...target,removed}));return;
  }
  if(tool!=='size'||!target.mixed||off)return;
  try{
   if(span===2){replaceScreen(splitCabinet(target,c,r));pending=null;return;}
   if(pending?.id===id&&pending.r===r){
    if(pending.c===c){pending=null;return;}
    if(Math.abs(pending.c-c)===1){replaceScreen(mergeCabinets(target,Math.min(pending.c,c),r));pending=null;return;}
   }
   pending={id,c,r};
  }catch(error){message=error instanceof Error?error.message:'Nepavyko pakeisti panelių pločio.';pending=null;}
 }
 function add(panel:Panel){if(project.screens.length>=50){message='Projekte leidžiama iki 50 ekranų.';return;}checkpoint();const s=withMountSource(makeScreen(panel,project.screens.length),'manual');if(project.screens.length)s.x=Math.max(0,...project.screens.map(p=>p.x+p.cols*p.panel.widthM))+1;project={...project,screens:[...project.screens,s]};selected=s.id;showCatalog=false;}
 function remove(){if(project.screens.length===1)return;checkpoint();project={...project,screens:project.screens.filter(s=>s.id!==selected)};selected=project.screens[0]?.id??'';}
 const transportWarning='Bus pašalinti visi šio projekto kroviniai, papildomos transporto priemonės ir dėžių nustatymai. Bendras katalogas nesikeis.';
 function clearTransport(){
  if(!hasTransport||!window.confirm('Išvalyti transporto planą?\n\n'+transportWarning))return;
  changeProject({...project,transport:undefined,caseRules:undefined});
  transportRevision++;
  clearedProject=project;
  message='Transporto planas išvalytas.';
 }
 function clearProjectContent(scope:'project'|'drawings'){
  const all=scope==='project';
  if(clearDisabled||!(all?hasContent:project.drawings))return;
  const question=all
   ? 'Išvalyti visą projektą „'+project.name+'“?\n\nBus pašalinti visi ekranai, brėžiniai, riggingas, komutacija, maitinimo planai, „Pixel Map“ išvestys, kroviniai ir kiti projekto duomenys. Pavadinimas ir versija grįš į pradines reikšmes. Bendras katalogas nesikeis.'
   : 'Išvalyti visus šio projekto brėžinius ir jų žymėjimus?';
  if(!window.confirm(question))return;
  checkpoint();
  const {drawings,...rest}=project;
  if(drawings)retireDrawingImages(drawingSources(drawings));
  if(all){
   openBase('screen');
   sectionViews={};
   tool='select';numbers=true;dimensions=true;
   units='panels';targetW=4;targetH=2.5;specSize='small';
   query='';cutting=false;selectedPiece='';signalMap=false;
   mergedRiserProject=undefined;
   replaceProject(emptyProject());
  }else{
   replaceProject(rest);
   if(!project.screens.length)openWithoutScreens();
  }
  clearedProject=project;
  message=all?'Visas projektas išvalytas.':'Brėžiniai išvalyti.';
 }
 function restoreHistory(entry:HistoryEntry):HistoryEntry|undefined {
  if('project' in entry){
   const inverse={project:JSON.stringify(project)};
   replaceProject(JSON.parse(entry.project));
   return inverse;
  }
  const wall=project.screens.find(s=>s.id===entry.screenId);
  if(!wall?.powerRouting)return;
  const settings=wall.powerRouting;
  const {before,after}=entry.selection;
  project={...project,screens:project.screens.map(s=>s===wall?{...s,powerRouting:{...settings,manualRoutes:entry.routes}}:s)};
  if(screen?.id===wall.id)powerEditor?.focusCircuit(before);
  return {screenId:wall.id,routes:settings.manualRoutes,selection:{before:after,after:before}};
 }
 function undo(){
  const entry=undoStack.at(-1);
  if(!entry)return;
  const inverse=restoreHistory(entry);
  if(inverse)redoStack=[...redoStack,inverse];
  undoStack=undoStack.slice(0,-1);
 }
 function redo(){
  const entry=redoStack.at(-1);
  if(!entry)return;
  const inverse=restoreHistory(entry);
  if(inverse)undoStack=[...undoStack,inverse];
  redoStack=redoStack.slice(0,-1);
 }
 function workspaceKeydown(event:KeyboardEvent){
  if(event.key==='Escape'&&pending)pending=null;
  if(event.defaultPrevented||event.isComposing||event.altKey||!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='z')return;
  const target=event.target;
  if(target instanceof Element && (target.closest('input,textarea,dialog,[role="dialog"]') || (target instanceof HTMLElement && target.isContentEditable)))return;
  if((mode==='mounting'||mode==='transport'||mode==='pixelMap'||signalMap)&&!showCatalog&&!betaTitle){
   event.preventDefault();
   if(event.shiftKey)redo();else undo();
   return;
  }
  if(!powerEditor||mode!=='power'||showRoutingModel||showCatalog||screen?.powerRouting?.routeMode!=='manual')return;
  const entry=(event.shiftKey?redoStack:undoStack).at(-1);
  if(!entry||!('screenId' in entry)||entry.screenId!==screen.id)return;
  event.preventDefault();
  if(event.shiftKey)redo();else undo();
 }
 function download(content:Blob,name:string){const url=URL.createObjectURL(content);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function exportJSON(){
  if(fileBusy||drawingBusy||opening)return;
  fileBusy=true;
  try{
   await tick();
   const snapshot=structuredClone(project.equipmentWeights?{...project,equipmentWeights}:project);
   const file=await projectPackage(snapshot);
   const stem=snapshot.name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,90).replace(/[. ]+$/,'')||'LED-projektas';
   const safeStem=/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)?'_'+stem:stem;
   download(file,safeStem+(file.type==='application/zip'?'.zip':'.json'));
  }catch(e){message=e instanceof Error?e.message:'Nepavyko išsaugoti projekto.';}
  finally{fileBusy=false;}
 }
 async function importJSON(event:Event){
  const input=event.target as HTMLInputElement,file=input.files?.[0];
  if(!file)return;
  input.value='';
  const request=++openRequest;opening=true;
  try{
   const next=restoreMountSources(shareSavedSplits(await openProjectFile(file,depthCatalog)));
   if(request!==openRequest)return;
   checkpoint();sectionViews={};replaceProject(next,next.screens[0]?.id??'');openWithoutScreens();message='Projektas sėkmingai atidarytas.';
  }catch(e){if(request===openRequest)message=e instanceof Error?e.message:'Nepavyko atidaryti projekto.';}
  finally{if(request===openRequest)opening=false;}
 }
 function startDrag(event:PointerEvent,s:Screen){
  if(drag)return;
  selected=s.id;
  if(mode!=='project'||tool!=='select')return;
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const start=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const targets=project.screens.filter(other=>other.id!==s.id).map(other=>{
   const offset=screenCentreOffset(other);
   return {x:other.x+offset.x,y:other.y+offset.y};
  });
  drag={id:s.id,pointerId:event.pointerId,start,origin:{x:s.x,y:s.y},offset:screenCentreOffset(s),
   targets,guides:{x:null,y:null},viewBox,moved:false};
  svg.setPointerCapture(event.pointerId);
 }
 function moveDrag(event:PointerEvent){
  if(!drag||event.pointerId!==drag.pointerId)return;
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const pointer=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  if(!drag.moved&&pointer.x===drag.start.x&&pointer.y===drag.start.y)return;
  const raw={x:drag.origin.x+(pointer.x-drag.start.x),y:drag.origin.y+(pointer.y-drag.start.y)};
  const tolerance={x:7/Math.hypot(matrix.a,matrix.b),y:7/Math.hypot(matrix.c,matrix.d)};
  const position=snapScreenPosition(raw,drag.offset,drag.targets,tolerance,drag.guides);
  drag.guides=position.guides;
  const id=drag.id,current=project.screens.find(s=>s.id===id);
  if(!current||(current.x===position.x&&current.y===position.y))return;
  if(!drag.moved){checkpoint();drag.moved=true;}
  project={...project,screens:project.screens.map(s=>s.id===id?{...s,x:position.x,y:position.y}:s)};
 }
 function endDrag(event:PointerEvent){
  if(drag?.pointerId===event.pointerId)drag=null;
 }
 let pageMarginFooter=false;
 let printDate=new Date();
 function prepareBrowserPrint(){
  printDate=new Date();
  pageMarginFooter='CSSMarginRule' in window;
  const style=document.documentElement.style;
  style.setProperty('--led-print-date-version',JSON.stringify(reportDateVersion(printDate,project)));
  style.setProperty('--led-print-mark',JSON.stringify(projectCopyright));
 }
 function finishBrowserPrint(){
  const style=document.documentElement.style;
  style.removeProperty('--led-print-date-version');
  style.removeProperty('--led-print-mark');
 }
 let transportLevel:number|'all'='all';
 function openExport(button:HTMLButtonElement){
  const level=mode==='transport'?transportLevel:'all';
  const initial=fohView?'foh':mode==='transport'?'transport':mode==='importPlan'?'import':
   mode==='geometry'?'geometry':mode==='pixelMap'||signalMap?'map':'report';
  const whole=mode==='geometry'?sectionOverview('geometry',sectionViews,baseView):baseView==='project';
  reportDialog.open(button,{initial,whole,level,screenIndex:project.screens.indexOf(screen),
   target:mapper?.exportTarget()??'screen',numbers,dimensions});
 }
 async function exportPDF(selection:ReportSelection){
  const snapshot=structuredClone(project);
  snapshot.equipmentWeights=structuredClone(equipmentWeights);
  if(mode==='power'){
   const active=snapshot.screens.find(s=>s.id===screen?.id);
   if(active&&!active.powerRouting)active.powerRouting={...defaultPowerSettings};
  }
  const needsTrusses=selection==='all'||selection==='firstPage'||selection.includes('equipment')||selection.includes('mounting');
  const [{createProjectPDF,pdfFilename},response,trusses]=await Promise.all([
   import('$lib/pdf'),fetch('/fonts/OpenSans-Latin.base64'),
   needsTrusses?projectTrusses(snapshot,mountingDrawingReader(readVwxScene)):undefined
  ]);
  if(!response.ok)throw Error('Nepavyko įkelti PDF šrifto.');
  const doc=createProjectPDF(snapshot,await response.text(),new Date(),trusses,selection);
  download(doc.output('blob'),pdfFilename(snapshot.name,selection));
 }

 let artwork:{screens:Screen[];whole:boolean;numbered:boolean;measured:boolean;bounds:{x:number;y:number;width:number;height:number};viewBox:string}|undefined;
 let printSvg:SVGSVGElement;
 async function exportFront(screens:Screen[],whole:boolean,width:number,numbered:boolean,measured:boolean){
  // Frame the full selection independently of the editor's zoom, guides and current tool.
  const left=Math.min(...screens.map(s=>s.x)),top=Math.min(...screens.map(s=>s.y));
  const right=Math.max(...screens.map(s=>s.x+s.cols*s.panel.widthM));
  const bottom=Math.max(...screens.map(s=>s.y+s.rows*s.panel.heightM));
  const bounds={x:left-1.3,y:top-1.3,width:right-left+2.6,height:bottom-top+2.6};
  artwork={screens,whole,numbered,measured,bounds,viewBox:Object.values(bounds).join(' ')};
  try{
   await tick();
   return await frontPNG(printSvg,width,exportMark(project));
  }finally{artwork=undefined;}
 }
</script>

{#snippet screenArt(items:Screen[],projectView:boolean,printing:boolean,numbered:boolean,measured:boolean)}
     {@const gridId=printing?'export-dots':'dots'}
     {@const gradientId=printing?'export-fill':'panel-fill'}
     <defs><pattern id={gridId} width="0.25" height="0.25" patternUnits="userSpaceOnUse"><circle cx="0.01" cy="0.01" r="0.007" fill="#35404f" /></pattern><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#254c55"/><stop offset="1" stop-color="#1b313f"/></linearGradient></defs>
     {#if printing&&artwork}<rect {...artwork.bounds} fill="url(#export-dots)"/>
     {:else}<rect x={bounds.minX-boxW*2} y={bounds.minY-boxH*2} width={boxW*5} height={boxH*5} fill="url(#dots)" />{/if}
     {#each items as s}
      {@const t=stats(s)}{@const w=s.cols*s.panel.widthM}{@const h=s.rows*s.panel.heightM}
      <g transform={`translate(${s.x},${s.y})`}>
       <text x="0" y="-0.48" fill={s.id===selected?'#65dece':'#bac5d2'} font-size="0.115" font-family="Arial,sans-serif" font-weight="600">{s.name.toUpperCase()}</text>
       <text x={w} y="-0.48" text-anchor="end" fill="#7f91a6" font-size="0.1" font-family="Arial,sans-serif">{t.pxW} × {t.pxH} px</text>
       <ScreenGrid screen={s} selected={s.id===selected} numbers={numbered} {projectView} {gradientId} tool={printing?'select':tool} pending={printing?null:pending} ondrag={startDrag} oncell={editCell}/>
       {#if measured}<g stroke="#657789" stroke-width="0.008" fill="none"><path d={`M 0 -0.12 V -0.3 M 0 -0.22 H ${w} M ${w} -0.12 V -0.3`} /><path d={`M ${w+0.12} 0 H ${w+0.3} M ${w+0.22} 0 V ${h} M ${w+0.12} ${h} H ${w+0.3}`} /></g><text x={w/2} y="-0.27" text-anchor="middle" fill="#d1dbe5" font-size="0.1" font-family="Arial,sans-serif">{f(w)} m</text><text x={w+0.37} y={h/2} fill="#d1dbe5" font-size="0.1" font-family="Arial,sans-serif">{f(h)} m</text>{/if}
       <text x={w/2} y={h+0.3} text-anchor="middle" fill="#71869a" font-size="0.095" font-family="Arial,sans-serif">{s.mixed?s.panel.name+' + '+f(s.mixed.large.widthM)+' m':s.panel.name} · {t.n} panelių</text>
      </g>
     {/each}
{/snippet}
{#if artwork}
 <div hidden>
  <svg bind:this={printSvg} viewBox={artwork.viewBox}>
   {@render screenArt(artwork.screens,artwork.whole,true,artwork.numbered,artwork.measured)}
  </svg>
 </div>
{/if}

{#snippet routingViewHeader()}
 <ModelViewBar title={`2D vaizdas · ${showRoutingModel?'Visas modelis':screen.name}`} overview={showRoutingModel}
  ontoggle={toggleRoutingModel} bind:button={routingViewButton}/>
{/snippet}

<svelte:window on:beforeprint={prepareBrowserPrint} on:afterprint={finishBrowserPrint} on:keydown={workspaceKeydown}/>
<svelte:head><title>{betaTitle ? betaTitle+' · LED Studija' : 'LED Studija · 2D projektavimas'}</title><meta name="description" content="LED ekranų 2D planavimas, panelių katalogas, svorio ir galios skaičiuoklė." /></svelte:head>

<header class="print-report">
 <h1>{project.name}</h1>
 <p>LED ekranų suvestinė · {reportDateVersion(printDate,project)}</p>
</header>
<div class="app-shell">
 <header class="topbar">
  <a href="/" class="brand"><span class="brand-mark">▦</span><span>LED<span class="brand-light">STUDIJA</span><small>EKRANŲ PLANAVIMAS</small></span></a>
  <div class="project-title">
   <div class="project-fields">
    <ProjectTextField label="Projekto pavadinimas" value={project.name} fallback={defaultProjectName} onchange={(name,first)=>changeProject({...project,name},first)}/>
    <ProjectTextField label="Projekto versija" value={getProjectRevision(project)} fallback={defaultProjectRevision} maxlength={maxRevisionLength}
     onchange={(revision,first)=>changeProject({...project,revision:getProjectRevision({revision})},first)}/>
   </div>
   <span><i></i> {drawingBusy?'Ruošiami brėžiniai…':saveState||'2D darbo aplinka'}</span>
  </div>
  <div class="header-actions"><label class="button secondary">↥ <span>Atidaryti</span><input class="file-input" type="file" accept=".zip,.json,application/zip,application/json" on:change={importJSON} /></label><button class="secondary" disabled={fileBusy||drawingBusy||opening} on:click={exportJSON}>↓ <span>{fileBusy?'Išsaugoma…':'Išsaugoti'}</span></button>
   <button class="primary" aria-haspopup="dialog" aria-label="Eksportuoti" on:click={e=>openExport(e.currentTarget)}
    disabled={opening||fileBusy||drawingBusy||(!project.screens.length&&!hasRigs&&!hasDrawings&&!hasCargo&&!project.fohDiagram?.devices.length)}>↓ <span>Eksportuoti</span></button>
   {#if data.user.role==='admin'}<a href="/admin" class="button secondary">Administravimas</a>{/if}<form method="POST" action="/logout"><button class="secondary" title={data.user.username}>Atsijungti</button></form></div>
 </header>
 {#if updateAvailable}
  <div class="catalog-notice update-notice" role="status">
   <span>Yra nauja LED studijos versija.{#if !savedLocally} Prieš atnaujindami išsaugokite projektą faile.{/if}</span>
   <button type="button" class="secondary" disabled={!savedLocally||fileBusy||drawingBusy||opening} on:click={()=>window.location.reload()}>Atnaujinti</button>
  </div>
 {/if}
 {#if data.catalogNotice}<p class="catalog-notice" role="status">{data.catalogNotice}</p>{/if}
 <div class="workspace" class:beta-workspace={!!betaTitle||mode==='transport'||starting} class:without-screens={!screen}>
  <aside class="sidebar">
   <div class="section-heading"><span>PROJEKTO EKRANAI</span><span class="count">{project.screens.length}</span></div>
   {#if !betaTitle&&mode!=='transport'&&screen}
    <MapScreenList overview={screenOverview} onshow={showScreenCard}
     ondrag={editingOutputs?(event,id)=>mapper?.startTrayDrag(event,id):undefined}
     onend={editingOutputs?()=>mapper?.endTrayDrag():undefined}/>
   {/if}
   <button class="add-screen" on:click={()=>showCatalog=true}>＋ Pridėti ekraną</button>
   {#if screen}
    <button class="secondary remove-screen" type="button" disabled={project.screens.length===1} on:click={remove}>Pašalinti pasirinktą ekraną</button>
   {/if}
   {#if hasContent&&!starting}
    <button class="secondary clear-screens" type="button" disabled={clearDisabled} on:click={()=>clearProjectContent('project')}>Išvalyti visą projektą</button>
   {/if}
   <div class="sidebar-divider"></div>
   {#if screen}
    <div class="section-heading">PASIRINKTAS EKRANAS</div>
    <label class="field">Pavadinimas<input value={screen.name} on:change={e=>update({name:e.currentTarget.value})} /></label>
    <label class="field">Panelės modelis<select disabled={!!screen.mixed} value={screen.panel.name} on:change={e=>{const p=catalog.find(p=>p.name===e.currentTarget.value);if(p)update({panel:structuredClone(p)});}}>{#if !catalog.some(p=>p.name===screen.panel.name)}<option>{screen.panel.name}</option>{/if}{#each catalog as p}<option>{p.name}</option>{/each}</select></label>
    {#if pair||screen.mixed}
     <div class="mixed-settings"><label><input type="checkbox" checked={!!screen.mixed} on:change={e=>{setMixed(e.currentTarget.checked);e.currentTarget.checked=!!project.screens.find(s=>s.id===selected)?.mixed;}}/>Derinti {f(screen.mixed?screen.panel.widthM:pair!.small.widthM)} m ir {f(screen.mixed?.large.widthM??pair!.large.widthM)} m paneles</label>
      {#if screen.mixed}<button type="button" class="secondary" on:click={packMixed}>Automatiškai išdėstyti paneles</button>{/if}
     </div>
    {/if}
    <button class="text-button catalog-link" on:click={()=>showCatalog=true}>▤ Atidaryti panelių katalogą <span>↗</span></button>
    <div class="section-heading space-top">EKRANO DYDIS</div>
    <div class="segmented"><button class:chosen={units==='panels'} on:click={()=>units='panels'}>{screen.mixed?f(screen.panel.widthM)+' m langeliais':'Panelėmis'}</button><button class:chosen={units==='meters'} on:click={()=>{units='meters';targetW=screen.cols*screen.panel.widthM;targetH=screen.rows*screen.panel.heightM;}}>Metrais</button></div>
    {#if units==='panels'}
    <div class="size-fields">{#each ['Plotis','Aukštis'] as label,i}<label class="field">{label}<div class="stepper"><button aria-label={`Mažinti ${label}`} on:click={()=>resize(screen.cols-(i===0?1:0),screen.rows-(i===1?1:0))}>−</button><input aria-label={label} type="number" min="1" max="100" value={i===0?screen.cols:screen.rows} on:change={e=>resize(i===0?+e.currentTarget.value:screen.cols,i===1?+e.currentTarget.value:screen.rows)} /><button aria-label={`Didinti ${label}`} on:click={()=>resize(screen.cols+(i===0?1:0),screen.rows+(i===1?1:0))}>+</button></div></label>{/each}</div>
    {:else}<div class="size-fields"><label class="field">Plotis, m<input type="number" min="0.1" max="100" step="0.1" bind:value={targetW} /></label><label class="field">Aukštis, m<input type="number" min="0.1" max="100" step="0.1" bind:value={targetH} /></label></div><button class="secondary full" on:click={metricSize}>Pritaikyti dydį</button><p class="help">Apvalinama į didesnį pilnų panelių kiekį.</p>{/if}
    <div class="ratio-suggestion">
     <div class="ratio-heading"><strong>16:9</strong><span>{ratioExact?'Tikslus santykis':'Artimiausias aukštis'}</span></div>
     <p>{f(screen.cols*screen.panel.widthM)} × {f(ratioRows*screen.panel.heightM)} m <span>· {screen.cols} × {ratioRows} {screen.mixed?'langelių':'panelių'}</span></p>
     <button class="secondary full" disabled={screen.rows===ratioRows} on:click={()=>{resize(screen.cols,ratioRows);targetW=screen.cols*screen.panel.widthM;targetH=screen.rows*screen.panel.heightM;}}>{screen.rows===ratioRows?'Dydis pritaikytas':'Pritaikyti 16:9 pasiūlymą'}</button>
     <small>Pagal surinktą plotį{screen.mixed?'':' iš pilnų panelių'}.{#if !ratioExact} Tikslus 16:9 šiam pločiui neįmanomas.{/if}{#if screen.removed.length} Santykis taikomas bendriems gabaritams.{/if}</small>
    </div>
    <div class="actual-size"><span>Surinktas dydis</span><strong>{f(screen.cols*screen.panel.widthM)} × {f(screen.rows*screen.panel.heightM)} m</strong></div>
   {/if}
   <div class="sidebar-bottom"><span class="version-dot"></span> 2D pagrindas <span>v0.1</span></div>
  </aside>
  <main class="editor">
   {#if starting}
    <ProjectStart disabled={clearDisabled} onclear={hasContent?()=>clearProjectContent('project'):undefined}
     onupload={()=>planImport.chooseFiles()} onmanual={()=>{query='';showCatalog=true;}}
     onrigging={openRigging} ontransport={()=>mode='transport'}
     onundo={undoStack.length?undo:undefined} onredo={redoStack.length?redo:undefined}/>
   {:else}
   <div class="editor-heading">
    <div><span class="eyebrow">{betaTitle?'ADMINISTRAVIMAS':'DARBO APLINKA'}</span><h1>{betaTitle||modeTitles[mode]}{#if !betaTitle&&(mode==='screen'||mode==='project')}<span>2D</span>{/if}</h1></div>
    {#if betaTitle}
     <a class="button secondary" href="/admin#beta-versijos">← Beta versijos</a>
    {:else}
    <nav class="workspace-tabs" aria-label="Darbo aplinka">
     {#if mode==='transport'}
      <button class="secondary" on:click={()=>openBase(baseView)}>← Grįžti</button>
     {:else}
     <div class="segmented" role="group" aria-label="Peržiūros">
      {#each viewTabs as tab (tab.id)}
       <button type="button" class:chosen={baseView===tab.id} aria-pressed={baseView===tab.id} on:click={()=>openBase(tab.id)}>{tab.label}</button>
      {/each}
     </div>
     {/if}
     <div class="segmented" role="group" aria-label="Darbo režimai">
      {#each workTabs as tab (tab.id)}
       <button type="button" class:chosen={mode===tab.id} aria-pressed={mode===tab.id} on:click={()=>mode=tab.id}>{tab.label}</button>
      {/each}
     </div>
    </nav>
    {/if}
   </div>
   {/if}
   {#if ready&&(drawingsVisited||starting)}
    <div hidden={mode!=='importPlan'}>
    {#key drawingRevision}
    <PlanImport bind:this={planImport} bind:exportViews={drawingViews} onstart={()=>mode='importPlan'} onrigging={openRigging}
     {pointRequest} revision={project.revision} selectedScreen={screen} overview={sectionOverview('importPlan',sectionViews,baseView)} ontoggle={()=>toggleSection('importPlan')} visible={mode==='importPlan'} initial={project.drawings} onchange={saveDrawings} onclear={()=>clearProjectContent('drawings')} clearDisabled={fileBusy||opening} bind:busy={drawingBusy} screens={project.screens} {catalog} apply={applyDrawingScreens}/>
    {/key}
    </div>
   {/if}
   {#if !starting&&mode!=='importPlan'}
   {#if betaTitle}
    {@render children?.({project,updateBeta,undo,redo,canUndo:undoStack.length>0,canRedo:redoStack.length>0})}
   {:else if mode==='transport'}
    {#if screen}
     <section class="transport-screens" aria-label="Projekto ekranai">
      <div class="section-heading">PROJEKTO EKRANAI <span class="count">{project.screens.length}</span></div>
      <MapScreenList overview={screenOverview} />
     </section>
    {/if}
    {#key transportRevision}
     <Transport onexport={openExport} bind:exportLevel={transportLevel} boxes={data.cargo??[]} bind:sharedCases panels={catalog} screens={project.screens} edits={project.caseRules??emptyRules()}
      onrules={caseRules=>changeProject({...project,caseRules})} admin={!!data.canManageCargo} plan={project.transport??{vehicle:6,lines:[]}}
      onclear={hasTransport?clearTransport:undefined} onchange={(transport,record)=>changeProject({...project,transport},record)}/>
    {/key}
   {:else if mode==='pixelMap'||signalMap}
    {#key mode}
     <ProjectPixelMap bind:this={mapper} bind:outputPage {layout} {project} selected={screen?.id??''} onselect={id=>selected=id} onchange={changeProject}
      bind:cutting bind:selectedPiece {preset} onstack={stackOutput} onroute={signalMap?()=>signalMap=false:undefined}
      onundo={undoStack.length?undo:undefined} onredo={redoStack.length?redo:undefined}/>
    {/key}
   {:else if mode==='mounting'}
    <RiggingPlanner bind:this={mountingPlanner} {project} {screen} weights={equipmentWeights}
     overview={mountOverview} ontoggle={()=>sectionViews={...sectionViews,mounting:!mountOverview}}
     onchange={changeProject} onmounting={changeMounting} onbeam={changeBeam}
     onselect={id=>selected=id} onmark={markScreenPoints} ondrawings={()=>mode='importPlan'}>
     <div class="empty-actions">
      <button class="secondary" type="button" disabled={!undoStack.length} on:click={undo}>↶ Atšaukti</button>
      <button class="secondary" type="button" disabled={!redoStack.length} on:click={redo}>↷ Pakartoti</button>
     </div>
    </RiggingPlanner>
   {:else if !screen}
    <div class="canvas-frame empty-project">
     <p>Projekte nėra ekranų.</p>
     <div class="empty-actions">
      {#if hasDrawings}<button class="primary" type="button" on:click={()=>mode='importPlan'}>Atidaryti brėžinius</button>{/if}
      {#if hasRigs}<button class="secondary" type="button" on:click={openRigging}>Atidaryti riggingą</button>{/if}
      <button class="secondary" type="button" on:click={()=>showCatalog=true}>＋ Pridėti ekraną</button>
      {#if undoStack.length}<button class="secondary" type="button" on:click={undo}>↶ Atšaukti</button>{/if}
      {#if redoStack.length}<button class="secondary" type="button" on:click={redo}>↷ Pakartoti</button>{/if}
     </div>
    </div>
   {:else if mode==='signal'||mode==='power'}
    {#if showRoutingModel}
     <RoutingOverview screens={project.screens} {distribution} drawingHeader={routingViewHeader}/>
    {/if}
    <div hidden={showRoutingModel}>
     {#key screen.id}
      {#if mode==='signal'}
       <Signal {screen} drawingHeader={showRoutingModel?undefined:routingViewHeader} onchange={signal=>update({signal})} onmap={editParts}
        {preset} onstack={stackOutput}/>
      {:else if distribution}
       <Power bind:this={powerEditor} {screen} {distribution} drawingHeader={showRoutingModel?undefined:routingViewHeader} onchange={updatePower}/>
      {/if}
     {/key}
    </div>
   {:else if mode==='geometry'}
    {#key screen.id}<Geometry {screen} screens={project.screens} projectName={project.name} overview={sectionOverview('geometry',sectionViews,baseView)} ontoggle={()=>toggleSection('geometry')} {catalog} onchange={angle=>update({curvature:{angleDeg:angle}})} />{/key}
   {:else}
   <div class="canvas-frame">
    <div class="canvas-toolbar"><div class="tool-group"><button title="Pasirinkti ir perkelti ekraną" aria-label="Pasirinkti" class:tool-active={tool==='select'} on:click={()=>tool='select'}>↖</button><button title="Įjungti arba išjungti paneles" aria-label="Redaguoti paneles" class:tool-active={tool==='edit'} on:click={()=>tool='edit'}>▧</button>
     {#if screen.mixed}<button class="size-tool" class:tool-active={tool==='size'} aria-label="Keisti panelių plotį" aria-pressed={tool==='size'} on:click={()=>tool='size'}>Panelių plotis</button>{/if}
     <span class="tool-separator"></span><button title="Atšaukti" aria-label="Atšaukti" disabled={!undoStack.length} on:click={undo}>↶</button><button title="Pakartoti" aria-label="Pakartoti" disabled={!redoStack.length} on:click={redo}>↷</button></div><div class="canvas-exports">
     {#if mode==='project'}
      <button class="export-image" type="button" on:click={()=>mode='pixelMap'}>Dėlioti ekranus į OUT</button>
     {/if}
     {#if mode==='project'&&(project.drawings?.front||project.drawings?.plan)}
      <button class="export-image" type="button" disabled={layoutBusy||!!drag} on:click={arrangeProject}>Išdėstyti pagal brėžinį</button>
     {/if}
    </div></div>
    <div class="drawing-area">
    <svg bind:this={svg} {viewBox} aria-label="LED ekranų 2D brėžinys" on:pointermove={moveDrag} on:pointerup={endDrag} on:pointercancel={endDrag} on:lostpointercapture={endDrag}>
     {@render screenArt(visible,mode==='project',false,numbers,dimensions)}
     {#if drag}
      <g data-centre-guides aria-hidden="true" pointer-events="none" stroke="#ffd479" stroke-width="1.5" stroke-dasharray="6 4">
       {#if drag.guides.x!==null}<line data-centre-guide="x" x1={drag.guides.x} x2={drag.guides.x} y1={bounds.minY-0.5} y2={bounds.maxY+0.5} vector-effect="non-scaling-stroke"/>{/if}
       {#if drag.guides.y!==null}<line data-centre-guide="y" y1={drag.guides.y} y2={drag.guides.y} x1={bounds.minX-0.5} x2={bounds.maxX+0.5} vector-effect="non-scaling-stroke"/>{/if}
      </g>
     {/if}
    </svg>
    </div>
    <div class="canvas-bottom"><span><i></i> {tool==='size'?(pending?'Pasirinkite greta esančią siaurą panelę toje pačioje eilėje. Esc atšaukia pasirinkimą.':'Spustelėkite plačią panelę, kad ją padalintumėte, arba dvi gretimas siauras paneles, kad jas sujungtumėte.') :tool==='edit'?'Spustelėkite panelę, kad ją išimtumėte arba grąžintumėte':mode==='project'?'Tempiant ekranų centrai pritraukiami prie gairių':'Ištiesinta išklotinė · lenkimą žr. skiltyje „Lenkimas“'}</span><ZoomControls percent={zoom} onchange={value=>zoom=value} /></div>
   </div>
   <div class="display-options"><label><input type="checkbox" bind:checked={numbers} /> Panelių numeracija</label><label><input type="checkbox" bind:checked={dimensions} /> Matmenys</label><span>{screen.mixed?'1 langelis = '+f(screen.panel.widthM)+' × '+f(screen.panel.heightM)+' m':'1 panelė = 1 tinklelio langelis'}</span></div>
   <section class="project-summary">
    <div class="section-heading">VISO PROJEKTO SUVESTINĖ <span>{project.screens.length} ekran.</span></div>
    <div class="summary-grid">
     <div><small>Panelės</small><strong>{f(totals.n,0)} <em>vnt.</em></strong></div>
     <div><small>LED plotas</small><strong>{f(totals.area)} <em>m²</em></strong></div>
     <div><small>Panelių svoris{totals.missingWeight?' · nepilnas':''}</small><strong>{f(totals.weight,1)} <em>kg</em></strong></div>
     <div><small>Galia pagal katalogą{totals.missingPower?' · nepilna':''}</small><strong>{f(totals.power/1000)} <em>kW</em></strong></div>
    </div>
    <ConnectionSummary screens={project.screens} {powerPlans} moving={!!drag}/>
    <RiggingSummary {project}/>
   </section>
   {/if}
   {/if}
  </main>
  <aside class="inspector">
   <div class="section-heading">EKRANO PARAMETRAI <span class="live">● GYVAI</span></div>
   {#if screen&&result}
   <div class="resolution-card"><span>REZOLIUCIJA</span><strong>{result.pxW} <b>×</b> {result.pxH}</strong><small>{f(result.pixels,0)} aktyvių pikselių</small></div>
   <dl class="spec-list"><div><dt>Panelių kiekis</dt><dd>{result.n} <small>vnt.</small></dd></div>{#if screen.mixed}{#each actualModels as item}<div><dt>{f(item.panel.widthM)} × {f(item.panel.heightM)} m panelės</dt><dd>{item.count} <small>vnt.</small></dd></div>{/each}{/if}<div><dt>Aktyvus LED plotas</dt><dd>{f(result.area)} <small>m²</small></dd></div><div><dt>Panelių svoris</dt><dd>{result.weight===null?'Nenurodyta':f(result.weight,1)} {#if result.weight!==null}<small>kg</small>{/if}</dd></div><div><dt>Galia pagal katalogą</dt><dd>{result.power===null?'Nenurodyta':f(result.power/1000)} {#if result.power!==null}<small>kW</small>{/if}</dd></div><div><dt>Aktyvios formos gabaritai</dt><dd>{f(result.width)} × {f(result.height)} <small>m</small></dd></div></dl>
   <div class="section-heading space-top">PANELĖS SPECIFIKACIJA</div>
   {#if panelSpecs}<div class="panel-profile">
    {#if screen.mixed}<div class="segmented spec-tabs" role="group" aria-label="Panelės specifikacijos pasirinkimas">
     <button class:chosen={specSize==='small'} aria-pressed={specSize==='small'} on:click={()=>specSize='small'}>{f(screen.panel.widthM)} m</button>
     <button class:chosen={specSize==='large'} aria-pressed={specSize==='large'} on:click={()=>specSize='large'}>{f(screen.mixed.large.widthM)} m</button>
    </div>{/if}
    <div class="panel-illustration"><div><span>▦</span></div><small>{f(panelSpecs.widthM*1000,0)} × {f(panelSpecs.heightM*1000,0)} mm</small></div><h2>{panelSpecs.name}</h2><p>{panelSpecs.resX} × {panelSpecs.resY} px / panelė</p><PanelSpecs panel={panelSpecs} />
   </div>{/if}

   {/if}
  </aside>
 </div>
</div>
{#if message}<div class="toast" role="status">{message}{#if project===clearedProject&&undoStack.length}<button class="undo-clear" on:click={()=>{undo();message='';}}>Atšaukti išvalymą</button>{:else if project===mergedRiserProject&&undoStack.length}<button class="undo-clear" on:click={()=>{undo();message='';}}>Atšaukti sujungimą</button>{/if}<button aria-label="Uždaryti pranešimą" on:click={()=>message=''}>×</button></div>{/if}
<ReportExportDialog bind:this={reportDialog} {project} catalog={depthCatalog} {download} onexport={exportPDF} onfront={exportFront}
 {drawingViews} {planImport} {fohView} onprepare={()=>drawingsVisited=true}/>
{#if showCatalog}
 <div class="modal-backdrop"><div class="catalog-modal" use:focusModal role="dialog" aria-modal="true" aria-label="Panelių katalogas" tabindex="-1"><div class="modal-header"><div><span class="eyebrow">ĮRANGOS BIBLIOTEKA</span><h2>Panelių katalogas <small>{catalog.length} modelių</small></h2></div><button aria-label="Uždaryti katalogą" on:click={()=>{showCatalog=false;}}>×</button></div><div class="catalog-tools"><input aria-label="Ieškoti panelių" placeholder="Ieškoti pagal modelį…" bind:value={query}/>{#if data.user.role==='admin'}<a class="button secondary" href="/admin">Administravimas</a>{/if}</div>
 <div class="catalog-grid">{#each filtered as p}<article class="catalog-card"><span class="mini-panel">▦</span><h3>{p.name}</h3><p>{f(p.widthM*1000,0)} × {f(p.heightM*1000,0)}{p.depthM?` × ${f(p.depthM*1000)}`:''} mm · {p.resX} × {p.resY} px</p><div class="catalog-metrics"><span>{p.weightKg===null?'—':`${f(p.weightKg)} kg`}</span><span>{p.power===null?'—':`${f(p.power)} W`}</span></div><div class="form-actions"><button class="primary" on:click={()=>add(p)}>＋ Ekranas</button></div></article>{/each}{#if !filtered.length}<p>Modelių nerasta.</p>{/if}</div>
 <p class="catalog-footnote">Ekrano specifikacijos išsaugomos projekto JSON faile.</p></div></div>
{/if}
<section class="print-report"><table><thead><tr><th>Ekranas / modelis</th><th>Geometrija</th><th>Rezoliucija</th><th>Panelės</th><th>Plotas</th><th>Svoris</th><th>Galia</th></tr></thead><tbody>{#each project.screens as s}{@const t=stats(s)}{@const geo=geometry({...s,panel:resolvePanelDepth(s.panel,depthCatalog)})}<tr><td>{s.name}{#if s.mixed}{#each cabinetCounts(s) as item}<br/>{item.panel.name} · {item.count} vnt.{/each}{:else}<br/>{s.panel.name}{/if}</td><td>{f(geo.angle)}° / jungtis<br/>{f(geo.width)} × {f(geo.depth)} m (plotis × gylis)<br/>R: {geo.radius===null?'∞':`${f(geo.radius)} m`}</td><td>{t.pxW} × {t.pxH}</td><td>{t.n}</td><td>{f(t.area)} m²</td><td>{t.weight===null?'—':`${f(t.weight)} kg`}</td><td>{t.power===null?'—':`${f(t.power/1000)} kW`}</td></tr>{/each}</tbody></table><p>Iš viso: {totals.n} panelių · {f(totals.area)} m² · {f(totals.weight)} kg{totals.missingWeight?' (nepilna suma)':''} · {f(totals.power/1000)} kW{totals.missingPower?' (nepilna suma)':''}</p><p>Galia ir panelių svoris pagal projekto katalogą. Konstrukcijų svoris neįtrauktas. Duomenis reikia patikrinti.</p>{#if !pageMarginFooter}<p class="print-export-mark">{projectCopyright}</p>{/if}</section>

<style>
 .catalog-notice{margin:0;padding:8px 20px;background:#302a1d;color:#f8df9c;font-size:13px}
 .update-notice{display:flex;align-items:center;justify-content:center;gap:12px;background:#163331;color:#a6f2e7}
 .update-notice button{padding:6px 12px;border-color:#457870}
 @media print{.catalog-notice,.transport-screens{display:none}}
 .project-fields{display:grid;grid-template-columns:minmax(6rem,25rem) minmax(5.6rem,8rem);gap:10px}
 @media(max-width:940px){
  .topbar{flex-wrap:wrap;height:auto;padding-block:12px}
  .header-actions{width:100%;flex-wrap:wrap;justify-content:flex-end}
 }
 @media(max-width:760px){
  .project-title{min-width:min(100%,13rem)}
  .project-fields{grid-template-columns:minmax(0,1fr) 5.6rem}
 }
 .ratio-suggestion{margin-top:14px;padding:12px;border:1px solid #354352;border-radius:8px;background:#1d2b33}
 .ratio-heading{display:flex;justify-content:space-between;gap:8px;align-items:center}.ratio-heading strong{color:#66ddc8;font-size:16px}.ratio-heading span{font-size:10px;color:#9eb0c1}
 .ratio-suggestion p{font-size:11px;line-height:1.6;margin:8px 0 10px}.ratio-suggestion p span{display:block;color:#a0afbc}.ratio-suggestion small{display:block;color:#8f9eae;font-size:10px;line-height:1.5;margin-top:9px}
 .remove-screen,.clear-screens{margin-top:8px;color:#f0aaa7}
 .toast .undo-clear{font-size:inherit;color:inherit;text-decoration:underline;white-space:nowrap}
 @media print{
  @page{
   @top-left{content:var(--led-print-date-version);font:8pt Arial,sans-serif;color:#44535d}
   @bottom-left{content:var(--led-print-mark);font:8pt Arial,sans-serif;color:#44535d}
  }
  @page :first{@top-left{content:none}}
 }
 .empty-project{min-height:240px;display:grid;align-content:center;justify-items:center;gap:14px;padding:20px}
 .empty-project p{margin:0;color:#afbdcc}
 .empty-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
 .workspace.without-screens:not(.beta-workspace){grid-template-columns:clamp(220px,19%,290px) minmax(0,1fr)}
 .without-screens>.inspector{display:none}
 .editor-heading{flex-wrap:wrap;gap:12px}
 .workspace-tabs{display:flex;width:100%;justify-content:space-between;flex-wrap:wrap;gap:12px}
 .workspace-tabs .segmented{flex-wrap:wrap}
 .transport-screens{margin-bottom:1rem}
 .transport-screens .section-heading{justify-content:flex-start;gap:8px;margin-bottom:8px}
 .workspace.beta-workspace{grid-template-columns:minmax(0,1fr)}
 .beta-workspace>.sidebar,.beta-workspace>.inspector{display:none}
 .canvas-toolbar,.canvas-exports{flex-wrap:wrap;gap:8px}
 .mixed-settings{display:grid;gap:8px;margin:10px 0}
 .mixed-settings label{display:flex;align-items:center;gap:7px;font-size:12px;color:#c7d8e1}
 .mixed-settings input{accent-color:var(--accent)}
 .mixed-settings button{font-size:11px;padding:7px 9px}
 .tool-group button.size-tool{width:auto;font-size:11px;padding:3px 8px}
 .spec-tabs{margin-bottom:14px}
 .project-summary>.summary-grid>div{display:flex;flex-direction:column;justify-content:space-between;font-variant-numeric:tabular-nums}
</style>
