<svelte:options namespace="svg"/>
<script lang="ts">
 export let markerId:string;
 export let colors:readonly string[];
</script>

<defs>
 {#each colors as paint,index}
  <marker id={`route-arrow-${markerId}-${index}`} markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto">
   <path d="M0 0 L4 2 L0 4 Z" fill={paint}/>
  </marker>
 {/each}
</defs>
