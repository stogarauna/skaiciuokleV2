<script lang="ts">
 import {cabinetPositions} from './mixed-panels';
 import type {Screen} from './project';
 export let screens:Screen[];
 $: walls=screens.map(s=>({screen:s,panels:cabinetPositions(s)}));
 $: left=Math.min(...screens.map(s=>s.x));
 $: right=Math.max(...screens.map(s=>s.x+s.cols*s.panel.widthM));
 $: top=Math.min(...screens.map(s=>s.y));
 $: bottom=Math.max(...screens.map(s=>s.y+s.rows*s.panel.heightM));
 $: font=Math.max(.12,(right-left)/85,(bottom-top)/45);
</script>

{#if walls.length}
 <svg role="img" aria-label="Ekranų išdėstymas iš priekio" viewBox={`${left-font} ${top-font*2} ${right-left+font*2} ${bottom-top+font*3}`}>
  {#each walls as {screen,panels} (screen.id)}
   <g transform={`translate(${screen.x},${screen.y})`} aria-label={screen.name}>
    <text y={-font*.45} font-size={font} fill="#edf4fa">{screen.name}</text>
    {#each panels as cell}
     <rect x={cell.c*screen.panel.widthM} y={cell.r*screen.panel.heightM}
      width={cell.span*screen.panel.widthM} height={screen.panel.heightM} fill="#285762" stroke="#72d3c9" stroke-width=".7" vector-effect="non-scaling-stroke"/>
    {/each}
   </g>
  {/each}
 </svg>
{/if}

<style>
 svg{display:block;width:100%;height:clamp(220px,40vh,460px);border:1px solid #344351;border-radius:.5rem;background:#101720}
</style>
