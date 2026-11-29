<script lang="ts">
 import type {VwxScene} from './vwx-types';
 import {dimensionLines, fitRigPlan, projectRig, rigDistance, rigMm, rigPlanGeometry, sheetHeight, sheetWidth, snapRigPoint, unprojectRig} from './vwx-rig-plan';
 import type {RigAxis, RigCamera, RigPlanMeasurement, RigXY} from './vwx-rig-plan';

 export let scene:VwxScene;
 export let measurements:RigPlanMeasurement[]=[];
 export let onchange:(items:RigPlanMeasurement[])=>void=()=>{};
 // The parent can supply labels from the unfiltered drawing to preserve its numbering.
 export let pointLabels:Record<string,string>={};
 let svg:SVGSVGElement;
 let mode:'measure'|'pan'='measure', axis:RigAxis='direct', snap=true;
 let camera:RigCamera=fitRigPlan([]);
 let origin:RigXY|undefined, cursor:RigXY|undefined;
 let drag:{id:number; start:RigXY; camera:RigCamera; moved:boolean; pan:boolean}|undefined;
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
 $: geometry=geometryFor(scene);
 $: nextDrawingKey=scene.fileName+'|'+(scene.roofGeometry!==undefined);
 $: if (nextDrawingKey!==drawingKey) {
  drawingKey=nextDrawingKey;
  camera=fitRigPlan(geometry.planFrame.length ? geometry.planFrame : geometry.vertices);
  finish();
 }
 $: marks=geometry.hoists.map(h=>({...h,screen:projectRig(h.p,camera)}));
 $: dimensions=measurements.map((m,i)=>dimensionLines(m,camera,i));
 $: pending=origin&&cursor?dimensionLines({from:origin,to:cursor,axis},camera,dimensions.length):undefined;
 const buttons:{id:RigAxis;label:string}[]=[{id:'direct',label:'Atstumas'},{id:'x',label:'Horizontaliai (X)'},{id:'y',label:'Vertikaliai (Y)'}];
 const mm=(n:number)=>rigMm(n)+' mm';

 function finish(){origin=undefined;cursor=undefined;}
 function fitAll(){
  const ends=measurements.flatMap(m=>[m.from,m.to]);
  camera=fitRigPlan([...geometry.vertices,...geometry.hoists.map(h=>h.p),...ends]);
 }
 function clientPoint(e:PointerEvent|WheelEvent):RigXY|undefined {
  const matrix=svg?.getScreenCTM(); if (!matrix) return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  return {x:p.x,y:p.y};
 }
 function target(sheet:RigXY) {
  const raw=unprojectRig(sheet,camera);
  const screenScale=svg.getScreenCTM()?.a||1;
  return snap?snapRigPoint(raw,9/(camera.scale*screenScale),geometry):raw;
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
  drag={id:e.pointerId,start:p,camera,moved:false,pan:mode==='pan'||e.button===1||e.shiftKey};
 }
 function move(e:PointerEvent) {
  const p=clientPoint(e); if (!p) return;
  if (drag?.id===e.pointerId) {
   const dx=p.x-drag.start.x,dy=p.y-drag.start.y;
   if (Math.hypot(dx,dy)>3) drag.moved=true;
   if (drag.pan||drag.moved){
    camera={...drag.camera,cx:drag.camera.cx-dx/drag.camera.scale,cy:drag.camera.cy+dy/drag.camera.scale};
    cursor=undefined; return;
   }
  }
  if (mode==='measure') cursor=target(p);
 }
 function up(e:PointerEvent) {
  if (!drag||drag.id!==e.pointerId) return;
  const click=!drag.pan&&!drag.moved;
  drag=undefined;
  const p=clientPoint(e);
  if (!click||!p) return;
  place(target(p));
 }
 function place(endpoint:RigXY){
  if (origin) {
   const next={from:origin,to:endpoint,axis};
   if (rigDistance(next)<.01) return;
   onchange([...measurements,next]);
  }
  origin=endpoint;cursor=endpoint;
 }
 function key(e:KeyboardEvent) {
  if (e.key==='Escape'){
   e.preventDefault();e.stopPropagation();finish();
  } else if (e.key==='+'||e.key==='='||e.key==='-'){
   e.preventDefault();zoom(e.key==='-' ? .8 : 1.25);
  } else if(e.key==='Enter' && mode==='measure'){
   e.preventDefault();
   const p=cursor??{x:camera.cx,y:camera.cy};place(target(projectRig(p,camera)));
  } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();
   const step=(e.shiftKey?1:12)/camera.scale;
   const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0;
   const dy=e.key==='ArrowDown'?-step:e.key==='ArrowUp'?step:0;
   if(mode==='pan'){camera={...camera,cx:camera.cx+dx,cy:camera.cy+dy};}
   else{const p=cursor??{x:camera.cx,y:camera.cy};cursor={x:p.x+dx,y:p.y+dy};}
  }
 }
 function exportSvg() {
  if (!svg) return;
  const copy=svg.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll('[data-preview]').forEach(el=>el.remove());
  copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
  copy.setAttribute('width',String(sheetWidth));copy.setAttribute('height',String(sheetHeight));
  const source=new XMLSerializer().serializeToString(copy);
  const url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;
  link.download=scene.fileName.replace(/\.vwx$/i,'')+'-kabinimo-planas.svg';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
 }
