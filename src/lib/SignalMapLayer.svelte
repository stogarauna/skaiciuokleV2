<script lang="ts">
 import RouteLayer from './RouteLayer.svelte';
 import RouteMarkers from './RouteMarkers.svelte';
 import {signalColors} from './route-colors';
 import {signalOutputs} from './signal-output.ts';
 import {mapItemKey,type MapItem,type MapSettings} from './map-layout.ts';
 import type {Screen} from './project.ts';

 export let items:MapItem[];
 export let size:MapSettings;
 const plans=new WeakMap<Screen,ReturnType<typeof signalOutputs>>();
 function routes(screen:Screen,index?:number){
  let plan=plans.get(screen);
  if(!plan){
   plan=signalOutputs(screen);
   plans.set(screen,plan);
  }
  if(index!==undefined && plan.parts.length>1)return plan.parts.slice(index,index+1);
  return plan.parts;
 }
</script>

<svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none" aria-label="Komutacija išvestyje" class="overlay">
 <RouteMarkers colors={signalColors} markerId="map"/>
 {#each items as item (mapItemKey(item))}
  {@const screen=item.screen}
  {@const panel=screen.panel}
  {@const height=Math.max(.35,Math.min(3,panel.heightM/panel.widthM))}
  <svg x={item.x} y={item.y} width={item.width} height={item.height}
   viewBox={`${item.part?.sourceX??0} ${item.part?.sourceY??0} ${item.width} ${item.height}`} overflow="hidden">
   {#each routes(screen,item.part?.index) as part}
    <g transform={`translate(${part.column*panel.resX},${part.row*panel.resY}) scale(${panel.resX},${panel.resY/height})`}>
     <RouteLayer {screen} {part} plan={part.plan} {height} colors={signalColors} circuitPrefix="P" markerId="map" manual={screen.signal?.routeMode==='manual'}/>
    </g>
   {/each}
  </svg>
 {/each}
</svg>
<style>
 .overlay{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;background:#0c141df2}
</style>
