<script lang="ts">
 import type {VwxScene} from './vwx-types';
 import {dimensionLines, fitRigPlan, groupRigPlanMeasurements, projectRig, rigDistance, rigMm, rigModelProjections, rigPlanGeometry, sheetHeight, sheetWidth, snapRigPoint, unprojectRig} from './vwx-rig-plan';
 import type {RigAxis, RigCamera, RigPlanMeasurement, RigXY} from './vwx-rig-plan';
 import {vwxRigPointRoles, type VwxRigPointRole} from './vwx-screen-rig';
 import {rigMarkerStyle,rigPointLabel,rigRoleName,rigRoleCounts} from './vwx-rig-marker';
 import {layoutRigLabels} from './vwx-rig-labels';
 import type {Screen} from './project';
 import type {RigManualPoint} from './vwx-view';
 import {vwxRigDatumLayouts, type VwxRigAxis} from './vwx-rig-datum';
 import {centerSnap,lockedPoint,snapLabels,snapRadiusPx,type AxisSegment,type SnapHit,type SnapDirection} from './plan-snap';
 import {rememberMeasurement} from './measurement-undo';
 import VwxRigDatum from './VwxRigDatum.svelte';
 import RigOverlay from './RigOverlay.svelte';
 import VwxRigSymbol from './VwxRigSymbol.svelte';

 export let scene:VwxScene;
 export let focusId='';
 export let focusPoints:RigXY[]|undefined=undefined;
 export let measurements:RigPlanMeasurement[]=[];
 export let modelMeasurements:{from:string;to:string}[]=[];
 export let onchange:(items:RigPlanMeasurement[])=>void=()=>{};
 // The parent can supply labels from the unfiltered drawing to preserve its numbering.
 export let pointLabels:Record<string,string>={};
 export let pointRoles:ReadonlyMap<string,VwxRigPointRole>|undefined=undefined;
 export let screens:Screen[]=[];
 export let countsByScreen:Map<string,number>=new Map();
 let tools:HTMLDivElement;
 export function startMarking(id:string){
  if(!screens.some(s=>s.id===id))return;
  screenId=id;removeMark=false;sheetVisible=true;selectMode('mark');
  tools?.scrollIntoView({block:'start'});
 }
 export let manualPoints:RigManualPoint[]=[];
 export let pointOwners:Record<string,string>={};
 export let onmark:(id:string|undefined,p:RigXY,screenId:string,remove:boolean)=>void=()=>{};
 export let axes:VwxRigAxis[]=[];
 export let onaxeschange:(items:VwxRigAxis[])=>void=()=>{};
 let datumControls:VwxRigDatum;
 let excludedDatumIds:string[]=[];
 let screenId='', removeMark=false, sheetVisible=true;
 let svg:SVGSVGElement;
 type Mode='measure'|'datum'|'mark';
 let mode:Mode='measure', axis:RigAxis='direct', snap=true;
 let camera:RigCamera=fitRigPlan([]);
 type MeasurementEdit=
  | {kind:'start'; id:string}
  | {kind:'chain'; items:RigPlanMeasurement[]; origin?:RigXY; chainId?:string; axis:RigAxis}
  | {kind:'datum'; items:VwxRigAxis[]; selected:string};
 let history:MeasurementEdit[]=[];
 let chainId:string|undefined;
 let pointerSheet:RigXY|undefined,shiftHeld=false;
 let targetHit:SnapHit|undefined;
 let snapDirection:SnapDirection='both';
 $: centers=geometry.hoists.map(h=>h.p);
 $: beamAxes=[...geometry.beamAxes,...axes.map((a):AxisSegment=>a.orientation==='vertical'
  ?[{x:a.position,y:camera.cy-sheetHeight/camera.scale},{x:a.position,y:camera.cy+sheetHeight/camera.scale}]
  :[{x:camera.cx-sheetWidth/camera.scale,y:a.position},{x:camera.cx+sheetWidth/camera.scale,y:a.position}])];
 let baseScale=.05;
 let origin:RigXY|undefined, cursor:RigXY|undefined;
 let drag:{id:number; start:RigXY; camera:RigCamera; panning:boolean}|undefined;
 let drawingKey:string|undefined;
 let renderedScene:VwxScene|undefined, renderedGeometry:ReturnType<typeof rigPlanGeometry>;
 function sameRows<T>(left:readonly T[]|undefined,right:readonly T[]|undefined){
  return left===right || (!!left && !!right && left.length===right.length && left.every((row,i)=>row===right[i]));
 }
 function geometryFor(next:VwxScene){
  if (!renderedScene || !sameRows(renderedScene.panels,next.panels) || !sameRows(renderedScene.objects,next.objects) ||
    !sameRows(renderedScene.roofGeometry,next.roofGeometry)) renderedGeometry=rigPlanGeometry(next);
  renderedScene=next;
  return renderedGeometry;
 }
 $: modelGeometry=geometryFor(scene);
 $: manualMarks=manualPoints.map((p,i)=>({id:p.id,name:'Rankinis taškas',label:'R'+(i+1),p:{x:p.x,y:p.y}}));
 $: geometry=manualMarks.length?{...modelGeometry,hoists:[...modelGeometry.hoists,...manualMarks],focus:[...modelGeometry.focus,...manualMarks.map(m=>m.p)]}:modelGeometry;
 $: if (!screens.some(s=>s.id===screenId)) screenId=screens[0]?.id??'';
 $: nextDrawingKey=scene.fileName+'|'+(scene.roofGeometry!==undefined)+'|'+focusId;
 $: if (nextDrawingKey!==drawingKey) {
  drawingKey=nextDrawingKey;
  if(focusId&&screens.some(s=>s.id===focusId))screenId=focusId;
  camera=fitRigPlan(focusPoints?.length?focusPoints:[...(geometry.planFrame.length ? geometry.planFrame : geometry.vertices),...manualMarks.map(m=>m.p)]);
  baseScale=camera.scale;
  finish();
 }
 $: roles=pointRoles??vwxRigPointRoles(scene);
 $: legend=rigRoleCounts(geometry.hoists,roles);
 $: filenameLimit=Math.floor((sheetWidth-legend.length*145-245)/6);
 $: footerName=scene.fileName.length>filenameLimit?scene.fileName.slice(0,filenameLimit-1)+'…':scene.fileName;
 $: marks=geometry.hoists.map(h=>{
  const role=roles.get(h.id)??'other';
  return {...h,role,caption:rigPointLabel(role,pointLabels[h.id]??h.label),screen:projectRig(h.p,camera)};
 }).sort((a,b)=>Number(a.role==='video')-Number(b.role==='video')||Number(a.role==='suggested-video')-Number(b.role==='suggested-video'));
 $: ownerNames=new Map(screens.map(s=>[s.id,s.name]));
 $: datumLayouts=vwxRigDatumLayouts(axes,marks,camera);
 $: groups=groupRigPlanMeasurements(measurements);
 $: activeIndex=chainId ? groups.findIndex(g=>g.chainId===chainId) : -1;
 $: activeName=groupName(activeIndex<0?groups.length:activeIndex);
 $: nextPoint=origin?(groups[activeIndex]?.measurements.length??0)+2:1;
 $: labelOffsets=layoutRigLabels(marks);
 $: projections=rigModelProjections(scene,modelMeasurements,measurements);
 $: dimensions=[...measurements,...projections].map((m,i)=>dimensionLines(m,camera,i));
 $: pending=origin&&cursor?dimensionLines({from:origin,to:cursor,axis},camera,measurements.length):undefined;
 const buttons:{id:RigAxis;label:string}[]=[{id:'direct',label:'Atstumas'},{id:'x',label:'Horizontaliai (X)'},{id:'y',label:'Vertikaliai (Y)'}];
 const mm=(n:number)=>rigMm(n)+' mm';

 function groupName(index:number){
  let name='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26)) name=String.fromCharCode(65+(n-1)%26)+name;
  return name;
 }
 function finish(){
  const last=history.at(-1);
  if(last?.kind==='start'&&last.id===chainId)history=history.slice(0,-1);
  origin=undefined;cursor=undefined;chainId=undefined;pointerSheet=undefined;targetHit=undefined;
 }
 export function finishEditing(){
  if(mode==='measure'&&origin){finish();return true;}
  if(mode==='datum')return datumControls?.finish()??false;
  return false;
 }
 function selectMode(next:Mode){if(next!==mode){finishEditing();finish();mode=next;}}
 function rememberChain(){
  history=rememberMeasurement(history,{kind:'chain',items:measurements,origin,chainId,axis});
 }
 function changeAxes(items:VwxRigAxis[],selected:string){
  history=rememberMeasurement(history,{kind:'datum',items:axes,selected});
  onaxeschange(items);
 }
 export function undoMeasurement():boolean{
  const step=history.at(-1);
  if(!step||mode==='mark')return false;
  history=history.slice(0,-1);
  pointerSheet=undefined;targetHit=undefined;
  if(step.kind==='start'){
   finish();
  }else if(step.kind==='chain'){
   selectMode('measure');
   origin=step.origin;cursor=origin;chainId=step.chainId;axis=step.axis;
   if(measurements!==step.items)onchange(step.items);
  }else{
   selectMode('datum');
   onaxeschange(step.items);
   datumControls?.selectAxis(step.selected);
  }
  return true;
 }
 function removeSegment(index:number){
  selectMode('measure');
  rememberChain();
  const id=measurements[index].chainId;
  const splitId=crypto.randomUUID();
  if(id===chainId)finish();
  onchange(measurements.flatMap((m,i)=>i===index?[]:[id&&m.chainId===id&&i>index?{...m,chainId:splitId}:m]));
 }
 function fitAll(){
  const ends=[...measurements,...projections].flatMap(m=>[m.from,m.to]);
  camera=fitRigPlan([...geometry.vertices,...geometry.hoists.map(h=>h.p),...ends]);
 }
 function clientPoint(e:PointerEvent|WheelEvent):RigXY|undefined {
  const matrix=svg?.getScreenCTM(); if (!matrix) return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  return {x:p.x,y:p.y};
 }
 function markAt(sheet:RigXY){
  let nearest:typeof marks[number]|undefined;
  let max=9/(svg.getScreenCTM()?.a||1);
  for(const mark of marks){
   const d=Math.hypot(mark.screen.x-sheet.x,mark.screen.y-sheet.y);
   if(d<=max){max=d;nearest=mark;}
  }
  return nearest;
 }
 function snapCaption(hit:SnapHit){
  if(hit.kind==='beam'&&hit.axes?.length){
   const [a,b]=hit.axes[0],dx=Math.abs(b.x-a.x),dy=Math.abs(b.y-a.y);
   if(dx<=.05*dy)return 'Vertikali sijos ašis';
   if(dy<=.05*dx)return 'Horizontali sijos ašis';
  }
  return snapLabels[hit.kind];
 }
 function target(sheet:RigXY,lock=false) {
  const raw=unprojectRig(sheet,camera);
  const screenScale=svg.getScreenCTM()?.a||1;
  const tolerance=snapRadiusPx/(camera.scale*screenScale);
  const lockOrigin=lock&&mode==='measure'?origin:undefined;
  const hit=snap&&mode==='measure'?centerSnap(raw,tolerance,centers,beamAxes,lockOrigin,geometry.beamJunctions,snapDirection):undefined;
  targetHit=hit;
  if(hit)return hit.point;
  if(lockOrigin)return lockedPoint(raw,lockOrigin);
  if(mode==='measure'&&snapDirection!=='both')return raw;
  return snap?snapRigPoint(raw,tolerance,geometry):raw;
 }
 // Recompute the same target for hover and click when a view or modifier changes.
 $: if(pointerSheet && svg && !drag?.panning){
  camera;geometry;centers;beamAxes;snap;snapDirection;mode;origin;
  cursor=target(pointerSheet,shiftHeld);
 }
 function zoom(factor:number,center={x:sheetWidth/2,y:sheetHeight/2}) {
  const before=unprojectRig(center,camera);
  const scale=Math.max(.000001,Math.min(120,camera.scale*factor));
  camera={cx:before.x-(center.x-sheetWidth/2)/scale,cy:before.y+(center.y-sheetHeight/2)/scale,scale};
 }
 function wheel(e:WheelEvent) {
  const p=clientPoint(e); if (!p) return;
  e.preventDefault(); zoom(Math.exp(-Math.max(-180,Math.min(180,e.deltaY))*.003),p);
 }
 function down(e:PointerEvent) {
  if (e.button>1||drag) return;
  const p=clientPoint(e); if (!p) return;
  const area=e.currentTarget as HTMLElement;
  area.focus({preventScroll:true}); area.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,start:p,camera,panning:e.button===1};
 }
 function move(e:PointerEvent) {
  const p=clientPoint(e); if (!p) return;
  if (drag?.id===e.pointerId) {
   const dx=p.x-drag.start.x,dy=p.y-drag.start.y;
   if (Math.hypot(dx,dy)>3) drag.panning=true;
   if (drag.panning){
    camera={...drag.camera,cx:drag.camera.cx-dx/drag.camera.scale,cy:drag.camera.cy+dy/drag.camera.scale};
    pointerSheet=undefined;cursor=undefined; return;
   }
  }
  pointerSheet=p;
  shiftHeld=e.shiftKey;
 }
 function up(e:PointerEvent) {
  if (!drag||drag.id!==e.pointerId) return;
  const click=!drag.panning;
  drag=undefined;
  const p=clientPoint(e);
  if (!click||!p) return;
  selectPoint(p,e.shiftKey);
 }
 function selectPoint(sheet:RigXY,lock:boolean){
  const endpoint=target(sheet,lock);
  if(mode==='datum'){datumControls?.place(endpoint,markAt(sheet)?.id);return;}
  if(mode==='mark'){
   const hit=markAt(sheet);
   if(!removeMark||hit)onmark(hit?.id,hit?.p??endpoint,screenId,removeMark);
   return;
  }
  if(mode==='measure')place(endpoint);
 }
 function place(endpoint:RigXY){
  if(!origin){
   chainId=crypto.randomUUID();
   history=rememberMeasurement(history,{kind:'start',id:chainId});
  }else{
   const segment={from:origin,to:endpoint,axis,chainId};
   if(rigDistance(segment)<.01)return;
   rememberChain();
   onchange([...measurements,segment]);
  }
  origin=endpoint;cursor=endpoint;
 }
 function updateShift(e:KeyboardEvent){
  if(e.key==='Shift')shiftHeld=e.shiftKey;
 }
 function key(e:KeyboardEvent) {
  updateShift(e);
  if (e.key==='Escape'){
   if(finishEditing()){e.preventDefault();e.stopPropagation();}
  } else if (e.key==='+'||e.key==='='||e.key==='-'){
   e.preventDefault();zoom(e.key==='-' ? .8 : 1.25);
  } else if(e.key==='Enter'){
   e.preventDefault();
   const p=cursor??{x:camera.cx,y:camera.cy};selectPoint(projectRig(p,camera),e.shiftKey);
  } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   const step=(e.shiftKey?1:12)/camera.scale;
   const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;
   const dy=e.key==='ArrowDown'?-step:e.key==='ArrowUp'?step:0;
   const p=cursor??{x:camera.cx,y:camera.cy};
   pointerSheet=undefined;targetHit=undefined;cursor={x:p.x+dx,y:p.y+dy};
  }
 }
