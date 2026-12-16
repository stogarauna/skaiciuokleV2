<script lang="ts">
 import type {Screen} from './project.ts';
 import {cabinetPositions} from './mixed-panels.ts';
 import type {Box,MapItem} from './map-layout.ts';
 import {snapRegion,sourceRegions} from './screen-parts.ts';

 export let screen:Screen;
 export let picked:MapItem;
 export let oncut:(box:Box)=>void;
 export let ondropPart:(index:number,x:number,y:number,free:boolean)=>boolean;

 type Point={c:number;r:number};
 let grid:SVGSVGElement;
 let gesture:{id:number;start:Point;end:Point;screen:Screen}|undefined;
 let hover:Point|undefined;
 $: cells=cabinetPositions(screen);
 $: regions=sourceRegions(screen);
 $: selected=picked.part?.index;
 $: if(gesture && screen!==gesture.screen)gesture=undefined;
 $: box=gesture?between(screen,gesture.start,gesture.end):undefined;
 $: focus=box??(selected!==undefined?regions[selected]:undefined);
 $: aspect=Math.max(.5,Math.min(7,screen.cols*screen.panel.resX/(screen.rows*screen.panel.resY)));

 function between(screen:Screen,a:Point,b:Point){
  return snapRegion(screen,{x:Math.min(a.c,b.c),y:Math.min(a.r,b.r),
   width:Math.abs(a.c-b.c)+1,height:Math.abs(a.r-b.r)+1});
 }
 function point(event:PointerEvent){
  const rect=grid.getBoundingClientRect();
  return {
   c:Math.max(0,Math.min(screen.cols-1,Math.floor((event.clientX-rect.left)*screen.cols/rect.width))),
   r:Math.max(0,Math.min(screen.rows-1,Math.floor((event.clientY-rect.top)*screen.rows/rect.height)))
  };
 }
 function start(event:PointerEvent){
  if(gesture||event.button!==0)return;
  event.preventDefault();
  const start=point(event);
  gesture={id:event.pointerId,start,end:start,screen};
  grid.setPointerCapture(event.pointerId);
 }
 function move(event:PointerEvent){
  hover=point(event);
  if(gesture?.id===event.pointerId)gesture={...gesture,end:hover};
 }
 function end(event:PointerEvent){
  if(gesture?.id!==event.pointerId)return;
  const {start}=gesture;
  gesture=undefined;
  const index=regions.findIndex(p=>start.c>=p.x&&start.c<p.x+p.width&&start.r>=p.y&&start.r<p.y+p.height);
  if(selected!==undefined && index>=0 && ondropPart(index,event.clientX,event.clientY,event.altKey))return;
  oncut(between(screen,start,point(event)));
 }
 function cancel(){gesture=undefined;hover=undefined;}
</script>

<svelte:window on:keydown={event=>{if(event.key==='Escape')cancel();}}/>
<section aria-label="Rankinis ekrano dalijimas">
 <div class="summary">
  <strong>{screen.name} · {screen.cols} × {screen.rows}</strong>
  {#if focus}
   <span>Stulpeliai {focus.x+1}–{focus.x+focus.width} · eilės {focus.y+1}–{focus.y+focus.height} · {focus.width*screen.panel.resX} × {focus.height*screen.panel.resY} px</span>
  {:else if hover}
   <span>Stulpelis {hover.c+1} · eilė {hover.r+1}</span>
  {/if}
 </div>
 <div class="source">
  <svg bind:this={grid} viewBox={'0 0 '+screen.cols+' '+screen.rows} preserveAspectRatio="none"
   style={'aspect-ratio:'+aspect+';width:min(100%,'+aspect*244+'px)'}
   role="group" aria-label="Pažymėti paneles išklotinėje"
   on:pointerdown={start} on:pointermove={move} on:pointerup={end} on:pointercancel={cancel}
   on:lostpointercapture={cancel} on:pointerleave={()=>hover=undefined}>
   {#each cells as cell}
    <rect x={cell.c} y={cell.r} width={cell.span} height="1" fill={picked.color} fill-opacity=".29" stroke="#648395" stroke-width="1" vector-effect="non-scaling-stroke"/>
   {/each}
   {#each regions as part,i}
    <rect x={part.x} y={part.y} width={part.width} height={part.height} fill="none" stroke="#b3c9d6" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
    {#if regions.length>1}
     <text x={part.x+part.width/2} y={part.y+part.height/2} text-anchor="middle" dominant-baseline="central"
      font-size={Math.min(part.width*.6,part.height*.68,Math.max(screen.cols/38,.48))} fill="#fff">{i+1}</text>
    {/if}
   {/each}
   {#if focus}
    <rect x={focus.x} y={focus.y} width={focus.width} height={focus.height} fill="#76fce0" fill-opacity=".22"
     stroke="#81ffe3" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
   {/if}
  </svg>
 </div>
 <p>Apibrėžk paneles tinklelyje. OUT lange tempk pažymėtą dalį arba įrašyk X ir Y nuo viršutinio kairiojo kampo.</p>
</section>
<style>
 section{margin-top:12px;border:1px solid #3c5261;border-radius:7px;overflow:hidden;background:#101922}
 .summary{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding:9px 12px;color:#dcebf0;font-size:.86rem}
 .summary strong{overflow-wrap:anywhere}
 .summary span{color:#8eebd8;font: .8rem monospace}
 .source{padding:10px 12px;display:grid;place-items:center;background:#0b1219}
 svg{display:block;height:auto;touch-action:none;user-select:none;cursor:crosshair;outline:1px solid #87a6b0;min-height:60px}
 p{margin:0;padding:9px 12px;color:#bbceda;font-size:.82rem}
</style>
