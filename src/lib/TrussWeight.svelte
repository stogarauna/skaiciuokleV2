<script lang="ts">
 export let rate:number|null;
 export let metres:number|null;
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
</script>

<small class="truss-weight" class:missing={rate===null}>
 {#if rate===null}Svoris nežinomas
 {:else}
  <span>{f(rate)} kg/m</span>
  {#if metres!==null}<strong>≈ {f(metres*rate)} kg</strong>{/if}
 {/if}
</small>

<style>
 .truss-weight{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.12rem .45rem;margin-top:.25rem;font-size:.73rem;font-weight:400;color:#b9cddd;font-variant-numeric:tabular-nums}
 span,strong{white-space:nowrap}strong{color:#a6e9de;font-weight:600}.missing{color:#ffca7c}
</style>
