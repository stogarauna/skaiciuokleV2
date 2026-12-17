<script lang="ts">
 import {tick} from 'svelte';
 import {equipmentFields} from './mounting';
 export let label:string;
 export let title='';
 export let value:string;
 export let maxlength:number;
 export let projectModels:string[];
 export let quick=false;
 export let onchange:(model:string)=>void;

 // Extra model names are suggestions, not new catalogue weights.
 const families=[
  {name:'Prolyte',models:[equipmentFields.truss30.name,'Prolyte X30V','Prolyte H40V']},
  {name:'Global Truss',models:['Global Truss F34','Global Truss F34P','Global Truss F44','Global Truss F44P',equipmentFields.trussF45.name]}
 ];
 const known=new Set(families.flatMap(group=>group.models));
 $: other=projectModels.filter(name=>name.length<=maxlength&&!known.has(name));
 $: groups=other.length?[...families,{name:'Projekte',models:other,project:true}]:families;
 let editing=false;
 let draft='';
 let input:HTMLInputElement;
 async function edit(){
  editing=!editing;
  if(!editing)return;
  draft=value.length<=maxlength?value:'';
  await tick();
  input?.select();
 }
 function choose(model:string){
  editing=false;
  if(model!==value)onchange(model);
 }
</script>

{#if quick}
 <div class="choices" role="group" aria-label={'Santvaros modeliai · '+label}>
  <strong>{label}</strong>
  {#each groups as group}
   <div class="family" class:project={'project' in group}>
    <span>{group.name}</span>
    {#each group.models as name}
     <button type="button" aria-label={name} title={name} aria-pressed={name===value} on:click={()=>choose(name)}>
      {'project' in group?name:name.slice(group.name.length+1)}
     </button>
    {/each}
   </div>
  {/each}
  <button type="button" aria-expanded={editing} on:click={edit}>{editing?'Atšaukti':'Kitas…'}</button>
  {#if editing}
   <form on:submit|preventDefault={()=>choose(draft.trim())}>
    <input bind:this={input} {maxlength} bind:value={draft} aria-label={'Kitas santvaros modelis · '+label} placeholder="Įrašykite modelį"
     on:keydown={event=>{if(event.key==='Escape')editing=false;}}/>
    <button type="submit" class="primary">Taikyti</button>
   </form>
  {/if}
  {#if title}<small>{title}</small>{/if}
 </div>
{:else}
 <select aria-label={label} title={title||value||'Pasirinkite santvarą'} {value} on:change={event=>choose(event.currentTarget.value)}>
  {#if !value}<option value="" disabled>Pasirinkti</option>
  {:else if !known.has(value)&&!other.includes(value)}<option {value}>{value}</option>{/if}
  {#each groups as group}
   <optgroup label={group.name}>
    {#each group.models as name}<option value={name}>{name}</option>{/each}
   </optgroup>
  {/each}
 </select>
{/if}

<style>
 select{display:block;width:100%;min-width:0;height:var(--picker-height,2rem);font-size:.82rem;padding:.28rem .3rem;cursor:pointer;text-overflow:ellipsis}
 :global(tr.active) select{border-color:#47716e}
 .choices,.family,form{display:flex;align-items:center;flex-wrap:wrap}
 .choices{margin-top:.6rem;gap:.45rem 1rem;padding:.55rem .7rem;border:1px solid #334956;border-radius:8px;background:#15222c;color:#b9cddd;font-size:.81rem}
 .choices strong{color:#fff0a3;overflow-wrap:anywhere}
 .family,form{gap:.3rem}
 .family span{margin-right:.2rem;font-weight:600;white-space:nowrap}
 .project{max-width:100%;max-height:7rem;overflow:auto}
 .project button{max-width:100%;overflow-wrap:anywhere;white-space:normal}
 .choices button{min-height:2rem;padding:.35rem .56rem}
 .choices button:not(.primary){background:#202e3b;border-color:#405463;color:#e3edf6}
 .choices button:hover,.choices button:focus-visible{border-color:#87eddd}
 .choices button[aria-pressed=true]{background:#83e5d4;border-color:#83e5d4;color:#102c2b}
 .choices small{flex-basis:100%;font-size:.76rem;overflow-wrap:anywhere}
 form{flex:1 1 17rem;min-width:0}
 input{flex:1 1 8rem;height:2rem;font-size:.85rem;padding:.3rem .5rem}
 @media(max-width:600px){
  .choices{gap:.45rem .6rem;padding:.5rem}
  .family{flex-basis:100%}
  .choices button{min-height:2.2rem;padding-inline:.37rem}
 }
 @container (max-width:840px){select{font-size:.78rem;padding-inline:.23rem}}
</style>