</script>

<section aria-label="2D kabinimo planas" class="rig-plan">
 <div class="tools">
  <button type="button" aria-pressed={mode==='measure'} on:click={()=>{mode='measure';}}>Matuoti</button>
  <button type="button" aria-pressed={mode==='pan'} on:click={()=>{mode='pan';finish();}}>Stumti</button>
  <label>Matmuo <select bind:value={axis}>{#each buttons as opt}<option value={opt.id}>{opt.label}</option>{/each}</select></label>
  <label><input type="checkbox" bind:checked={snap}/> Prilipti prie geometrijos</label>
  {#if origin}<button type="button" on:click={finish}>Baigti matavimą (Esc)</button>{/if}
 </div>
 <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions (This drawing editor is keyboard-operable with arrows, Enter, Escape and zoom keys.) -->
 <div class="sheet" class:pan={mode==='pan'} tabindex="0" role="application" aria-label="Kabinimo planas iš viršaus. Matmenį žymėkite pele arba rodyklėmis ir Enter. Esc baigia matavimą."
  on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={()=>drag=undefined}
  on:lostpointercapture={()=>drag=undefined} on:pointerleave={()=>{cursor=undefined;}}
  on:wheel|nonpassive={wheel} on:keydown={key}>
  <svg bind:this={svg} viewBox={'0 0 '+sheetWidth+' '+sheetHeight} role="img" aria-label="Kabinimo taškai ir matmenys iš viršaus">
   <title>{scene.fileName} · Kabinimo planas iš viršaus</title>
   <rect width={sheetWidth} height={sheetHeight} fill="white"/>
   <g transform={'translate('+sheetWidth/2+' '+sheetHeight/2+') scale('+camera.scale+' '+(-camera.scale)+') translate('+(-camera.cx)+' '+(-camera.cy)+')'} stroke-linejoin="round">
    <path d={geometry.paths.context} fill="none" stroke="#c3cbd1" stroke-width=".8" vector-effect="non-scaling-stroke"/>
    <path data-layer="roof" d={geometry.paths.roof} fill="none" stroke="#778998" stroke-width=".8" vector-effect="non-scaling-stroke"><title>Stogo sijos</title></path>
    <path data-layer="truss" d={geometry.paths.truss} fill="none" stroke="#334d62" stroke-width="1.3" vector-effect="non-scaling-stroke"/>
    <path d={geometry.paths.panel} fill="#d9f0ee" stroke="#237d79" stroke-width=".85" vector-effect="non-scaling-stroke"/>
   </g>
   {#each marks as h (h.id)}
    <g transform={'translate('+h.screen.x+' '+h.screen.y+')'}><title>{h.name} · X {mm(h.p.x)} · Y {mm(h.p.y)}</title>
     <circle r="4.9" fill="white" stroke="#17355d" stroke-width="1.15"/>
     <path d="M0 0 H-4.8 A4.8 4.8 0 0 1 0 -4.8 Z M0 0 H4.8 A4.8 4.8 0 0 1 0 4.8 Z" fill="#17355d"/>
     <text x="6" y="-5" font-family="Arial, sans-serif" font-size="9" fill="#17355d" stroke="white" stroke-width="2" paint-order="stroke">{pointLabels[h.id]??h.label}</text>
    </g>
   {/each}
   {#each dimensions as dim}
    {#if dim}
     <path d={dim.extensions} fill="none" stroke="#c73d36" stroke-width=".65"/>
     <path d={dim.path} fill="none" stroke="#b62823" stroke-width="1"/>
     <text x={dim.x} y={dim.y} transform={'rotate('+dim.angle+' '+dim.x+' '+dim.y+')'} text-anchor="middle"
      font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="#ad251c" stroke="white" stroke-width="2.8" paint-order="stroke">{dim.label}</text>
    {/if}
   {/each}
   {#if origin||cursor}
    <g data-preview="true" fill="none" stroke="#c13b34" stroke-width="1.2">
     {#if pending}<path d={pending.path+pending.extensions} stroke-dasharray="4 2"/><text x={pending.x} y={pending.y} font-family="Arial" font-size="11" fill="#ae271e" stroke="white" stroke-width="2" paint-order="stroke">{pending.label}</text>{/if}
     {#if cursor}<circle cx={projectRig(cursor,camera).x} cy={projectRig(cursor,camera).y} r="4"/>{/if}
     {#if origin}<circle cx={projectRig(origin,camera).x} cy={projectRig(origin,camera).y} r="3" fill="#b62823"/>{/if}
    </g>
   {/if}
   <g font-family="Arial, sans-serif" font-size="10" fill="#384956">
    <rect x="0" y={sheetHeight-20} width={sheetWidth} height="20" fill="#fff" fill-opacity=".92"/>
    <text x="10" y={sheetHeight-6}>{scene.fileName} · Planas iš viršaus</text>
    <text x={sheetWidth-10} y={sheetHeight-6} text-anchor="end">Matmenys, mm</text>
   </g>
  </svg>
 </div>
 <div class="tools">
  <button type="button" aria-label="Mažinti planą" on:click={()=>zoom(.8)}>−</button>
  <button type="button" aria-label="Didinti planą" on:click={()=>zoom(1.25)}>+</button>
  <button type="button" on:click={fitAll}>Sutalpinti visą planą</button>
  <button type="button" disabled={!geometry.focus.length} on:click={()=>camera=fitRigPlan(geometry.focus)}>Sutalpinti ekranus ir taškus</button>
  <button type="button" on:click={exportSvg}>Eksportuoti SVG</button>
 </div>
 {#if measurements.length}
  <details>
   <summary>Išmatuoti atstumai ({measurements.length})</summary>
   <div class="scroll"><table>
    <thead><tr><th>Nr.</th><th>ΔX</th><th>ΔY</th><th>Atstumas plane</th><th></th></tr></thead>
    <tbody>{#each measurements as m,i}
     <tr><td>{i+1}</td><td>{mm(Math.abs(m.to.x-m.from.x))}</td><td>{mm(Math.abs(m.to.y-m.from.y))}</td><td>{mm(Math.hypot(m.to.x-m.from.x,m.to.y-m.from.y))}</td>
      <td><button type="button" aria-label={'Pašalinti '+(i+1)+' matmenį'} on:click={()=>onchange(measurements.filter((_,j)=>j!==i))}>Pašalinti</button></td>
     </tr>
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
 .sheet{background:white;border:1px solid #8796a0;cursor:crosshair;touch-action:none;min-width:0}
 .sheet:focus-visible{outline:2px solid #69d9cf}.pan{cursor:grab}.pan:active{cursor:grabbing}
 svg{display:block;width:100%;height:auto;user-select:none}
 summary{cursor:pointer}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:.83rem}
 th,td{text-align:left;padding:.3rem .55rem;border-bottom:1px solid #374956}
</style>
