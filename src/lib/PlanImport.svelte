<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import {drawAnnotations,type DrawingAnnotations} from './plan-annotations';
 import DrawingViewport from './DrawingViewport.svelte';
 import {centerSnap,snapLabels,snapRadiusPx,type AxisSegment,type SnapKind} from './plan-snap';
 import {imageBeamReader} from './raster-beam-snap';
 import {isMeasurementUndo,rememberMeasurement} from './measurement-undo';
 import VwxDrawingView from './VwxDrawing.svelte';
 import type {VwxDrawing} from './drawing-project';
 import {initialVwxView,visibleVwxScene,type VwxViewSettings} from './vwx-view';
 import {annotatedImageSheet,composeDrawingSheets,rasterizeRigPlan,type DrawingSheet} from './drawing-sheets';
 import {drawingFields as exportFields,screenFieldValues,withAssignedScreens,exportScreenTable} from './vwx-drawing-export';
 import {drawVwxFront} from './vwx-front-export';
 import {solidFaceOf,type VwxScene} from './vwx-types';
 import type {VwxReadOptions} from './vwx-scene';
 import ModelViewBar from './ModelViewBar.svelte';
 import {imageScreenFocus} from './drawing-focus';
 import RigOverlay from './RigOverlay.svelte';
 import RigControls from './RigControls.svelte';
 import {detectRigSymbols} from './rig-symbols';
 import {rigDimensionLayout,drawRigDimensions} from './rig-dimensions';
 import {onDestroy,onMount,tick} from 'svelte';
 import {arenaExample,arenaHash,regions,screenRegions,type ScreenRegion,type Candidate,type Mark} from './plan-recognition';
 import {detectFrontScale} from './front-dimensions';
 import {detectPlanScale} from './plan-scale';
 import {emptyDrawings,upgradeVwxDrawing,removedFromRegion,onRigAxis,visibleRigMarks,type RigAxis,type RigColors,type DrawingProject,type DrawingPoint as Point,type DrawingSource,type DrawingRow as Row,type DrawingField,type DrawingInputSource} from './drawing-project';
 import {decodeDrawingImage,imageHash,readDrawingImage,storeDrawingImages,prepareVwxScene,previousVwxDrawing,retireDrawingImages} from './drawing-files';
 import type {Screen,Panel} from './project';
 import {withMountSource} from './drawing-mount';
 import {makeScreen,stats} from './project';
 import {cabinetCounts,compatiblePair,enableMixed} from './mixed-panels';
 import {withDrawingSupportCount} from './vwx-rig-assignments';
 export let screens:Screen[],catalog:Panel[],apply:(items:Screen[],action:'create'|'mounting',drawings:DrawingProject,images:Partial<Record<'front'|'plan',HTMLImageElement>>,merged?:Map<string,string>)=>void;
 export let selectedScreen:Screen|undefined=undefined;
 export let pointRequest:{hash:string;screenId:string}|undefined=undefined;
 export let revision:string|undefined=undefined;
 export let initial:DrawingProject|undefined;
 export let onstart:()=>void;
 export let onrigging:()=>void;
 export let onchange:(drawings:DrawingProject,replacedModels?:ReadonlyMap<string,string>)=>void;
 export let onclear:()=>void;
 export let clearDisabled=false;
 export let busy=false;
 export let visible=true;
 const draft={...emptyDrawings(),...structuredClone(initial)};
 type Picture=DrawingSource & {url:string;img:HTMLImageElement};
 const rulerCache=new WeakMap<HTMLImageElement,ReturnType<typeof detectPlanScale>>();
 const symbolsCache=new WeakMap<HTMLImageElement,ReturnType<typeof detectRigSymbols>>();
 let models:VwxDrawing[]=draft.vwxModels??[],activeVwx=draft.activeVwx??models[0]?.hash;
 let cancelVwx:(()=>void)|undefined;
 $: currentModel=models.find(model=>model.hash===activeVwx);
 let modelView:VwxDrawingView;
 let filePicker:HTMLInputElement;
 let screenPanel:HTMLDetailsElement;
 export function chooseFiles(){if(!busy)filePicker.click();}
 async function openScreens(){
  if(showModel){
   if(!modelView?.openScreens())status='Ekranų šiame VWX modelyje neatpažinta. Ekraną galima pridėti iš panelių katalogo.';
   return;
  }
  infoOpen=true;
  await tick();
  screenPanel?.scrollIntoView({block:'start'});
  screenPanel?.querySelector('summary')?.focus({preventScroll:true});
 }
 let loadedModel:{hash:string;scene:VwxScene}|undefined;
 let exportPlanSource:DrawingInputSource=draft.exportPlanSource??'vwx';
 let workspaceSource:DrawingInputSource=draft.workspaceSource??exportPlanSource;
 $: showModel=!!currentModel&&(!files.length||workspaceSource==='vwx');
 function selectWorkspace(source:DrawingInputSource){
  workspaceSource=source;
  exportPlanSource=source;
 }
 $: exportScene=loadedModel&&loadedModel.hash===currentModel?.hash
  ?visibleVwxScene(loadedModel.scene,currentModel.settings??initialVwxView(loadedModel.scene),true):undefined;
 $: nativePlan=!!currentModel&&(!plan||exportPlanSource==='vwx');
 $: canExportPlan=nativePlan?!!exportScene:!!plan;
 $: canExportFront=!!front||!!exportScene?.panels.length;
 function saveVwxSettings(settings:VwxViewSettings){
  models=models.map(model=>model.hash===activeVwx?{...model,settings}:model);
 }
 let sources=draft.files,frontHash=draft.front,planHash=draft.plan;
 let files:Picture[]=[], plan:Picture|undefined, front:Picture|undefined;
 $: front=files.find(file=>file.hash===frontHash);
 $: plan=files.find(file=>file.hash===planHash);
 let rows=draft.rows,marks=draft.marks,active=draft.active,status='',deleteMode=false;
 let rigAxes:RigAxis[]=draft.rigAxes??[],rigColors:RigColors=draft.rigColors??{blue:true,red:true};
 let activeAxisId=rigAxes[0]?.id??'';
 type RigTool='idle'|'place'|'lane'|'points';
 let rigTool:RigTool='idle';
 let newOrientation:RigAxis['orientation']|undefined;
 let resumeDatum=false;
 $: activeAxis=rigAxes.find(a=>a.id===activeAxisId);
 $: symbolCounts={blue:marks.filter(m=>m.symbol==='blue').length,red:marks.filter(m=>m.symbol==='red').length};
 $: visibleMarks=visibleRigMarks(marks,rigColors);
 $: markNumbers=new Map(marks.map((m,i)=>[m,i+1]));
 $: axisLayouts=plan?rigAxes.map(axis=>rigDimensionLayout(plan!.img.naturalWidth,plan!.img.naturalHeight,scale,visibleMarks.filter(p=>onRigAxis(axis,p)),axis)):[];
 let pins=draft.pins,mode=draft.mode;
 let reference=draft.reference,chain=draft.chain,known=draft.known,scale=draft.scale;
 $: focusScreen=overview?undefined:selectedScreen;
 let savedActive=draft.active,lastLinkedRow='';
 $: linkedRow=visible&&focusScreen?rows.find(row=>row.target===focusScreen.id)?.id??'':'';
 $: if(lastLinkedRow!==linkedRow){
  lastLinkedRow=linkedRow;
  active=linkedRow||savedActive;
 }
 function selectRow(id:string){active=id;savedActive=id;}
 $: frontFocus=front&&focusScreen?imageScreenFocus(focusScreen.id,rows,pins[front.hash],front.hash):null;
 $: planFocus=plan&&focusScreen?imageScreenFocus(focusScreen.id,rows,undefined,plan.hash,visibleMarks):null;
 $: ruler=plan?findRuler(plan):undefined;
 $: scaleMatchesRuler=!!(plan&&ruler&&Math.abs(scale*distance(ruler.start,ruler.end,plan)-ruler.metres)<1e-6);
 let completed=draft.completed;
 type MeasurementEdit=
  | {kind:'point';point:Point;chain:Point[];completed:Point[][]}
  | {kind:'scale';reference:Point[];known:typeof known;scale:number;resumeDatum:boolean}
  | {kind:'axis';axes:RigAxis[];activeId:string;tool:RigTool;orientation:RigAxis['orientation']|undefined};
 let measurementHistory:MeasurementEdit[]=[];
 let planEditor:HTMLDivElement;
 let lastInteractionInPlan=false;
 $: canUndoMeasurement=!!measurementHistory.length||(mode==='measure'&&(chain.length>0||completed.length>0));
 let disposed=false,lastPublished:string|undefined;
 const replacedModels=new Map<string,string>();
 let pdfChoice:{name:string;count:number;finish:(pages:number[]|null)=>void}|undefined;
 let pageInput='',pageError='',importProgress='';
 let hover:Point|undefined,shiftHeld=false,measureSnap=true;
 let planSurface:HTMLButtonElement,hoverTolerance=0;
 const readBeam=imageBeamReader();
 $: markPixels=plan?visibleMarks.map(m=>({x:m.x*plan!.img.naturalWidth,y:m.y*plan!.img.naturalHeight})):[];
 $: axisPixels=plan?rigAxes.map((a):AxisSegment=>{
  const w=plan!.img.naturalWidth,h=plan!.img.naturalHeight;
  return a.orientation==='vertical'?[{x:a.position*w,y:0},{x:a.position*w,y:h}]
    :[{x:0,y:a.position*h},{x:w,y:a.position*h}];
 }):[];
 $: groups=[...completed,chain];
 $: rowInfo=new Map(rows.map(row=>[row.id,inspectRow(row,screens,catalog)]));
 $: modelPairs=catalog.flatMap(panel=>{
  const pair=compatiblePair(panel,catalog);
  return pair?.small.name===panel.name?[pair]:[];
 });
 $: newCount=rows.filter(row=>row.include&&!row.target).length;
 $: anchor=mode==='measure'?chain[chain.length-1]:mode==='scale'&&reference.length===1?reference[0]:undefined;
 $: hoverTarget=hover&&plan?measurementTarget(hover,anchor,shiftHeld,plan,mode==='measure'&&measureSnap,hoverTolerance,markPixels,axisPixels):undefined;
 $: preview=hoverTarget?.point;
 function groupName(index:number):string{
  let label='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;
  return label;
 }
 function finishMeasurement(){
  if(mode==='datum'&&rigTool!=='idle'){rigTool='idle';newOrientation=undefined;return true;}
  if(mode!=='measure')return false;
  if(chain.length>=2)completed=[...completed,chain];
  if(chain.length===1){
   // Esc discards a lone start point. It should not use the next Undo.
   measurementHistory=measurementHistory.filter(edit=>edit.kind!=='point'||edit.point!==chain[0]);
  }
  if(chain.length)chain=[];
  hover=undefined;
  return true;
 }
 const fmt=(v:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:2}).format(v);
 const metres=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
 let selectedFields=draft.selectedFields,exportFormat=draft.exportFormat;
 let showFront=draft.showFront,showPlan=draft.showPlan,infoOpen=draft.infoOpen,measureOpen=draft.measureOpen;
 let frontExpanded=false,planExpanded=false;
 let lastPointRequest:typeof pointRequest;
 $: if(pointRequest&&pointRequest!==lastPointRequest){
  lastPointRequest=pointRequest;
  openPoints(pointRequest);
 }
 function openPoints(request:{hash:string;screenId:string}){
  if(models.some(model=>model.hash===request.hash)){
   activeVwx=request.hash;
   selectWorkspace('vwx');
  }else if(request.hash===planHash){
   selectWorkspace('image');
   const row=rows.find(r=>r.target===request.screenId&&r.include);
   if(row)selectRow(row.id);
   showPlan=true;mode='mark';deleteMode=false;
  }
 }
 $: if(pointRequest&&plan?.hash===pointRequest.hash&&planEditor&&visible){
  const element=planEditor;
  void tick().then(()=>element.scrollIntoView({block:'start'}));
 }
 let drawing:DrawingProject;
 $: drawing={files:sources,...(models.length?{vwxModels:models,activeVwx,exportPlanSource,workspaceSource}:{}),front:frontHash,plan:planHash,rows,marks,active:savedActive,pins,mode,reference,known,scale,
  ...(rigAxes.length?{rigAxes}:{}),...(symbolCounts.blue||symbolCounts.red?{rigColors}:{}),
  completed,chain,selectedFields,exportFormat,showFront,showPlan,infoOpen,measureOpen};
 $: publish(drawing,busy);
 function publish(next:DrawingProject,loading:boolean){
  if(lastPublished===undefined){lastPublished=JSON.stringify(next);return;}
  if(disposed||loading||(!next.files.length&&!next.vwxModels?.length))return;
  const json=JSON.stringify(next);
  if(json===lastPublished)return;
  lastPublished=json;
  onchange(structuredClone(next),replacedModels);
  replacedModels.clear();
 }
 function screenName(row:Row){
  return row.customName?.trim()||screens.find(s=>s.id===row.target)?.name||row.name;
 }
 function readMetres(text?:string){
  const raw=text?.trim();
  if(!raw)return undefined;
  const value=Number(raw.replace(',','.'));
  return /^(?:\d+|\d*[.,]\d+)$/.test(raw)&&Number.isFinite(value)&&value>0?value:NaN;
 }
 function panelCount(text:string|undefined,count:number|null,panelMetres:number){
  const length=readMetres(text);
  if(length===undefined)return count??0;
  const ratio=length/panelMetres,nearest=Math.round(ratio);
  return nearest>0&&Math.abs(ratio-nearest)<1e-8?nearest:Math.ceil(ratio);
 }
 function inspectRow(row:Row,projectScreens:Screen[],models:Panel[]){
  let screen=projectScreens.find(item=>item.id===row.target);
  let issue='';
  const panel=screen?.panel??models.find(item=>item.name===row.model);
  const pair=row.mixedWidths&&panel?compatiblePair(panel,models):undefined;
  const cols=screen?.cols??(panel?panelCount(row.widthText,row.cols,panel.widthM):row.cols);
  const height=screen?.rows??(panel?panelCount(row.heightText,row.rows,panel.heightM):row.rows);
  if(!screen){
   if(row.target)issue='Pasirinkite projekto ekraną iš naujo.';
   else if(!panel)issue='Pasirinkite panelės modelį.';
   else if(row.mixedWidths&&(!pair||pair.small.name!==panel.name))issue='Pasirinkite suderinamą panelių porą iš katalogo.';
   else if(!cols||!height||![cols,height].every(n=>Number.isInteger(n)&&n>0))issue='Įrašykite plotį ir aukštį metrais arba panelių skaičių.';
   else if(cols>100||height>100||cols*height>5000)issue='Ekranas viršija projekto dydžio ribas.';
   else{
    const removed=removedFromRegion(row.region,cols,height);
    if(removed.length===cols*height)issue='Pasirinkta panelė per didelė šiai formai.';
    else{
     screen={id:row.id,name:row.customName?.trim()||row.name,panel,cols,rows:height,removed,x:0,y:0};
     if(pair)screen=enableMixed(screen,pair);
    }
   }
  }
  if(!screen)return {screen,issue,cols,height,resolution:'',power:'',utp:'',assembled:''};
  const actual=stats(screen);
  const {resolution,power,utp}=screenFieldValues(screen,actual);
  const different=(text:string|undefined,value:number)=>Math.abs((readMetres(text)??value)-value)>1e-8;
  const assembled=different(row.widthText,actual.width)||different(row.heightText,actual.height)
   ?metres.format(actual.width)+' × '+metres.format(actual.height)+' m':'';
  const inventory=screen.mixed?cabinetCounts(screen).map(({panel,count})=>count+' × '+panel.name).join(' · '):'';
  return {screen,issue,cols,height,resolution,power,utp,assembled,inventory,count:actual.n};
 }
 const mixedChoice=(name:string)=>'mixed:'+name;
 function changeRowModel(row:Row,value:string){
  const pair=modelPairs.find(item=>mixedChoice(item.small.name)===value);
  const wasMixed=!!row.mixedWidths,previous=catalog.find(p=>p.name===row.model);
  const model=pair?.small.name??value;
  // Column counts for mixed screens refer to half-metre positions. Keep a
  // user's measured extent when switching between that grid and full panels.
  if(previous&&model!==row.model&&wasMixed!==!!pair&&row.cols&&!row.widthText?.trim()){
   row.widthText=Number((row.cols*previous.widthM).toFixed(4)).toString();
   row.cols=null;
  }
  row.model=model;
  row.mixedWidths=pair?true:undefined;
  rows=rows;
 }
 function catalogueSize(row:Row){
  const screen=screens.find(s=>s.id===row.target);
  if(screen?.removed.length)return stats(screen);
  const panel=screen?.panel??catalog.find(p=>p.name===row.model);
  return {width:(screen?.cols??row.cols??0)*(panel?.widthM??0),height:(screen?.rows??row.rows??0)*(panel?.heightM??0)};
 }
 function screenWidth(r:Row){
  const existing=screens.find(s=>s.id===r.target);
  if(existing?.curvature?.angleDeg||existing?.removed.length)return 0;
  return readMetres(r.widthText)??catalogueSize(r).width;
 }
 function distance(a:Point,b:Point,p:Picture){
  return Math.hypot((a.x-b.x)*p.img.naturalWidth,(a.y-b.y)*p.img.naturalHeight);
 }
 function location(e:MouseEvent):Point{
  const b=(e.currentTarget as HTMLElement).getBoundingClientRect();
  return {x:Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))};
 }
 function pinFront(e:MouseEvent){
  if(!front||e.button>0)return;
  if(!active||pins[front.hash]?.[active])addRow();
  pins={...pins,[front.hash]:{...pins[front.hash],[active]:location(e)}};
 }
 function unpinFront(id:string){
  if(!front)return;
  const next={...pins[front.hash]};
  delete next[id];
  pins={...pins,[front.hash]:next};
 }
 function endpoint(point:Point,from:Point|undefined,lockAxis:boolean,picture:Picture):Point{
  if(!lockAxis||!from)return point;
  const dx=Math.abs(point.x-from.x)*picture.img.naturalWidth;
  const dy=Math.abs(point.y-from.y)*picture.img.naturalHeight;
  return dx>=dy?{x:point.x,y:from.y}:{x:from.x,y:point.y};
 }
 function measurementTarget(raw:Point,from:Point|undefined,lock:boolean,pic:Picture,enabled:boolean,tolerance:number,
  points:Point[],axes:AxisSegment[]):{point:Point;kind?:SnapKind}{
  if(enabled && tolerance>0){
   const w=pic.img.naturalWidth,h=pic.img.naturalHeight;
   const pixels=(p:Point)=>({x:p.x*w,y:p.y*h});
   const origin=lock&&from?pixels(from):undefined,at=pixels(raw);
   let hit=centerSnap(at,tolerance,points,axes,origin);
   if(!hit){
    const beam=readBeam(pic.img,at,tolerance);
    const found=beam&&centerSnap(at,tolerance,[],[beam],origin);
    if(found)hit={...found,kind:'image'};
   }
   if(hit&&hit.point.x>=0&&hit.point.y>=0&&hit.point.x<=w&&hit.point.y<=h)
    return {point:{x:hit.point.x/w,y:hit.point.y/h},kind:hit.kind};
  }
  return {point:endpoint(raw,from,lock,pic)};
 }
 function pointerLocation(event:MouseEvent,mark?:Point){
  const box=planSurface?.getBoundingClientRect();
  if(!box?.width||!box.height||!plan)return {point:mark??location(event),tolerance:0};
  const point=mode==='measure'&&event.detail!==0&&mark
   ?{x:(event.clientX-box.left)/box.width,y:(event.clientY-box.top)/box.height}
   :mark??{x:(event.clientX-box.left)/box.width,y:(event.clientY-box.top)/box.height};
  return {point:{x:Math.min(1,Math.max(0,point.x)),y:Math.min(1,Math.max(0,point.y))},tolerance:snapRadiusPx*plan.img.naturalWidth/box.width};
 }
 function trackPointer(event:PointerEvent,mark?:Point){
  if(mode!=='scale'&&mode!=='measure'||event.pointerType==='touch')return;
  const pos=pointerLocation(event,mode==='measure'?undefined:mark);
  hover=pos.point;hoverTolerance=pos.tolerance;
  shiftHeld=event.shiftKey;
 }
 function updateModifier(event:KeyboardEvent){
  if(event.key==='Shift')shiftHeld=event.shiftKey;
 }
 function trackPlanFocus(event:Event){
  lastInteractionInPlan=event.target instanceof Node&&!!planEditor?.contains(event.target);
 }
 function planKeydown(event:KeyboardEvent){
  updateModifier(event);
  if(!visible||showModel||frontExpanded||busy||mode==='mark'||!canUndoMeasurement||!isMeasurementUndo(event))return;
  // Safari and dynamically disabled controls may return focus to the page body.
  const pageFocus=event.target===document.body&&lastInteractionInPlan;
  if(!pageFocus&&(!(event.target instanceof Node)||!planEditor?.contains(event.target)))return;
  event.preventDefault();
  undoMeasurement();
 }
 function rememberScale(){
  measurementHistory=rememberMeasurement(measurementHistory,{kind:'scale',reference,known,scale,resumeDatum});
 }
 function rememberAxis(){
  measurementHistory=rememberMeasurement(measurementHistory,{kind:'axis',axes:rigAxes,activeId:activeAxisId,tool:rigTool,orientation:newOrientation});
 }
 function undoMeasurement(){
  const edit=measurementHistory.at(-1);
  hover=undefined;
  if(!edit){
   // Saved drawings can already contain chains when this editing session begins.
   if(mode==='measure'){
    if(chain.length)chain=chain.slice(0,-1);
    else if(completed.length){
     chain=completed[completed.length-1].slice(0,-1);
     completed=completed.slice(0,-1);
    }
   }
   return;
  }
  measurementHistory=measurementHistory.slice(0,-1);
  if(edit.kind==='point'){
   completed=edit.completed;chain=edit.chain;mode='measure';
  }else if(edit.kind==='scale'){
   reference=edit.reference;known=edit.known;scale=edit.scale;resumeDatum=edit.resumeDatum;mode='scale';
  }else{
   const markKeys=new Set(marks.map(mark=>mark.x+','+mark.y));
   rigAxes=edit.axes.map(axis=>axis.excluded?.length?{...axis,excluded:axis.excluded.filter(p=>markKeys.has(p.x+','+p.y))}:axis);
   activeAxisId=edit.activeId;rigTool=edit.tool;newOrientation=edit.orientation;mode='datum';
  }
 }
 function pick(raw:Point,lockAxis:boolean,tolerance:number){
  if(!plan||mode==='mark')return;
  const p=measurementTarget(raw,anchor,lockAxis,plan,mode==='measure'&&measureSnap,tolerance,markPixels,axisPixels).point;
  hover=undefined;
  if(anchor&&distance(anchor,p,plan)<1)return;
  if(mode==='scale'){
   rememberScale();
   reference=reference.length===1?[reference[0],p]:[p];
  }else{
   const point={x:p.x,y:p.y};
   measurementHistory=rememberMeasurement(measurementHistory,{kind:'point',point,chain,completed});
   chain=[...chain,point];
  }
 }
 function selectRigTool(tool:typeof rigTool){
  newOrientation=undefined;rigTool=tool;mode='datum';
 }
 function createAxis(orientation:RigAxis['orientation']){
  selectRigTool('place');newOrientation=orientation;
 }
 function selectAxis(id:string){
  activeAxisId=id;selectRigTool('idle');
 }
 function changeAxis(patch:Partial<RigAxis>){
  if(!activeAxis||Object.entries(patch).every(([key,value])=>activeAxis?.[key as keyof RigAxis]===value))return;
  rememberAxis();
  rigAxes=rigAxes.map(axis=>axis.id===activeAxisId?{...axis,...patch}:axis);
 }
 function removeAxis(){
  if(!activeAxis)return;
  rememberAxis();
  rigAxes=rigAxes.filter(axis=>axis.id!==activeAxisId);
  selectAxis(rigAxes.at(-1)?.id??'');
 }
 function setAllAxisPoints(all:boolean){
  if(!activeAxis||visibleMarks.every(mark=>onRigAxis(activeAxis!,mark)===all))return;
  const hidden=(activeAxis.excluded??[]).filter(p=>!visibleMarks.some(m=>m.x===p.x&&m.y===p.y));
  changeAxis({excluded:all?hidden:[...hidden,...visibleMarks.map(({x,y})=>({x,y}))]});
 }
 function pickDatum(p:Point,isMark:boolean){
  if(rigTool==='place'){
   const orientation=newOrientation??activeAxis?.orientation;
   if(!orientation)return;
   const position=orientation==='vertical'?p.x:p.y;
   if(newOrientation){
    rememberAxis();
    activeAxisId=crypto.randomUUID();
    rigAxes=[...rigAxes,{id:activeAxisId,orientation,position}];
   }else changeAxis({position});
   selectRigTool('idle');
  }else if(activeAxis&&rigTool==='lane'){
   changeAxis({lane:activeAxis.orientation==='vertical'?p.y:p.x});selectRigTool('idle');
  }else if(activeAxis&&rigTool==='points'&&isMark){
   const excluded=activeAxis.excluded??[];
   changeAxis({excluded:onRigAxis(activeAxis,p)?[...excluded,{x:p.x,y:p.y}]:excluded.filter(q=>q.x!==p.x||q.y!==p.y)});
  }
 }
 function planClick(p:Point,event:MouseEvent,mark?:Mark){
  if(event.button>0)return;
  if(mode==='datum'){pickDatum(p,!!mark);return;}
  if(mode!=='mark'){const at=pointerLocation(event,mark);pick(at.point,event.shiftKey,at.tolerance);return;}
  if(mark){
   if(deleteMode){
    marks=marks.filter(m=>m!==mark);
    rigAxes=rigAxes.map(a=>a.excluded?.length?{...a,excluded:a.excluded.filter(q=>q.x!==p.x||q.y!==p.y)}:a);
   }else if(active)marks=marks.map(m=>m===mark?{...m,owner:m.owner===active?'':active}:m);
  }else if(!deleteMode)marks=[...marks,{...p,owner:active}];
 }
 function calibrate(){
  if(!plan||reference.length!==2||!known||known<=0||!Number.isFinite(known))return;
  const pixels=distance(reference[0],reference[1],plan);
  if(pixels<1)return;
  rememberScale();
  scale=known/pixels;mode=resumeDatum||rigAxes.length?'datum':'measure';resumeDatum=false;
 }
 function usePlanRuler(pic:Picture|undefined){
  if(!pic||scale||reference.length||known!=null||mode==='scale')return;
  const match=findRuler(pic);
  if(!match)return;
  reference=[match.start,match.end];
  known=match.metres;
  scale=match.metres/distance(match.start,match.end,pic);
  if(mode!=='datum')mode='measure';
 }
 function resetMeasure(){measurementHistory=[];reference=[];completed=[];chain=[];hover=undefined;scale=0;known=undefined;mode='mark';deleteMode=false;rigAxes=[];activeAxisId='';rigTool='idle';newOrientation=undefined;resumeDatum=false;}
 // The front view and the rigging plan can have different scales.
 type FrontAnalysis={regions:ScreenRegion[];width:number;height:number;metresPerPixel?:number};
 const frontCache=new WeakMap<HTMLImageElement,FrontAnalysis>();
 function frontAnalysis(pic:Picture):FrontAnalysis{
  const cached=frontCache.get(pic.img);
  if(cached)return cached;
  const {data,width,height}=picturePixels(pic,2048);
  const detected=screenRegions(data,width,height).sort((a,b)=>a.x-b.x);
  const analysis={regions:detected,width,height,metresPerPixel:detected.length?detectFrontScale(data,width,height,detected):undefined};
  frontCache.set(pic.img,analysis);
  return analysis;
 }
 function frontSize(pixels:number,metresPerPixel:number){
  const length=pixels*metresPerPixel;
  // A raster boundary can sit between pixels. Snap familiar dimensions only
  // within the measurement tolerance before converting to whole cabinets.
  const tolerance=Math.min(0.09,2*metresPerPixel+length*0.005);
  for(const step of [0.5,0.1]){
   const rounded=Math.round(length/step)*step;
   if(rounded>0&&Math.abs(length-rounded)<=tolerance)return Number(rounded.toFixed(2)).toString();
  }
  return Number(length.toFixed(2)).toString();
 }
 function measuredSize(region:ScreenRegion,analysis:FrontAnalysis,scale:number){
  const b=region.bounds;
  return {widthText:frontSize((b.right-b.left)*analysis.width,scale),heightText:frontSize((b.bottom-b.top)*analysis.height,scale)};
 }
 function applyFrontWidth(row:Row){
  const knownWidth=readMetres(row.widthText)??catalogueSize(row).width;
  if(!front||!row.region||row.regionSource!==front.hash||!Number.isFinite(knownWidth)||knownWidth<=0)return;
  const analysis=frontAnalysis(front),b=row.region.bounds;
  const scale=knownWidth/((b.right-b.left)*analysis.width);
  rows=rows.map(r=>{
   if(r.regionSource!==front!.hash||!r.region||r.target)return r;
   const size=measuredSize(r.region,analysis,scale);
   return {...r,...size,widthText:r.id===row.id?(row.widthText||knownWidth.toString()):size.widthText,cols:null,rows:null};
  });
  status='Ekranų matmenys apskaičiuoti pagal pasirinktą plotį.';
 }
 function shapeLabel(region:ScreenRegion){
  const bands=region.bands;
  if(!bands?.length)return 'Stačiakampis';
  if(bands.length===3){
   const [upper,middle,lower]=bands;
   if(middle.left<Math.min(upper.left,lower.left)&&middle.right>Math.max(upper.right,lower.right)
     &&Math.abs(upper.left-lower.left)<0.03&&Math.abs(upper.right-lower.right)<0.03)return 'Kryžiaus formos';
  }
  return 'Netaisyklinga forma';
 }
 function recognizeFront(pic:Picture,arena:boolean){
  const analysis=frontAnalysis(pic),detected=analysis.regions;
  if(!detected.length)return;
  const oldPins=pins[pic.hash]??{},nextPins={...oldPins},nextRows=[...rows];
  let arenaIds:string[]|undefined;
  if(arena){
   // Exact associations for the existing, previously annotated arena project.
   if(detected.length!==6&&detected.length!==8)return;
   const middle=detected.slice(detected.length/2-1,detected.length/2+1);
   const centers=middle[0].y<middle[1].y?['1','0']:['0','1'];
   arenaIds=detected.length===8?['6','4','2',...centers,'3','5','7']:['4','2',...centers,'3','5'];
  }
  const used=new Set<string>();
  const distinctTrio=detected.length===3&&detected[0].bounds.right<=detected[1].bounds.left&&detected[1].bounds.right<=detected[2].bounds.left;
  for(const [index,region] of detected.entries()){
   const b=region.bounds;
   let row=arenaIds?rows.find(r=>r.id===arenaIds[index]):rows.find(r=>{
    const pt=oldPins[r.id];
    return !used.has(r.id)&&pt&&pt.x>=b.left&&pt.x<=b.right&&pt.y>=b.top&&pt.y<=b.bottom;
   });
   // Retain the row when a label was moved away from its recognized region.
   if(!row&&!arenaIds)row=rows.find(r=>!used.has(r.id)&&r.regionSource===pic.hash
    &&r.region?.bounds.left===b.left&&r.region.bounds.top===b.top);
   if(!row&&!arenaIds)row=rows.find(r=>!used.has(r.id)&&!oldPins[r.id]&&!r.region);
   if(!row){
    const name=distinctTrio?['Kairysis ekranas','Centrinis ekranas','Dešinysis ekranas'][index]:'Ekranas '+(nextRows.length+1);
    row=asRow({id:crypto.randomUUID(),name});nextRows.push(row);
   }
   const id=row.id;used.add(id);
   const size=analysis.metresPerPixel?measuredSize(region,analysis,analysis.metresPerPixel):undefined;
   nextRows[nextRows.findIndex(r=>r.id===id)]={...row,region,regionSource:pic.hash,
    widthText:row.widthText||(row.cols||row.target?undefined:size?.widthText),
    heightText:row.heightText||(row.rows||row.target?undefined:size?.heightText)};
   nextPins[row.id]=oldPins[row.id]??{x:region.x,y:region.y};
  }
  rows=nextRows;
  pins={...pins,[pic.hash]:nextPins};
  if(!active)selectRow(rows[0]?.id??'');
 }
 function changeFront(hash:string){
  frontHash=hash;
  const pic=files.find(f=>f.hash===hash);
  if(pic&&(pins[hash]||plan?.hash===arenaHash||rows.every(r=>!r.region||r.regionSource===hash))){
   recognizeFront(pic,plan?.hash===arenaHash&&rows.some(r=>r.id==='0'));
  }
 }
 const asRow=(item:Candidate):Row=>({...item,target:'',model:'',cols:null,rows:null,include:true});
 onMount(()=>{if(sources.length)void restorePictures();});
 onDestroy(()=>{disposed=true;cancelVwx?.();pdfChoice?.finish(null);files.forEach(f=>URL.revokeObjectURL(f.url));});
 async function restorePictures(){
  busy=true;
  const missing:string[]=[];
  try{
   for(const source of sources){
    if(disposed)return;
    try{
     const picture=await decodeDrawingImage(source,await readDrawingImage(source));
     if(disposed){URL.revokeObjectURL(picture.url);return;}
     files=[...files,picture];
    }catch{missing.push(source.name);}
   }
   usePlanRuler(files.find(f=>f.hash===planHash));
   if(missing.length)status='Žymėjimai išsaugoti. Įkelkite šiuos originalius vaizdus dar kartą: '+missing.join(', ')+'.';
  }finally{if(!disposed)busy=false;}
 }
 function choosePdfPages(name:string,count:number){
  pageInput='1';pageError='';
  return new Promise<number[]|null>(resolve=>{
   pdfChoice={name,count,finish:pages=>{pdfChoice=undefined;resolve(pages);}};
  });
 }
 function submitPdfPages(){
  if(!pdfChoice)return;
  const pages=new Set<number>();
  for(const item of pageInput.split(',')){
   const range=/^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(item);
   const first=Number(range?.[1]),last=Number(range?.[2]??first);
   if(!range||first<1||last<first||last>pdfChoice.count){
    pageError='Įrašykite puslapių numerius nuo 1 iki '+pdfChoice.count+', pvz., 1 arba 1–2.';
    return;
   }
   for(let page=first;page<=last;page++)pages.add(page);
  }
  pdfChoice.finish([...pages]);
 }
 function parseVwx(file:File,options:VwxReadOptions={}){
  return new Promise<VwxScene>((resolve,reject)=>{
   const worker=new Worker(new URL('./vwx.worker.ts',import.meta.url),{type:'module'});
   const done=()=>{worker.terminate();cancelVwx=undefined;};
   cancelVwx=()=>{done();reject(new DOMException('VWX įkėlimas atšauktas.','AbortError'));};
   worker.onerror=()=>{done();reject(new Error('Nepavyko perskaityti VWX failo.'));};
   worker.onmessage=({data})=>{
    if(data.type==='progress'){importProgress=(options.readSolidFaces!==false?'Skaitomas':'Tikrinamas ankstesnis modelis')+' „'+file.name+'“ · '+Math.round(data.percent)+' %';return;}
    done();
    if(data.type==='done')resolve(data.scene);
    else reject(new Error(data.message||'Nepavyko perskaityti VWX modelio.'));
   };
   worker.postMessage({file,options});
  });
 }
 async function loadVwx(file:File){
  const scene=await parseVwx(file);
  if(disposed)return;
  importProgress='Išsaugoma „'+file.name+'“ geometrija…';
  const {source,blob}=await prepareVwxScene(scene);
  if(disposed)return;
  const previous=await previousVwxDrawing(models,source,scene,
   ...(scene.ledAccessories||scene.objects.some(o=>o.trussModel)?[async()=>{
    const {ledAccessories,...old}=scene;
    return {...old,objects:old.objects.map(({trussModel,...o})=>o)};
   }]:[]),
   ...(scene.panels.some(solidFaceOf)?[()=>parseVwx(file,{readMountingRecords:false,readSolidFaces:false})]:[]),
   ()=>parseVwx(file,{readMountingRecords:false,readPositionTrusses:false,readSolidFaces:false}),
   ()=>parseVwx(file,{readMountingRecords:false,readRoofRecords:false,readRigRecords:false,readPositionTrusses:false,readSolidFaces:false}),
   ()=>parseVwx(file,{readMountingRecords:false,readRoofRecords:false,readRigRecords:false,readPanelRecords:false,readPositionTrusses:false,readSolidFaces:false}));
  const positionParts=previous?scene.objects.filter(o=>o.rigPositionId):[];
  return {source,previous,blob,positionParts};
 }
 async function load(input:HTMLInputElement){
  const batch=Array.from(input.files??[]);input.value='';
  if(!batch.length||busy)return;
  onstart();
  busy=true;status='';
  const oldFront=frontHash,oldPlan=planHash;
  const images:{hash:string;blob:Blob}[]=[],staged:Picture[]=[],newModels:{source:DrawingSource;previous?:VwxDrawing;positionParts:VwxScene['objects']}[]=[];
  async function stage(name:string,blob:Blob){
   const hash=await imageHash(blob);
   if(disposed||files.some(p=>p.hash===hash)||staged.some(p=>p.hash===hash))return;
   const source=sources.find(s=>s.hash===hash)??{hash,name};
   staged.push(await decodeDrawingImage(source,blob));images.push({hash,blob});
  }
  try{
   for(const f of batch){
    if(disposed)return;
    if(/\.vwxw?$/i.test(f.name)){
     importProgress='Atidaromas „'+f.name+'“…';
     const model=await loadVwx(f);
     if(model){
      images.push({hash:model.source.hash,blob:model.blob});
      newModels.push({source:model.source,previous:model.previous,positionParts:model.positionParts});
     }
     continue;
    }
    if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
     importProgress='Atidaromas PDF „'+f.name+'“…';
     const {openDrawingPdf}=await import('./drawing-pdf');
     const pdf=await openDrawingPdf(f);
     try{
      if(disposed)return;
      const pages=pdf.pageCount===1?[1]:await choosePdfPages(f.name,pdf.pageCount);
      if(!pages)return;
      const base=f.name.replace(/\.pdf$/i,'');
      for(const page of pages){
       if(disposed)return;
       importProgress='Ruošiamas brėžinys „'+f.name+'“ · '+page+' / '+pdf.pageCount+' psl.';
       const name=base+(pdf.pageCount>1?' – '+page+' psl':'')+'.png';
       await stage(name,await pdf.renderPage(page));
      }
     }finally{await pdf.destroy();}
     continue;
    }
    const ext=/\.(jpe?g|png|webp)$/i.exec(f.name)?.[1].toLowerCase();
    if(!ext)throw Error('Pasirinkite VWX, VWXW, PDF, JPG, PNG arba WebP failą.');
    await stage(f.name,f.slice(0,f.size,'image/'+(ext==='jpg'?'jpeg':ext)));
   }
   if(disposed)return;
   await storeDrawingImages(images);
   if(disposed)return;
   if(newModels.length||staged.length)selectWorkspace(newModels.length?'vwx':'image');
   if(newModels.length){
    const byHash=new Map(models.map(model=>[model.hash,model]));
    for(const {source,previous,positionParts} of newModels){
     if(byHash.has(source.hash))continue;
     if(previous){
      // The plan can be edited while the next file in this batch is being read.
      const latest=byHash.get(previous.hash)??previous;
      byHash.delete(previous.hash);
      byHash.set(source.hash,upgradeVwxDrawing(latest,source,positionParts));
      replacedModels.set(previous.hash,source.hash);
      retireDrawingImages([previous]);
     }else byHash.set(source.hash,source);
    }
    models=[...byHash.values()];activeVwx=newModels[newModels.length-1].source.hash;
   }
   if(!staged.length)return;
   if(disposed)return;
   sources=[...sources,...staged.filter(p=>!sources.some(s=>s.hash===p.hash)).map(({hash,name})=>({hash,name}))];
   files=[...files,...staged];staged.length=0;
   assignPictureViews();
   await tick();
   if(disposed)return;
   status='';
   if(!oldPlan&&plan){
    if(!rows.length)scan();
    else{
     const draft=plan.hash===arenaHash?arenaExample():null;
     marks=draft?draft.marks.map(p=>({...p,owner:''})):recognizeMarks(plan);
     status='Pasirinkite ekraną ir priskirkite jam plano taškus.';
    }
   }
   if(!oldFront&&front&&front.hash!==plan?.hash&&!pins[front.hash])recognizeFront(front,plan?.hash===arenaHash&&rows.some(r=>r.id==='0'));
   usePlanRuler(plan);
  }catch(e){status=e instanceof Error?e.message:String(e);}
  finally{staged.forEach(p=>URL.revokeObjectURL(p.url));if(!disposed){importProgress='';busy=false;}}
 }
 function assignPictureViews(){
  const frontName=/front|priek|\bfar\b/i,topName=/top|plan|virš|rigging|kabinimo/i;
  const topCandidates=files.filter(p=>p.hash!==frontHash&&!frontName.test(p.name));
  const top=planHash||topCandidates.find(p=>topName.test(p.name))?.hash||topCandidates.find(p=>findRuler(p))?.hash||topCandidates.find(p=>{
   const groups=findSymbols(p);
   return groups.blue.length>=2||groups.red.length>=2;
  })?.hash;
  if(!frontHash){
   const candidates=files.filter(p=>p.hash!==top&&(frontName.test(p.name)||!topName.test(p.name)));
   frontHash=(candidates.find(p=>/far/i.test(p.name))??candidates.find(p=>frontName.test(p.name))??candidates.find(p=>!findRuler(p)))?.hash??'';
  }
  if(!planHash)planHash=top??files.find(p=>p.hash!==frontHash)?.hash??'';
 }
 function picturePixels(pic:Picture,maxSide:number){
  const canvas=document.createElement('canvas'),ratio=Math.min(1,maxSide/pic.img.naturalWidth,maxSide/pic.img.naturalHeight);
  canvas.width=Math.max(1,Math.round(pic.img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(pic.img.naturalHeight*ratio));
  const ctx=canvas.getContext('2d')!;ctx.drawImage(pic.img,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
 }
 function findRuler(pic:Picture){
  if(!rulerCache.has(pic.img)){
   const {data,width,height}=picturePixels(pic,3200);
   rulerCache.set(pic.img,detectPlanScale(data,width,height));
  }
  return rulerCache.get(pic.img);
 }
 function detect(pic:Picture,kind:'screen'|'point'){
  const {data,width,height}=picturePixels(pic,2048);
  return regions(data,width,height,kind);
 }
 function findSymbols(pic:Picture){
  let cached=symbolsCache.get(pic.img);
  if(!cached){
   const {data,width,height}=picturePixels(pic,2048);
   cached=detectRigSymbols(data,width,height);symbolsCache.set(pic.img,cached);
  }
  return cached;
 }
 function recognizeMarks(pic:Picture):Mark[]{
  const groups=findSymbols(pic);
  if(!groups.blue.length&&!groups.red.length)return detect(pic,'point').map(p=>({...p,owner:''}));
  rigColors={blue:groups.blue.length>0,red:groups.blue.length===0};
  selectRigTool('idle');
  return (['blue','red'] as const).flatMap(symbol=>groups[symbol].map(p=>({...p,owner:'',symbol})));
 }
 function scan(top=plan,changedPlan=false){
  if(!top){
   if(front){recognizeFront(front,false);status='Patikrinkite ekranų formas, matmenis ir pasirinkite paneles.';}
   return;
  }
  if(changedPlan)resetMeasure();
  if(top.hash===arenaHash){
   const draft=arenaExample();
   rows=draft.screens.map(item=>rows.find(r=>r.id===item.id)??asRow(item));
   marks=draft.marks;
   const ids=new Set(rows.map(r=>r.id));
   pins=Object.fromEntries(Object.entries(pins).map(([hash,byRow])=>[hash,Object.fromEntries(Object.entries(byRow).filter(([id])=>ids.has(id)))]));
   status='Atvertas anksčiau sužymėtas Žalgirio arenos pavyzdys.';
  }else{
   const previous=marks,colors=rigColors;
   const next=recognizeMarks(top),symbols=next.some(m=>m.symbol);
   if(symbols&&rows.length){
    if(!changedPlan&&previous.some(m=>m.symbol)){
     rigColors=colors;
     const owners=new Map(previous.map(m=>[m.x+','+m.y,m.owner]));
     marks=next.map(m=>({...m,owner:owners.get(m.x+','+m.y)??''}));
    }else marks=next;
    status='Kabinimo taškai atpažinti. Patikrinkite jų priskyrimą ekranams.';
    if(front&&front.hash!==top.hash)recognizeFront(front,false);
    usePlanRuler(top);return;
   }
   marks=next;status='Patikrinkite atpažintus taškus ir priskirkite juos ekranams.';
  }
  if(front&&front.hash!==top.hash)recognizeFront(front,top.hash===arenaHash);
  if(!rows.some(r=>r.id===active))selectRow(rows[0]?.id??'');
  usePlanRuler(top);
 }
 function addRow(){const row=asRow({id:crypto.randomUUID(),name:'Ekranas '+(rows.length+1)});rows=[...rows,row];selectRow(row.id);}
 function number(id:string,points:Mark[]){return points.filter(p=>p.owner===id).length;}
 function commit(action:'create'|'mounting'){
  try{
   const out:Screen[]=[],targets=new Set<string>(),created=new Map<string,string>();
   let x=screens.length?Math.max(0,...screens.map(s=>s.x+s.cols*s.panel.widthM))+1:0;
   for(const r of rows.filter(r=>r.include&&(action==='mounting'||!r.target))){
    const name=screenName(r);
    const info=rowInfo.get(r.id);
    if(!info?.screen)throw Error(name+' – '+(info?.issue||'Patikrinkite ekrano duomenis.'));
    let s=info.screen;
    if(r.target){
     if(targets.has(s.id))throw Error('Tas pats projekto ekranas pasirinktas du kartus.');
     targets.add(s.id);
    }else{
     s={...withMountSource(makeScreen(s.panel),'manual'),name,cols:s.cols,rows:s.rows,removed:s.removed,...(s.mixed?{mixed:s.mixed}:{}),x};
     x+=s.cols*s.panel.widthM+1;created.set(r.id,s.id);
    }
    if(action==='mounting'){
     const count=number(r.id,visibleMarks);
     s=withDrawingSupportCount(s,count,drawing.plan);
    }else if(drawing.plan&&number(r.id,visibleMarks)>0)s=withMountSource(s,'drawing',drawing.plan);
    out.push(s);
   }
   if(screens.length+created.size>50)throw Error('Viršytos projekto ribos.');
   if(!out.length)return;
   const linkedRows=created.size?rows.map(r=>created.has(r.id)?{...r,target:created.get(r.id)!}:r):rows;
   const linkedDrawing={...drawing,rows:linkedRows};
   apply(out,action,structuredClone(linkedDrawing),{front:front?.img,plan:plan?.img});
   rows=linkedRows;lastPublished=JSON.stringify(linkedDrawing);
   if(action==='create')status='Projekte sukurta ekranų: '+created.size+'.';
  }catch(e){status=e instanceof Error?e.message:String(e);}
 }
 function sizeLabel(row:Row){
  const fallback=catalogueSize(row);
  const width=readMetres(row.widthText)??fallback.width,height=readMetres(row.heightText)??fallback.height;
  if(Number.isNaN(width)||Number.isNaN(height))throw Error('Patikrinkite ekrano „'+screenName(row)+'“ matmenis. Įrašykite teigiamą skaičių metrais.');
  if(width>0&&height>0){
   const unfolded=!row.widthText?.trim()&&screens.find(s=>s.id===row.target)?.curvature?.angleDeg;
   return (unfolded?'išklotinė ':'')+metres.format(width)+' × '+metres.format(height)+' m';
  }
  if(width>0)return 'plotis '+metres.format(width)+' m';
  if(height>0)return 'aukštis '+metres.format(height)+' m';
  return '';
 }
 async function downloadImage(canvas:HTMLCanvasElement,fileName:string,format:'jpg'|'png'){
  const mime=format==='jpg'?'image/jpeg':'image/png';
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime,0.95));
  if(!blob||blob.type!==mime)throw Error('Nepavyko eksportuoti vaizdo '+format.toUpperCase()+' formatu.');
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=fileName+'.'+format;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  status='Paruoštas failas „'+a.download+'“.';
 }
 function exportValue(row:Row,field:DrawingField){
  const info=rowInfo.get(row.id);
  if(field==='dimensions'){
   return [sizeLabel(row),info?.assembled?'surinktas '+info.assembled:''].filter(Boolean).join(' · ');
  }
  return info?.[field]??'';
 }
 function renderView(ctx:CanvasRenderingContext2D,pic:Picture,view:'front'|'plan'){
  const w=pic.img.naturalWidth,h=pic.img.naturalHeight;
  ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  ctx.drawImage(pic.img,0,0);
  const labels:DrawingAnnotations['screens']=[];
  rows.forEach((row,index)=>{
   let anchor:Point|undefined;
   if(view==='front')anchor=pins[pic.hash]?.[row.id];
   else{
    const assigned=visibleMarks.filter(m=>m.owner===row.id);
    if(assigned.length){
     const center={x:assigned.reduce((sum,m)=>sum+m.x,0)/assigned.length,
                   y:assigned.reduce((sum,m)=>sum+m.y,0)/assigned.length};
     anchor=assigned.reduce((near,m)=>distance(m,center,pic)<distance(near,center,pic)?m:near);
    }
   }
   if(anchor){
    const parts=['E'+(index+1),screenName(row)];
    for(const field of exportFields){
     if(!selectedFields.includes(field.key))continue;
     const value=exportValue(row,field.key);
     if(value)parts.push(field.prefix+value);
    }
    labels.push({point:anchor,label:parts.join(' · ')});
   }
  });
  drawAnnotations(ctx,w,h,{
   marks:view==='plan'?visibleMarks.map(m=>({...m,label:m.symbol||rigAxes.length?'T'+markNumbers.get(m):undefined})):[],screens:labels,
   groups:view==='plan'?groups.map((points,i)=>({
    name:groupName(i),points,
    distances:scale?points.slice(1).map((pt,j)=>fmt(distance(points[j],pt,pic)*scale)+' m'):[]
   })):[]
  });
  if(view==='plan')for(const layout of axisLayouts)drawRigDimensions(ctx,layout);
  ctx.restore();
 }
 function visibleOwnerIds(svg:SVGSVGElement){
  return new Set(Array.from(svg.querySelectorAll('[data-owner-screen]'),el=>el.getAttribute('data-owner-screen')??'').filter(Boolean));
 }
 function pictureSheet(pic:Picture,view:'front'|'plan'):DrawingSheet{
  return {title:view==='front'?'Vaizdas iš priekio':'Planas iš viršaus',width:pic.img.naturalWidth,height:pic.img.naturalHeight,
   paint:ctx=>renderView(ctx,pic,view)};
 }
 async function exportDrawing(view:'front'|'plan'|'both',format:'jpg'|'png'){
  try{
   const exportRevision=revision;
   const sheets:DrawingSheet[]=[];
   const model=exportScene;
   const nativeData=model&&((!front&&view!=='plan')||(nativePlan&&view!=='front'))?modelView.getExportScreens(model.panels,selectedFields):undefined;
   if(view!=='plan'){
    if(front)sheets.push(pictureSheet(front,'front'));
    else if(model?.panels.length&&nativeData){
     const image=drawVwxFront(model,nativeData.panelLabels);
     const table=exportScreenTable(nativeData.entries,selectedFields);
     sheets.push(annotatedImageSheet('Vaizdas iš priekio · VWX',image,table.headings,table.rows));
    }else return;
   }
   if(view!=='front'){
    if(nativePlan&&model&&nativeData){
     const svg=await modelView.getRigPlanSvg();
     const entries=withAssignedScreens(nativeData.entries,screens,visibleOwnerIds(svg),selectedFields);
     const table=exportScreenTable(entries,selectedFields);
     sheets.push(annotatedImageSheet('Planas iš viršaus · VWX',await rasterizeRigPlan(svg,new Map(entries.flatMap(s=>s.id?[[s.id,s.label] as const]:[]))),table.headings,table.rows));
    }else if(plan)sheets.push(pictureSheet(plan,'plan'));
    else return;
   }
   const name=(view!=='front'&&nativePlan?model?.fileName:view!=='plan'?front?.name??model?.fileName:plan?.name)??'Brėžinys';
   const suffix=view==='both'?' - priekis ir planas':view==='front'?' - priekis':' - planas';
   await downloadImage(composeDrawingSheets(sheets,format,exportRevision),name.replace(/\.[^.]+$/,'')+suffix,format);
  }catch(e){status=(e instanceof Error&&e.message)||'Nepavyko eksportuoti brėžinio '+format.toUpperCase()+' formatu.';}
 }
