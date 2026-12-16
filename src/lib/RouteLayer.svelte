<svelte:options namespace="svg"/>
<script lang="ts">
 import type {Screen} from './project';
 import {physicalPanelNumber,type SignalOutputPart} from './signal-output';
 import {cellCenterX,routeBounds,unassignedCells,type RouteMap} from './signal';
 export let screen:Screen;
 export let part:Pick<SignalOutputPart,'column'|'row'>;
 export let plan:RouteMap;
 export let height:number;
 export let colors:readonly string[];
 export let circuitPrefix:string,markerId:string;
 export let focusedPort:number|null=null;
 export let active=true,manual=false;
</script>

{#each unassignedCells(plan) as {c, r, span=1}}
  <rect x={c + 0.025} y={r * height + 0.025} width={span - 0.05} height={height - 0.05} rx="0.055" fill="#324459" />
  {#if manual}<text x={c + 0.11} y={r * height + Math.min(0.22, height * 0.34)}
   fill="#cbd5e1" font-size={Math.min(0.17, height * 0.25)}>{physicalPanelNumber(screen, part, {c, r})}</text>{/if}
{/each}
{#each plan.ports as port (port.number)}
 {@const start = port.cells[0]}
 {@const end = port.cells[port.cells.length-1]}
 {@const paint = colors[(port.number - 1) % colors.length]}
 {@const h=circuitPrefix==='P'?Math.min(.33,height*.48):.24}
 {@const w=circuitPrefix==='P' ? .68 : .5}
 {@const font=Math.min(h*.62,w/(1+String(port.number).length)*1.3)}
 <g opacity={!active || focusedPort === null || focusedPort === port.number ? 1 : 0.23}>
  {#each port.cells as {c, r, span=1}}
   <rect x={c + 0.025} y={r * height + 0.025} width={span - 0.05} height={height - 0.05}
    rx="0.055" fill={paint} fill-opacity="0.12" stroke={paint} stroke-opacity="0.48" stroke-width="0.016" />
   <text x={c + 0.11} y={r * height + Math.min(0.22, height * 0.34)}
    fill="#cbd5e1" font-size={Math.min(0.17, height * 0.25)}>{physicalPanelNumber(screen, part, {c, r})}</text>
  {/each}
  {#if port.cells.length > 1}
   <polyline points={port.cells.map(cell => `${cellCenterX(cell)},${(cell.r + 0.56) * height}`).join(' ')} fill="none" stroke={paint} stroke-width="0.047" stroke-linecap="round" stroke-linejoin="round" />
   {#each port.cells.slice(1) as cell, index}
    {@const previous = port.cells[index]}
    <line x1={(cellCenterX(previous) + cellCenterX(cell)) / 2 - (cellCenterX(cell) - cellCenterX(previous)) * 0.1}
     y1={((previous.r + cell.r) / 2 + 0.56 - (cell.r - previous.r) * 0.1) * height}
     x2={(cellCenterX(previous) + cellCenterX(cell)) / 2} y2={((previous.r + cell.r) / 2 + 0.56) * height}
     stroke={paint} stroke-width="0.047" marker-end={`url(#route-arrow-${markerId}-${(port.number - 1) % colors.length})`} />
   {/each}
   {#if circuitPrefix==='P'}
    <g class="backup-end" transform={`translate(${cellCenterX(end)},${(end.r+.56)*height})`}>
     <title>Backup B{port.number} · panelė {physicalPanelNumber(screen,part,end)}</title>
     <rect x={-w/2} y={-h/2} width={w} height={h} rx=".07" fill="#101820" stroke={paint} stroke-width=".027"/>
     <text text-anchor="middle" dominant-baseline="central" fill={paint} font-size={font} font-weight="800">B{port.number}</text>
    </g>
   {:else if manual && focusedPort === port.number}
    <circle cx={cellCenterX(end)} cy={(end.r + 0.56) * height} r="0.075" fill={paint} stroke="#f8fafc" stroke-width="0.028" />
   {/if}
  {/if}
  <rect x={cellCenterX(start)-w/2} y={(start.r + 0.56) * height-h/2} width={w} height={h} rx="0.09" fill={paint} />
  <text x={cellCenterX(start)} y={(start.r + 0.56) * height} text-anchor="middle"
   dominant-baseline="central" fill="#10151d" font-size={circuitPrefix==='P'?font:.135} font-weight="800">{circuitPrefix}{port.number}</text>
  {#if circuitPrefix === 'P' && focusedPort === port.number}
   {@const box = routeBounds(port.cells)}
   <rect x={box.left + 0.004} y={box.top * height + 0.004}
    width={box.columns - 0.008} height={box.rows * height - 0.008}
    fill="none" stroke={paint} stroke-width="0.035" stroke-dasharray="0.12 0.07" pointer-events="none" />
  {/if}
 </g>
{/each}
