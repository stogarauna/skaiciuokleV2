<script lang="ts">
 export let title: string;
 export let overview: boolean;
 export let ontoggle: (() => void) | undefined = undefined;
 export let button: HTMLButtonElement | undefined = undefined;
</script>

<div class="model-view-bar">
 <strong>{title}</strong>
 {#if ontoggle}
  <button type="button" class="secondary drawing-action" bind:this={button} aria-pressed={overview} on:click={ontoggle}>
   {overview ? 'Rodyti pasirinktą ekraną' : 'Rodyti visą modelį'}
  </button>
 {/if}
</div>

<style>
 .model-view-bar{display:flex;align-items:center;flex-wrap:wrap;gap:.6rem;margin:.6rem 0}
 strong{min-width:0;overflow-wrap:anywhere}
 button{margin-inline-start:auto}
</style>