</script>

<section aria-label="2D kabinimo planas" class="rig-plan">
 <div class="tools" bind:this={tools}>
  <button type="button" aria-pressed={mode==='mark'} on:click={()=>selectMode('mark')}>Kabinimo taškai</button>
  <button type="button" aria-pressed={mode==='datum'} on:click={()=>selectMode('datum')}>Matmenys nuo ašies</button>
  <button type="button" aria-pressed={mode==='measure'} on:click={()=>selectMode('measure')}>Matuoti</button>
  {#if mode!=='mark'}<button type="button" disabled={!history.length} aria-keyshortcuts="Control+Z Meta+Z" title="Atšaukti (Ctrl+Z / ⌘Z)" on:click={undoMeasurement}>Atšaukti</button>{/if}
  <button type="button" class="hide-plan" aria-expanded={sheetVisible} on:click={()=>sheetVisible=!sheetVisible}>{sheetVisible?'Slėpti planą':'Rodyti planą'}</button>
 </div>
 <div class="tools" hidden={!sheetVisible}>
  {#if mode==='mark'}
   <label>Priskirta ekranui <select aria-label="Taškų priskyrimas ekranui" bind:value={screenId} disabled={!screens.length}><option value="" disabled>Pasirinkite ekraną</option>{#each screens as screen (screen.id)}<option value={screen.id}>{screen.name} · {countsByScreen.get(screen.id)??0} tšk.</option>{/each}</select></label>
   <label><input type="checkbox" bind:checked={removeMark}/> Trinti taškus</label>
   <small>{removeMark?'Spustelėkite šalinamą tašką.':!screens.length?'Spustelėkite planą, kad pridėtumėte tašką.':'Spustelėkite tašką, kad priskirtumėte jį ekranui. Spustelėję dar kartą panaikinsite priskyrimą. Tuščioje vietoje pridėsite tašką.'}</small>
  {/if}
  {#if mode==='measure'}<label>Matmuo <select bind:value={axis}>{#each buttons as opt}<option value={opt.id}>{opt.label}</option>{/each}</select></label>
   <span>Matavimas {activeName} · {activeName}{nextPoint}</span>
   <button type="button" disabled={!origin} on:click={finish}>Naujas matavimas (Esc)</button>
  {/if}
  <label><input type="checkbox" bind:checked={snap}/> Prilipti prie geometrijos</label>
  {#if mode==='measure'}
   {#if snap}<label>Sijos ašis <select aria-label="Sijos ašis" bind:value={snapDirection}>
    <option value="both">Abi</option><option value="vertical">Vertikali</option><option value="horizontal">Horizontali</option>
   </select></label>{/if}
   <small>Shift – tiesi linija</small>
  {/if}
 </div>
 <VwxRigDatum bind:this={datumControls} enabled={sheetVisible&&mode==='datum'} {axes} {marks} onchange={changeAxes} bind:excludedIds={excludedDatumIds}/>
 <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions (This drawing editor is keyboard-operable with arrows, Enter, Escape and zoom keys.) -->
 <div hidden={!sheetVisible} class="sheet" class:dragging={drag?.panning} tabindex="0" role="application" aria-label="Kabinimo planas iš viršaus. Matmenį žymėkite pele arba rodyklėmis ir Enter. Esc baigia matavimą."
  on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={()=>drag=undefined}
  on:lostpointercapture={()=>drag=undefined} on:pointerleave={()=>{cursor=undefined;pointerSheet=undefined;}}
  on:wheel|nonpassive={wheel} on:keydown={key} on:keyup={updateShift}>
  <svg data-vwx-rig-plan bind:this={svg} viewBox={'0 0 '+sheetWidth+' '+sheetHeight} role="img" aria-label="Kabinimo taškai ir matmenys iš viršaus">
   <desc>{scene.fileName} · Kabinimo planas iš viršaus</desc>
   <rect width={sheetWidth} height={sheetHeight} fill="white"/>
   <g transform={'translate('+sheetWidth/2+' '+sheetHeight/2+') scale('+camera.scale+' '+(-camera.scale)+') translate('+(-camera.cx)+' '+(-camera.cy)+')'} stroke-linejoin="round">
    <path d={geometry.paths.context} fill="none" stroke="#c3cbd1" stroke-width=".8" vector-effect="non-scaling-stroke"/>
    <path data-layer="roof" d={geometry.paths.roof} fill="none" stroke="#778998" stroke-width=".8" vector-effect="non-scaling-stroke"><title>Stogo sijos</title></path>
    <path data-layer="truss" d={geometry.paths.truss} fill="none" stroke="#334d62" stroke-width="1.3" vector-effect="non-scaling-stroke"/>
    <path d={geometry.paths.panel} fill="#d9f0ee" stroke="#237d79" stroke-width=".85" vector-effect="non-scaling-stroke"/>
   </g>
   <RigOverlay layouts={datumLayouts} width={sheetWidth} height={sheetHeight}/>
   {#each marks as h (h.id)}
    {@const offset=labelOffsets.get(h.id)??{x:8,y:-7,left:false}}
    {@const color=rigMarkerStyle[h.role].color}
    <g data-rig-role={h.role} data-rig-id={h.id} data-owner-screen={pointOwners[h.id]} opacity={mode==='datum'&&excludedDatumIds.includes(h.id)?0.45:1} transform={'translate('+h.screen.x+' '+h.screen.y+')'}><title>{h.caption} · {rigRoleName(h.role)} · {pointOwners[h.id] ? (ownerNames.get(pointOwners[h.id])??'')+' · ' : ''}{h.name} · X {mm(h.p.x)} · Y {mm(h.p.y)}</title>
     {#if Math.abs(offset.y)>14}<line x1="0" y1="0" x2={offset.x} y2={offset.y-4} stroke={color} stroke-width=".65"/>{/if}
     <VwxRigSymbol role={h.role}/>
     <text x={offset.x} y={offset.y} text-anchor={offset.left?'end':'start'} font-family="Arial, sans-serif" font-size="10.5"
      font-weight={h.role==='other'?'500':'700'} fill={color} stroke="white" stroke-width="2.8" paint-order="stroke">{h.caption}</text>
    </g>
   {/each}
   {#each groups as group,g}
    {@const name=groupName(g)}
    {#each [group.measurements[0].from,...group.measurements.map(m=>m.to)] as point,i}
     {@const pos=projectRig(point,camera)}
     <g data-chain-point={name+(i+1)} transform={'translate('+pos.x+' '+pos.y+')'} fill="#a02922">
      <circle r="2"/><text x="4" y="12" font-family="Arial, sans-serif" font-size="9" stroke="white" stroke-width="2" paint-order="stroke">{name}{i+1}</text>
     </g>
    {/each}
   {/each}
   {#each dimensions as dim,i}
    {@const model=projections[i-measurements.length]}
    {@const ink=model?'#475c73':'#b62823'}
    <g data-model-xy={model?true:undefined}>
     {#if model}<title>Modelio XY · {model.name}</title>{/if}
     {#if dim}
      <path d={dim.extensions} fill="none" stroke={ink} stroke-width=".65"/>
      <path d={dim.path} fill="none" stroke={ink} stroke-width="1"/>
      <text x={dim.x} y={dim.y} transform={'rotate('+dim.angle+' '+dim.x+' '+dim.y+')'} text-anchor="middle"
       font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill={ink} stroke="white" stroke-width="2.8" paint-order="stroke">{model?'Modelio XY · ':''}{dim.label}</text>
     {:else if model}
      {@const pos=projectRig(model.from,camera)}
      <circle cx={pos.x} cy={pos.y} r="4" fill="none" stroke={ink}/>
      <text x={pos.x+7} y={pos.y+14} font-family="Arial, sans-serif" font-size="10" font-weight="bold"
       fill={ink} stroke="white" stroke-width="2.8" paint-order="stroke">Modelio XY · 0</text>
     {/if}
    </g>
   {/each}
   {#if origin||cursor}
    <g data-preview="true" fill="none" stroke="#c13b34" stroke-width="1.2">
     {#if pending}<path d={pending.path+pending.extensions} stroke-dasharray="4 2"/><text x={pending.x} y={pending.y} font-family="Arial" font-size="11" fill="#ae271e" stroke="white" stroke-width="2" paint-order="stroke">{pending.label}</text>{/if}
     {#if cursor && snap && targetHit && mode==='measure'}
      {@const pos=projectRig(cursor,camera)}
      <g data-snap={targetHit.kind} transform={'translate('+pos.x+' '+pos.y+')'} pointer-events="none">
       {#each targetHit.axes??[] as [a,b]}
        <g transform={'rotate('+Math.atan2(a.y-b.y,b.x-a.x)*180/Math.PI+')'} data-axis-guide>
         <path d="M-19 0H19" stroke="white" stroke-width="4"/><path d="M-19 0H19" stroke="#007363" stroke-width="1.8"/>
        </g>
       {/each}
       <circle r="7" stroke="white" stroke-width="4"/><circle r="7" stroke="#007363" stroke-width="2"/>
       <path d="M-4 0H4 M0 -4V4" stroke="#007363"/>
       <text x={pos.x>sheetWidth-155?-12:12} y={pos.y<19?18:-10} text-anchor={pos.x>sheetWidth-155?'end':'start'} font-family="Arial" font-size="12" font-weight="bold" fill="#005a4e" stroke="white" stroke-width="3" paint-order="stroke">{snapCaption(targetHit)}</text>
      </g>
     {:else if cursor}<circle cx={projectRig(cursor,camera).x} cy={projectRig(cursor,camera).y} r="4"/>{/if}
     {#if origin}<circle cx={projectRig(origin,camera).x} cy={projectRig(origin,camera).y} r="3" fill="#b62823"/>{/if}
    </g>
   {/if}
   <g font-family="Arial, sans-serif" font-size="10" fill="#384956">
    <rect x="0" y={sheetHeight-23} width={sheetWidth} height="23" fill="#fff" fill-opacity=".96"/>
    {#each legend as item,i (item.role)}
     <g data-legend-role={item.role} transform={'translate('+(16+145*i)+' '+(sheetHeight-12)+')'}>
      <VwxRigSymbol role={item.role}/>
      <text x="12" y="4" font-size="13" font-weight="600">{rigRoleName(item.role)} · {item.count}</text>
     </g>
    {/each}
    <text x={legend.length*145+14} y={sheetHeight-7}>{footerName} · Planas iš viršaus</text>
    <text x={sheetWidth-10} y={sheetHeight-6} text-anchor="end">Matmenys, mm</text>
   </g>
  </svg>
 </div>
 <div class="tools" hidden={!sheetVisible}>
  <button type="button" aria-label="Mažinti planą" on:click={()=>zoom(.8)}>−</button>
  <output aria-label="Plano mastelis">{Math.round(100*camera.scale/baseScale)} %</output>
  <button type="button" aria-label="Didinti planą" on:click={()=>zoom(1.25)}>+</button>
  <button type="button" on:click={fitAll}>Sutalpinti visą planą</button>
  <button type="button" disabled={!geometry.focus.length} on:click={()=>camera=fitRigPlan(geometry.focus)}>Sutalpinti ekranus ir taškus</button>
 </div>
 {#if measurements.length}
  <details>
   <summary>Išmatuoti atstumai ({measurements.length})</summary>
   <div class="scroll"><table>
    <thead><tr><th>Atkarpa</th><th>ΔX</th><th>ΔY</th><th>Pažymėtas matmuo</th><th></th></tr></thead>
    <tbody>{#each groups as group,g}
     {@const name=groupName(g)}
     {#each group.measurements as m,i}
      {@const label=name+(i+1)+'–'+name+(i+2)}
      <tr><th scope="row">{label}</th><td>{mm(Math.abs(m.to.x-m.from.x))}</td><td>{mm(Math.abs(m.to.y-m.from.y))}</td><td>{mm(rigDistance(m))}</td>
       <td><button type="button" aria-label={'Pašalinti '+label} on:click={()=>removeSegment(group.indices[i])}>Pašalinti</button></td>
      </tr>
     {/each}
    {/each}</tbody>
   </table></div>
  </details>
 {/if}
</section>

<style>
 .rig-plan{display:grid;gap:.65rem;min-width:0}
 .tools{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center}
 .tools label{display:inline-flex;align-items:center;gap:.4rem;font-size:.83rem}
 button,select{background:#263340;border:1px solid #455664;color:#e2edf2;border-radius:5px;padding:.45rem .65rem;font:inherit;font-size:.82rem;cursor:pointer}
 button[aria-pressed=true]{background:#68dbce;color:#102927;border-color:#68dbce}
 button:disabled{opacity:.55;cursor:default}
 [hidden]{display:none}.tools .hide-plan{margin-left:auto}.tools small{color:#afc2ce}.tools output{min-width:3.5rem;text-align:center;font-size:.82rem}
 .sheet{background:white;border:1px solid #8796a0;cursor:crosshair;touch-action:none;min-width:0}
 .sheet:focus-visible{outline:2px solid #69d9cf}.sheet.dragging{cursor:grabbing}
 svg{display:block;width:100%;height:auto;user-select:none}
 summary{cursor:pointer}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:.83rem}
 th,td{text-align:left;padding:.3rem .55rem;border-bottom:1px solid #374956}
</style>
