<script lang="ts">
 import type {Snippet} from 'svelte';
 import type {Screen} from './project';
 import type {StageboxPlan} from './stagebox';
 import {signalOutputs,signalLineSummary} from './signal-output';
 import {routeCells,type RouteMap} from './signal';
 import {powerPlanIssue} from './power';
 import {powerColors,signalColors} from './route-colors';
 import RouteLayer from './RouteLayer.svelte';
 import RouteMarkers from './RouteMarkers.svelte';
 import DrawingViewport from './DrawingViewport.svelte';

 export let drawingHeader: Snippet | undefined = undefined;
 export let screens:Screen[];
 export let distribution:StageboxPlan|null;
 type Part={column:number;row:number;plan:RouteMap};
 type Wall={screen:Screen;parts:Part[];detail:string;issue:string|null};
 function signalWall(screen:Screen):Wall{
  const output=signalOutputs(screen);
  const lines=signalLineSummary(output);
  return {
   screen,
   parts:output.parts.length?output.parts:[{column:0,row:0,plan:{cells:routeCells(screen),ports:[]}}],
   detail:output.issue?'':`UTP linijos · ${lines.total} (${lines.count} pagr. + ${lines.backup} atsarg.)`,
   issue:output.issue??(lines.complete?null:'Signalo komutacija nepilna.')
  };
 }
 function powerWalls(model:StageboxPlan):Wall[]{
  return model.screenPlans.map(({screen,plan})=>{
   const issue=powerPlanIssue(plan);
   return {screen,parts:[{column:0,row:0,plan}],issue,
    detail:issue?'':`Grandinės · ${plan.ports.length} · ${((plan.totalWatts??0)/1000).toLocaleString('lt-LT')} kW`};
  });
 }

 $: walls=distribution?powerWalls(distribution):screens.map(signalWall);
 $: prefix=distribution?'M':'P';
 $: colors=distribution?powerColors:signalColors;
 $: label=distribution?'Viso modelio maitinimo komutacija':'Viso modelio signalo komutacija';
 $: markerId='overview-'+prefix;
 function bounds(items:Screen[]){
  if(!items.length)return {x:0,y:0,width:1,height:1,font:.1};
  const left=Math.min(...items.map(s=>s.x)),top=Math.min(...items.map(s=>s.y));
  const right=Math.max(...items.map(s=>s.x+s.cols*s.panel.widthM));
  const bottom=Math.max(...items.map(s=>s.y+s.rows*s.panel.heightM));
  const width=right-left,height=bottom-top;
  const font=Math.max(width/88,height/45),pad=font*1.3;
  return {x:left-pad,y:top-pad*2,width:width+pad*2,height:height+pad*3,font};
 }
 $: box=bounds(screens);
</script>

<section class="overview" aria-label={label}>
 <DrawingViewport {label} aspect={box.width/box.height}>
  <svelte:fragment slot="drawingHeader">{@render drawingHeader?.()}</svelte:fragment>
  <svg class="model" viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} role="img" aria-label={label}>
   <RouteMarkers {colors} {markerId}/>
   {#each walls as {screen,parts} (screen.id)}
    {@const {widthM,heightM}=screen.panel}
    {@const height=Math.max(.35,Math.min(3,heightM/widthM))}
    <g transform={`translate(${screen.x},${screen.y})`} aria-label={screen.name}>
     <svg y={-box.font*1.6} width={screen.cols*widthM} height={box.font*1.6}>
      <text y={box.font*1.1} font-size={box.font} font-weight="650" fill="#e2e8f0">{screen.name}</text>
     </svg>
     {#each parts as part}
      <g transform={`translate(${part.column*widthM},${part.row*heightM}) scale(${widthM},${heightM/height})`}>
       <RouteLayer {screen} {part} plan={part.plan} {height} {colors} circuitPrefix={prefix} {markerId}/>
      </g>
     {/each}
    </g>
   {/each}
  </svg>
 </DrawingViewport>
 <dl>
  {#each walls as wall (wall.screen.id)}
   <div><dt>{wall.screen.name}</dt><dd>{wall.detail}{#if wall.issue} <span>{wall.issue}</span>{/if}</dd></div>
  {/each}
 </dl>
</section>

<style>
 .overview{display:grid;gap:.75rem;min-width:0}
 .model{display:block;width:100%;height:auto;background:#10151d}
 dl{margin:0;display:grid;gap:.35rem;font-size:.82rem}
 dl div{display:flex;align-items:baseline;flex-wrap:wrap;justify-content:space-between;gap:.25rem 1rem;padding:.55rem .75rem;background:#1b2530;border:1px solid var(--line);border-radius:6px}
 dt{font-weight:650;overflow-wrap:anywhere}dd{margin:0;color:#c5d2de}dd span{color:#ffcb81}
</style>
