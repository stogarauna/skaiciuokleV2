<script lang="ts">
 import {tick} from 'svelte';
 import {equipmentFields,trussKeys} from './mounting';
 export let label:string;
 export let title='';
 export let value:string;
 export let maxlength:number;
 export let projectModels:string[];
 export let onchange:(model:string)=>void;

 const catalog=trussKeys.map(key=>equipmentFields[key].name);
 // Name suggestions only. They are not catalogue entries and carry no inferred mass.
 const suggestions=['Prolyte X30V','Prolyte H40V','Global Truss F34','Global Truss F34P','Global Truss F44','Global Truss F44P'];
 const known=new Set<string>([...catalog,...suggestions]);
 $: other=projectModels.filter(name=>name.length<=maxlength&&!known.has(name));
 let editing=false;
 let input:HTMLInputElement;
 async function choose(menu:HTMLSelectElement){
  if(!menu.selectedOptions[0]?.hasAttribute('data-edit')){
   if(menu.value!==value)onchange(menu.value);
   return;
  }
  editing=true;
  await tick();
  input?.focus();
  input?.select();
 }
 function finish(){
  if(!editing)return;
  editing=false;
  const model=input.value.trim();
  if(model!==value&&model.length<=maxlength)onchange(model);
 }
 function keydown(event:KeyboardEvent){
  if(event.isComposing)return;
  if(event.key==='Escape'){
   event.preventDefault();
   editing=false;
  }else if(event.key==='Enter'){
   event.preventDefault();
   finish();
  }
 }
</script>

{#if editing}
 <input bind:this={input} aria-label={label} {maxlength} {value} placeholder="Įrašykite modelį" on:blur={finish} on:keydown={keydown}/>
{:else}
 <select aria-label={label} title={title||value||'Pasirinkite santvarą'} {value} on:change={e=>choose(e.currentTarget)}>
  {#if !value}<option value="" disabled>Tikslinti</option>
  {:else if !known.has(value)&&!other.includes(value)}<option {value}>{value}</option>{/if}
  <optgroup label="Katalogas">
   {#each catalog as name}<option value={name}>{name}</option>{/each}
  </optgroup>
  {#if other.length}
   <optgroup label="Projekte">
    {#each other as name}<option value={name}>{name}</option>{/each}
   </optgroup>
  {/if}
  <optgroup label="Kiti modeliai">
   {#each suggestions as name}<option value={name}>{name}</option>{/each}
  </optgroup>
  <option data-edit>Įrašyti kitą…</option>
 </select>
{/if}

<style>
 select,input{display:block;width:100%;min-width:0;height:var(--picker-height,2rem);font-size:.84rem;padding:.28rem .4rem;text-overflow:ellipsis}
 :global(tr.active) select,:global(tr.active) input{border-color:#406363}
</style>