</script>
<svelte:window on:keydown={planKeydown} on:keyup={updateModifier} on:pointerdown|capture={trackPlanFocus} on:focusin={trackPlanFocus} on:blur={()=>{shiftHeld=false;hover=undefined;}}/>
{#snippet scopeBar()}
 {#if selectedScreen}
  <ModelViewBar title={overview?'Visas modelis':selectedScreen.name} {overview} {ontoggle}/>
 {/if}
{/snippet}
{#snippet screenInformation()}
 <details class="import-settings" bind:this={screenPanel} bind:open={infoOpen}>
 <summary>Ekranų informacija ({rows.length})</summary>
 <div class="settings-body">
 {#if front&&rows.some(r=>r.regionSource===front?.hash)&&!rows.every(r=>r.target)}
 <small>{frontAnalysis(front).metresPerPixel?'Patikrinkite pagal brėžinio mastelį pasiūlytus matmenis.':'Masteliui nustatyti galite įrašyti vieno ekrano plotį ir pasirinkti „Taikyti plotį kaip mastelį“.'}</small>
 {/if}
 {#each rows as r,i (r.id)}
 {@const fallback=catalogueSize(r)}
 {@const info=rowInfo.get(r.id)}
 <div class="info-row">
 <div class="controls">
 <label>E{i+1} · Pavadinimas<input aria-label="Ekrano pavadinimas" value={r.customName??screenName(r)} placeholder={screens.find(s=>s.id===r.target)?.name||r.name} on:input={e=>r.customName=e.currentTarget.value}/></label>
 {#if r.target}<span class="reading">Modelis<strong>{info?.screen?.mixed?'Skirtingo pločio panelės':info?.screen?.panel.name??'—'}</strong></span>
 {:else}<label>Panelės modelis<select aria-label="Panelės modelis" value={r.mixedWidths?mixedChoice(r.model):r.model} on:change={e=>changeRowModel(r,e.currentTarget.value)}>
 <option value="">Pasirinkite modelį</option>
 {#each catalog as p}<option value={p.name}>{p.name}</option>{/each}
 {#if modelPairs.length}<optgroup label="Mišrūs dydžiai">{#each modelPairs as pair}
 <option value={mixedChoice(pair.small.name)}>{pair.small.name} + {pair.large.name}</option>
 {/each}</optgroup>{/if}
 </select></label>{/if}
 {#if info?.inventory}<span class="reading">Panelių kiekiai<strong>{info.inventory}</strong></span>{/if}
 <label>Plotis, m<input class="size" inputmode="decimal" placeholder={fallback.width?metres.format(fallback.width):'—'} bind:value={r.widthText} aria-invalid={Number.isNaN(readMetres(r.widthText))}/></label>
 <label>Aukštis, m<input class="size" inputmode="decimal" placeholder={fallback.height?metres.format(fallback.height):'—'} bind:value={r.heightText} aria-invalid={Number.isNaN(readMetres(r.heightText))}/></label>
 {#if Number.isNaN(readMetres(r.widthText))||Number.isNaN(readMetres(r.heightText))}<small>Matmenis įrašykite teigiamais skaičiais.</small>{/if}
 {#if r.region}<span class="reading">Forma<strong>{shapeLabel(r.region)}{#if info?.screen} · {info.count} panel.{/if}</strong></span>{/if}
 <span class="reading">Raiška<strong>{info?.resolution||'—'}</strong></span>
 <span class="reading">Galia pagal katalogą<strong>{info?.power||'—'}</strong></span>
 <span class="reading">UTP portai su atsarga<strong>{info?.utp||'—'}</strong></span>
 {#if info?.assembled}<span class="reading">Surinktas dydis<strong>{info.assembled}</strong></span>{/if}
 </div>
 <div class="controls"><input type="checkbox" aria-label={'Importuoti '+screenName(r)} bind:checked={r.include}/><button class:current={active===r.id} aria-pressed={active===r.id} title="Pasirinkti žymimą ekraną" on:click={()=>selectRow(r.id)}>{screenName(r)}{#if plan} · {number(r.id,visibleMarks)} tšk.{/if}</button>
 {#if active===r.id&&front&&r.region&&r.regionSource===front.hash}
 <button disabled={!((readMetres(r.widthText)??catalogueSize(r).width)>0)} title="Pagal šį plotį perskaičiuoti atpažintų ekranų matmenis šiame priekiniame vaizde" on:click={()=>applyFrontWidth(r)}>Taikyti plotį kaip mastelį</button>
 {/if}
 {#if active===r.id&&front&&pins[front.hash]?.[r.id]}<button on:click={()=>unpinFront(r.id)}>Nuimti žymę</button>{/if}
 <select aria-label="Projekto ekranas" bind:value={r.target}><option value="">Naujas ekranas</option>{#each screens as s}<option value={s.id}>{s.name}</option>{/each}</select>
 {#if !r.target}<span>{r.mixedWidths?'Tinklelio vietos':'Panelės'}</span>
 <input class="size" aria-label="Stulpeliai" placeholder="Stulp." type="number" min="1" max="100" value={info?.cols||''} on:input={e=>{r.cols=e.currentTarget.valueAsNumber||null;r.widthText='';}}/> ×
 <input class="size" aria-label="Eilės" placeholder="Eilės" type="number" min="1" max="100" value={info?.height||''} on:input={e=>{r.rows=e.currentTarget.valueAsNumber||null;r.heightText='';}}/>{/if}</div></div>
 {/each}
 <div class="controls"><button on:click={addRow}>＋ Ekranas</button>
 <button class="primary" disabled={!newCount} on:click={()=>commit('create')}>Sukurti ekranus projekte ({newCount})</button></div>
 </div></details>
{/snippet}
{#snippet screenPicker()}
 {#if rows.length}<label>Žymimas ekranas
  <select value={active} on:change={e=>selectRow(e.currentTarget.value)}>{#each rows as r,i}<option value={r.id}>E{i+1} · {screenName(r)}</option>{/each}</select>
 </label>{/if}
 <button type="button" on:click={addRow}>Pridėti ekraną</button>
{/snippet}
{#snippet planTools(fullscreen:boolean)}
 <div class="controls"><button class:current={mode==='mark'} on:click={()=>mode='mark'}>Kabinimo taškai ({visibleMarks.length})</button>
 <button class:current={mode==='datum'} data-rig-mode on:click={()=>{selectRigTool('idle');deleteMode=false;}}>Matmenys nuo ašies</button>
 <button class:current={mode==='scale'} on:click={()=>{if(mode!=='scale')resumeDatum=mode==='datum';mode='scale';deleteMode=false;}}>Nustatyti mastelį</button>
 <button disabled={!scale} class:current={mode==='measure'} on:click={()=>{mode='measure';deleteMode=false;}}>Matuoti atstumus</button>
 {#if mode!=='mark'}<button type="button" data-measure-undo disabled={!canUndoMeasurement} title="Atšaukti paskutinį matavimo veiksmą (Ctrl+Z / ⌘Z)" on:click={undoMeasurement}>Atšaukti</button>{/if}
 {#if scaleMatchesRuler&&ruler}<small class="ruler-reading">Atpažinta liniuotė · 0–{fmt(ruler.metres)} m</small>
 {:else if !scale&&mode!=='scale'&&mode!=='datum'}<small>Liniuotė neatpažinta. Pasirinkite „Nustatyti mastelį“.</small>{/if}</div>
 {#if mode==='datum'}
  <RigControls marksCount={visibleMarks.length} counts={symbolCounts} colors={rigColors} axes={rigAxes} activeId={activeAxisId} tool={rigTool} {scale}
   toggleColor={c=>rigColors={...rigColors,[c]:!rigColors[c]}} {createAxis} {selectAxis} setTool={selectRigTool} {removeAxis} setAll={setAllAxisPoints}/>
 {/if}
 {#if mode==='scale'}<div class="controls"><span>Pažymėkite žinomo ilgio atkarpos galus ({reference.length}/2).</span>
 {#if rows.some(r=>screenWidth(r)>0)}
 <label>Naudoti ekrano plotį<select value="" on:change={e=>{
  const row=rows.find(r=>r.id===e.currentTarget.value);
  if(row){rememberScale();known=screenWidth(row);reference=[];status='Plane pažymėkite abu ekrano „'+screenName(row)+'“ pločio galus.';}
  e.currentTarget.value='';
 }}><option value="">Pasirinkite ekraną</option>{#each rows as r}{#if screenWidth(r)>0}<option value={r.id}>{screenName(r)} · {metres.format(screenWidth(r))} m</option>{/if}{/each}</select></label>{/if}
 <label>Žinomas atstumas, m<input type="number" min="0" step="any" bind:value={known}/></label><button disabled={reference.length!==2||!known||known<=0} on:click={calibrate}>Taikyti mastelį</button></div>{/if}
 {#if mode==='measure'}<div class="controls"><label><input type="checkbox" bind:checked={measureSnap}/> Pritraukti prie centrų</label><strong>Matavimas {groupName(completed.length)}</strong><span>Pažymėkite {groupName(completed.length)}{chain.length+1}.</span>
 {#if fullscreen&&plan&&chain.length>=2}<span>{groupName(completed.length)}{chain.length-1}–{groupName(completed.length)}{chain.length} · {fmt(distance(chain[chain.length-2],chain[chain.length-1],plan)*scale)} m</span>{/if}<button disabled={!chain.length} on:click={finishMeasurement}>Naujas matavimas</button></div>{/if}
 {#if mode==='mark'}<div class="controls">
 {#if deleteMode}<small>Spustelėkite tašką, kurį norite pašalinti.</small>
 {:else if fullscreen}{@render screenPicker()}{:else}<small>Spustelėkite plane, kad pridėtumėte tašką. Pasirinkę ekraną, galite jam priskirti taškus.</small>{/if}
 <button aria-pressed={deleteMode} on:click={()=>deleteMode=!deleteMode}>{deleteMode?'Baigti trynimą':'Trinti taškus'}</button></div>
 {:else if mode!=='datum'}<small>Laikykite <kbd>Shift</kbd>, kad atkarpa būtų horizontali arba vertikali.{#if mode==='measure'} <kbd>Esc</kbd> užbaigia matavimą. Kairiuoju pelės mygtuku pradėkite kitą.{/if}</small>{/if}
{/snippet}
<section class="importer">
 <div class="drawing-files">
  <label>Įkelti brėžinius (VWX, VWXW, PDF, JPG, PNG, WebP) <input bind:this={filePicker} type="file" multiple accept=".vwx,.vwxw,.pdf,application/pdf,image/jpeg,image/png,image/webp" disabled={busy} on:change={e=>load(e.currentTarget)} /></label>
  {#if sources.length||models.length}<button class="secondary clear-drawings" type="button" disabled={busy||clearDisabled} on:click={onclear}>Išvalyti brėžinius</button>{/if}
 </div>
 {#if pdfChoice}
 <form class="controls pdf-pages" on:submit|preventDefault={submitPdfPages}>
  <strong>{pdfChoice.name} · {pdfChoice.count} psl.</strong>
  <label>Puslapiai<input type="text" bind:value={pageInput} on:input={()=>pageError=''} aria-invalid={!!pageError} placeholder="1, 3–5"/></label>
  <button type="submit">Įkelti puslapius</button>
  <button type="button" on:click={()=>pdfChoice?.finish(null)}>Atšaukti</button>
  <small>Galite įvesti kelis numerius arba intervalą, pvz., 1, 3–5.</small>
  {#if pageError}<small role="alert">{pageError}</small>{/if}
 </form>
 {:else if importProgress}<small role="status">{importProgress}</small>{#if cancelVwx}<button type="button" on:click={()=>cancelVwx?.()}>Atšaukti įkėlimą</button>{/if}{/if}
 {#if currentModel&&files.length}
 <div class="drawing-source" role="group" aria-label="Brėžinių šaltinis">
  <button type="button" aria-pressed={showModel} on:click={()=>{if(!showModel)selectWorkspace('vwx');}}>VWX modelis</button>
  <button type="button" aria-pressed={!showModel} on:click={()=>{if(showModel)selectWorkspace('image');}}>PDF ir vaizdai</button>
 </div>
 {/if}
 {#if !busy&&(currentModel||front||plan)}
  <div class="next-step" role="group" aria-label="Darbas su brėžiniu">
   <strong>Ką planuosime?</strong>
   <button type="button" class="secondary" on:click={onrigging} aria-label="Riggingas">
    Riggingas<small>Santvaros, motorai ir tvirtinimas</small>
   </button>
   <button type="button" class="secondary" on:click={openScreens} aria-label="Ekranų atpažinimas"
    disabled={showModel?loadedModel?.hash!==currentModel?.hash:!front&&!plan}>
    Ekranų atpažinimas<small>Modeliai, matmenys ir kiekiai</small>
   </button>
  </div>
 {/if}
 {#if status}<p role="status">{status}</p>{/if}
 {#if currentModel}
 <section class="vwx-group" aria-label="Vectorworks 3D modelis" hidden={!showModel}>
  <div class="controls picture-heading"><h3>VWX modelis</h3>
   {#if models.length>1}
    <label>Brėžinys<select bind:value={activeVwx}>{#each models as model}<option value={model.hash}>{model.name}</option>{/each}</select></label>
   {:else}<span>{currentModel.name}</span>{/if}
  </div>
  {#key currentModel.hash}
   {@render scopeBar()}
   <VwxDrawingView {focusScreen} markFor={pointRequest?.hash===currentModel.hash?pointRequest.screenId:''} bind:this={modelView} onscene={(hash,scene)=>loadedModel={hash,scene}} source={currentModel} {catalog} {screens} onsettings={saveVwxSettings} onmounting={items=>apply(items,'mounting',drawing,{})} oncreate={(items,merged)=>apply(items,'create',drawing,{},merged)}/>
  {/key}
 </section>
 {/if}
 {#if files.length}
 <section class="picture-editor" aria-label="PDF ir vaizdai" hidden={showModel}>
 <details class="file-roles">
 <summary>Brėžinių paskirtis</summary>
 <div class="controls"><label>Planas iš viršaus<select value={planHash} disabled={busy} on:change={e=>{if(e.currentTarget.value===planHash)return;if(!confirm('Pakeisti planą ir iš naujo sužymėti taškus?')){e.currentTarget.value=planHash;return;}planHash=e.currentTarget.value;if(frontHash===planHash)frontHash='';scan(files.find(f=>f.hash===planHash),true);}}><option disabled value="">Pasirinkite planą</option>{#each files as f}<option value={f.hash}>{f.name}</option>{/each}</select></label>
 <label>Vaizdas ekranams atpažinti<select value={frontHash} disabled={busy} on:change={e=>changeFront(e.currentTarget.value)}><option value="">Nepasirinkta</option>{#each files as f}<option value={f.hash}>{f.name}</option>{/each}</select></label>
 <button on:click={()=>{if(confirm('Atnaujinti pasiūlymus ir pakeisti rankinius žymėjimus?'))scan();}}>Atpažinti iš naujo</button></div>
 </details>
 {#if front}
 <div class="controls picture-heading"><h3>Vaizdas iš priekio</h3>
 <button aria-expanded={showFront} on:click={()=>showFront=!showFront}>{showFront?'Slėpti vaizdą':'Rodyti vaizdą'}</button>
 </div>
 <div class="picture-body" hidden={!showFront}>
 {@render scopeBar()}
 {#if focusScreen&&!frontFocus}<small>Šio ekrano vieta priekiniame vaizde nepažymėta. Rodomas visas brėžinys.</small>{/if}
 {#key front.hash}<DrawingViewport focusRegion={frontFocus} focusId={focusScreen?.id??''} label="Vaizdas iš priekio" aspect={front.img.naturalWidth/front.img.naturalHeight} enabled={visible&&!showModel&&showFront&&!planExpanded} bind:expanded={frontExpanded}>
  <svelte:fragment slot="tools"><div class="controls">{@render screenPicker()}
   {#if active&&pins[front.hash]?.[active]}<button on:click={()=>unpinFront(active)}>Nuimti žymę</button>{/if}
  </div></svelte:fragment>
  <button class="drawing" aria-label="Žymėti ekraną" on:click={pinFront}><img src={front.url} alt="Priekinis ekranų vaizdas" draggable="false"/></button>
  {#each rows as r,i}{@const pt=pins[front.hash]?.[r.id]}{#if pt}<button class="pin" class:current={r.id===active} aria-pressed={r.id===active} aria-label={'E'+(i+1)+' · '+screenName(r)} style:left={pt.x*100+'%'} style:top={pt.y*100+'%'} title={screenName(r)} on:click={()=>selectRow(r.id)}>{i+1}</button>{/if}{/each}
 </DrawingViewport>{/key}
 </div>
 {@render screenInformation()}
 {/if}
 {#if plan}
 <div class="plan-editor" bind:this={planEditor}>
 <div class="controls picture-heading"><h3>Planas iš viršaus</h3>
 <button aria-expanded={showPlan} on:click={()=>showPlan=!showPlan}>{showPlan?'Slėpti vaizdą':'Rodyti vaizdą'}</button>
 </div>
 <div class="picture-body" hidden={!showPlan}>
 {@render scopeBar()}
 {#if focusScreen&&!planFocus}<small>Šiam ekranui plane nepriskirta taškų. Rodomas visas brėžinys.</small>{/if}
 {#key plan.hash}<DrawingViewport focusRegion={planFocus} focusId={focusScreen?.id??''} label="Planas iš viršaus" aspect={plan.img.naturalWidth/plan.img.naturalHeight} enabled={visible&&!showModel&&showPlan&&!frontExpanded} bind:expanded={planExpanded} {finishMeasurement}>
  <svelte:fragment slot="tools">{@render planTools(true)}</svelte:fragment>
 <button class="drawing" bind:this={planSurface} aria-label="Pridėti tašką plane" on:pointermove={e=>trackPointer(e)} on:pointerleave={()=>hover=undefined} on:click={e=>planClick(location(e),e)}><img src={plan.url} draggable="false" alt="Įkeltas pakabinimo planas"/></button>
 <RigOverlay layouts={axisLayouts} width={plan.img.naturalWidth} height={plan.img.naturalHeight}/>
 {#each visibleMarks as m}{@const owner=rows.find(r=>r.id===m.owner)}{@const n=markNumbers.get(m)}
 <button class="dot" class:selected={m.owner===active&&!!active} class:assigned={!!m.owner} class:excluded={mode==='datum'&&activeAxis&&!onRigAxis(activeAxis,m)}
  style:left={m.x*100+'%'} style:top={m.y*100+'%'} aria-label={'Taškas '+n} title={'T'+n+(owner?' · '+screenName(owner):'')}
  on:pointermove={e=>trackPointer(e,m)} on:pointerleave={()=>hover=undefined} on:click={e=>planClick(m,e,m)}>{#if m.symbol||rigAxes.length}<span class="point-number">T{n}</span>{/if}</button>{/each}
 <svg class="overlay" aria-hidden="true">
 {#if scaleMatchesRuler&&ruler&&mode!=='scale'}
 <g class="ruler-guide"><line x1={ruler.start.x*100+'%'} y1={ruler.start.y*100+'%'} x2={ruler.end.x*100+'%'} y2={ruler.end.y*100+'%'}/>
  {#each [ruler.start,ruler.end] as tick}<circle cx={tick.x*100+'%'} cy={tick.y*100+'%'} r="2.5"/>{/each}
 </g>
 {/if}
 {#each (mode==='scale'?[reference]:groups) as points,g}
 {@const prefix=mode==='scale'?'M':groupName(g)}
 {#each points as pt,i}
 {@const prev=points[i-1]}
 {#if prev}<line x1={prev.x*100+'%'} y1={prev.y*100+'%'} x2={pt.x*100+'%'} y2={pt.y*100+'%'}/>
 {#if scale&&mode!=='scale'}<text x={(prev.x+pt.x)*50+'%'} y={(prev.y+pt.y)*50+'%'} dy="-6">{fmt(distance(prev,pt,plan)*scale)} m</text>{/if}{/if}
 <circle cx={pt.x*100+'%'} cy={pt.y*100+'%'} r="3"/><text x={pt.x*100+'%'} y={pt.y*100+'%'} dy="16">{prefix}{i+1}</text>{/each}
 {/each}
 {#if anchor&&preview}
 <g class="preview"><line x1={anchor.x*100+'%'} y1={anchor.y*100+'%'} x2={preview.x*100+'%'} y2={preview.y*100+'%'}/>
 <circle cx={preview.x*100+'%'} cy={preview.y*100+'%'} r="3"/></g>
 {/if}
 </svg>
 {#if mode==='measure'&&hoverTarget?.kind}
  <span class="snap-marker" data-snap={hoverTarget.kind} style:left={hoverTarget.point.x*100+'%'} style:top={hoverTarget.point.y*100+'%'} aria-hidden="true">
   <span class:flip={hoverTarget.point.x>.8}>{snapLabels[hoverTarget.kind]}</span>
  </span>
 {/if}
 </DrawingViewport>{/key}
 </div>
 <details class="measurements" bind:open={measureOpen}>
 <summary>Taškai ir atstumai</summary>
 <div class="settings-body">
 {#if !planExpanded}{@render planTools(false)}{/if}
 {#if scale&&rigAxes.length&&visibleMarks.length}
 <details class="rig-list"><summary>Taškų matmenys nuo ašių (mm)</summary>
 {#each rigAxes as axis,i}
  {@const included=visibleMarks.filter(m=>onRigAxis(axis,m))}
  <div class="measure-group"><strong>{i+1} · {axis.orientation==='vertical'?'Vertikali':'Horizontali'}</strong>
   <ul>{#each axisLayouts[i].dimensions as dim}<li><span>T{markNumbers.get(included[dim.index])}</span><b>{dim.mm} mm</b></li>{/each}</ul>
  </div>
 {/each}</details>{/if}
  <h4>Išmatuoti atstumai</h4>
  {#if groups.some(points=>points.length>1)}
   {#each groups as points,g}
    {#if points.length>1}
     {@const prefix=groupName(g)}
     <div class="measure-group"><strong>Matavimas {prefix}</strong>
      <ul>{#each points.slice(1) as pt,i}
       <li><span>{prefix}{i+1}–{prefix}{i+2}</span>
        <b>{scale?fmt(distance(points[i],pt,plan)*scale)+' m':'Nustatykite mastelį'}</b>
       </li>{/each}</ul>
     </div>
    {/if}
   {/each}
  {:else}<small>{scale?'Pažymėkite du taškus plane.':'Nustatykite mastelį ir pažymėkite du taškus plane.'}</small>{/if}
 <div class="controls mounting-transfer">
 <small>Pažymėti ekranai „Kabinime“ naudos šio plano taškus. Stropų ilgį ir santvarą reikia patikslinti.</small>
 <button disabled={!rows.some(r=>r.include)} on:click={()=>commit('mounting')}>Patvirtinti ir perkelti į kabinimą</button>
 </div>
 </div></details>
 </div>
 {#if !front}{@render screenInformation()}{/if}
 {/if}
 </section>
 {/if}
 {#if front||plan||currentModel}
 <section class="export-panel" aria-labelledby="drawing-export-title">
  <h3 id="drawing-export-title">Eksportas</h3>
  <details class="export-settings">
  <summary>Eksporto nustatymai{#if currentModel&&files.length}<small>
   {#if canExportFront}Priekis – {front?'įkeltas vaizdas':'VWX'}{/if}{#if canExportFront&&canExportPlan} · {/if}{#if canExportPlan}Viršus – {nativePlan?'VWX':'įkeltas vaizdas'}{/if}
  </small>{/if}</summary>
  <div class="settings-body">
   <label>Formatas <select bind:value={exportFormat}><option value="png">PNG</option><option value="jpg">JPG</option></select></label>
  {#if currentModel&&plan}
   <label>Eksportuojamas planas iš viršaus <select bind:value={exportPlanSource}><option value="vwx">VWX modelis · {currentModel.name}</option><option value="image">Įkeltas planas · {plan.name}</option></select></label>
  {/if}
  <fieldset>
   <legend>Papildomi ekranų duomenys</legend>
   <div class="export-options">
    {#each exportFields as field}
     <label><input type="checkbox" value={field.key} bind:group={selectedFields}/> {field.label}</label>
    {/each}
   </div>
  </fieldset>
  </div>
  </details>
  <div class="controls export-actions">
   {#if canExportFront}<button on:click={()=>exportDrawing('front',exportFormat)}>Vaizdas iš priekio</button>{/if}
   {#if canExportPlan}<button on:click={()=>exportDrawing('plan',exportFormat)}>Planas iš viršaus</button>{/if}
   {#if canExportFront&&canExportPlan}<button on:click={()=>exportDrawing('both',exportFormat)}>Abu viename lape</button>{/if}
  </div>
 </section>
 {/if}
</section>
<style>
 .next-step{display:flex;flex-wrap:wrap;gap:.65rem;align-items:center;margin:.45rem 0}
 .next-step strong{font-size:.87rem;font-weight:600;margin-right:.45rem}
 .next-step button{display:grid;justify-items:start;justify-content:stretch;gap:.3rem;flex:1 1 13rem;font-size:.88rem;text-align:left;color:#99eadd;background:#1a3034;border-color:#37585b;padding:.8rem 1rem}
 .next-step button:hover{border-color:#6ebeaf;background:#224048}
 .next-step small{color:#b4cad3;font-size:.76rem;font-weight:400}
 @media(max-width:940px){.next-step strong{flex-basis:100%}}
 .plan-editor{min-width:0;display:grid;gap:.75rem}
 .drawing-source{display:flex;gap:2px;flex-wrap:wrap;justify-self:start;padding:3px;border:1px solid #394957;border-radius:7px}
 .drawing-source button{padding:.4rem .75rem;background:transparent;color:#c0cfda;border:0;border-radius:4px;cursor:pointer}
 .drawing-source button[aria-pressed=true]{background:#2f474a;color:#e1fff9}
 .vwx-group[hidden],.picture-editor[hidden]{display:none}
 .file-roles summary,.export-settings summary{color:#c0cedb;width:fit-content}
 .export-settings summary small{margin-inline-start:.65rem;color:#a7bac6;font-weight:400}.file-roles .controls{margin-top:.55rem}
 .picture-editor,.vwx-group{min-width:0;display:grid;gap:.75rem}.vwx-group .picture-heading span{overflow-wrap:anywhere;color:#a8becf}
 .drawing-files{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.5rem}.clear-drawings{color:#f0aaa7}
 .pdf-pages{padding:12px;border:1px solid #344251;border-radius:7px;background:#19222c}.pdf-pages strong,.pdf-pages small{flex-basis:100%}.pdf-pages strong{overflow-wrap:anywhere}.pdf-pages [role=alert]{color:#f0aaa7}
 .picture-heading h3{margin:0 auto 0 0}.picture-body{display:grid;gap:.75rem;min-width:0}.picture-body[hidden]{display:none}

 .controls button:where(:not(.current,.primary)){color:#edf3f8;background:#263340;border:1px solid #526376;padding:6px 10px}
 .controls button.current{background:#72dece;color:#102422;border-color:#72dece;padding:6px 10px}
 .controls button:disabled,.settings-body button:disabled{opacity:1;color:#b5c2cf;background:#25303a;border-color:#394553;cursor:default}
 .importer :global(.zoom-controls button:disabled){opacity:1;color:#a4b2c0}
 .measurements,.import-settings,.export-panel{padding:12px;border:1px solid #344251;border-radius:7px;background:#19222c}
 .measurements h4{margin:.5rem 0 0;font-size:14px}.measure-group{display:flex;align-items:baseline;gap:1em;flex-wrap:wrap;padding:5px 0}
 .measure-group ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.5em 1.2em}
 .measure-group li{display:flex;gap:.45em;font-variant-numeric:tabular-nums}.measure-group li span{color:#c0cedb}
 .importer summary{cursor:pointer;font-weight:600}.settings-body{display:grid;gap:.6rem;margin-top:.75rem}
 .mounting-transfer{padding-top:.7rem;border-top:1px solid #344251}
 .export-panel{display:grid;gap:.65rem}.export-panel h3{margin:0}
 .export-panel fieldset{border:0;margin:0;padding:0;min-width:0}.export-panel legend{font-weight:600;padding:0;margin-bottom:.35rem}
 .export-options{display:flex;gap:.5rem 1rem;flex-wrap:wrap}.export-options label{display:flex;align-items:center;gap:.4rem}
 .export-options input{width:1rem;height:1rem;margin:0;accent-color:#72dece}.export-actions{padding-top:.65rem;border-top:1px solid #344251}
 .info-row{display:grid;gap:.5rem;padding:.5rem 0 .75rem;border-bottom:1px solid #344251}.info-row input[aria-invalid=true]{border-color:#e9a070}
 .reading{display:grid;gap:.25rem;font-size:.85em;color:#c0cedb}.reading strong{color:#edf3f8;font-variant-numeric:tabular-nums}

 .snap-marker{position:absolute;pointer-events:none;transform:translate(-50%,-50%);width:14px;height:14px;border:2px solid #007363;border-radius:50%;box-shadow:0 0 0 2px white;background:radial-gradient(circle,#005a4e 0 2px,transparent 2.5px)}
 .snap-marker span{position:absolute;left:100%;margin-left:4px;bottom:2px;padding:2px 4px;white-space:nowrap;background:#fff;color:#005a4e;border-radius:3px;font:600 12px Arial,sans-serif}
 .snap-marker .flip{left:auto;right:100%;margin:0 4px 0 0}
 .pin{position:absolute;transform:translate(-50%,-50%);border:1px solid white;background:#143046;color:white;border-radius:50%;min-width:24px;padding:.15rem}
 .drawing{user-select:none;-webkit-user-select:none}.overlay .preview line{stroke-dasharray:5 4}.overlay .preview circle{fill:white;stroke:#dd3860;vector-effect:non-scaling-stroke}
 .overlay{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.overlay line{stroke:#dd3860;stroke-width:2;vector-effect:non-scaling-stroke}.overlay circle{fill:#dd3860;stroke:white}.overlay text{font:600 12px sans-serif;text-anchor:middle;fill:#111;stroke:white;stroke-width:3;paint-order:stroke}
 .ruler-reading{color:#83e4d5}.overlay .ruler-guide line{stroke:#008777;stroke-width:1;stroke-dasharray:3 3}.overlay .ruler-guide circle{fill:#008777}
 .dot.excluded{opacity:.5;background:#edf2f3;border-style:dashed}.point-number{position:absolute;left:100%;bottom:65%;color:#172b40;background:#fffffff0;font:600 9px/1.1 Arial,sans-serif;padding:0 1px;pointer-events:none}.rig-list summary{font-size:.9em}

 .importer{display:grid;grid-template-columns:minmax(0,1fr);gap:.75rem}.controls{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}.controls select{max-width:100%}.controls label{display:grid;gap:.25rem}.size{width:6em}.drawing{padding:0;display:block;background:white;border:0;width:100%;line-height:0}.drawing img{width:100%;height:auto;display:block}.dot{position:absolute;padding:0;width:11px;height:11px;border:2px solid #8c4200;border-radius:50%;background:#ffe087;transform:translate(-50%,-50%)}.dot.assigned{background:#a1b6c5;border-color:#314658}.dot.selected,.current{outline:2px solid #009591;background:#8bfff1;color:#102422}.importer label{font-weight:600}
</style>
