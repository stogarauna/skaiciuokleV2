<script lang="ts">
 import {tick} from 'svelte';
 import {equipmentFields} from './mounting';
 export let label:string;
 export let title='';
 export let value:string;
 export let maxlength:number;
 export let projectModels:string[];
 export let quick=false;
 export let onopen:(()=>void)|undefined=undefined;
 export let onchange:(model:string)=>void;

 // Extra model names are suggestions, not new catalogue weights.
 const families=[
  {name:'Prolyte',models:[equipmentFields.truss30.name,'Prolyte X30V','Prolyte H40V']},
  {name:'Global Truss',models:['Global Truss F34','Global Truss F34P','Global Truss F44','Global Truss F44P',equipmentFields.trussF45.name]}
 ];
 const known=new Set(families.flatMap(group=>group.models));
 $: other=projectModels.filter(name=>name.length<=maxlength&&!known.has(name));
 $: groups=other.length?[...families,{name:'Projekte',models:other,project:true}]:families;
 let open=false;
 let trigger:HTMLButtonElement;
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
 function close(restoreFocus=false){
  open=false;
  editing=false;
  if(restoreFocus)trigger?.focus({preventScroll:true});
 }
 function toggle(){
  if(open){close();return;}
  onopen?.();
  open=true;
 }
 function choose(model:string){
  close(!quick);
  if(model!==value)onchange(model);
 }
 // The mounting table scrolls in both directions and has sticky headers.
 // Keep the choices outside its clipping area, anchored to the clicked row.
 function anchor(panel:HTMLDivElement){
  if(quick)return;
  document.body.appendChild(panel);
  function position(){
   const rect=trigger.getBoundingClientRect();
   const gap=6,edge=8;
   const width=document.documentElement.clientWidth,height=window.innerHeight;
   const below=height-rect.bottom-gap-edge,above=rect.top-gap-edge;
   const up=below<panel.scrollHeight&&above>below;
   panel.style.maxHeight=Math.max(0,up?above:below)+'px';
   panel.style.left=Math.max(edge,Math.min(rect.left,width-panel.offsetWidth-edge))+'px';
   panel.style.top=(up?rect.top-gap-panel.offsetHeight:rect.bottom+gap)+'px';
  }
  function outside(e:Event){
   const el=e.target as Node;
   if(!panel.contains(el)&&!trigger.contains(el))close();
  }
  function keyboard(e:KeyboardEvent){
   if(e.key==='Escape'){e.preventDefault();close(true);return;}
   if(e.target instanceof HTMLInputElement||!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();
   const buttons=Array.from(panel.querySelectorAll('button'));
   const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
   buttons[(current+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
  }
  const observer=new ResizeObserver(position);
  observer.observe(panel);
  position();
  const active=panel.querySelector<HTMLButtonElement>('button[aria-pressed=true]')??panel.querySelector('button');
  active?.focus({preventScroll:true});
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  document.addEventListener('keydown',keyboard);
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  return {destroy(){
   observer.disconnect();
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside,true);
   document.removeEventListener('keydown',keyboard);
   window.removeEventListener('resize',position);
   window.removeEventListener('scroll',position,true);
   panel.remove();
  }};
 }
</script>

{#if !quick}
 <button bind:this={trigger} class="picker" type="button" aria-label={label} aria-expanded={open}
  title={title||value||'Pasirinkite santvarą'} on:click={toggle}
  on:keydown={e=>{if(!open&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();toggle();}}}>
  <span>{value||'Pasirinkti'}</span><span class="arrow" aria-hidden="true">{open?'▴':'▾'}</span>
 </button>
{/if}
{#if quick||open}
 <div class="choices" class:popup={!quick} use:anchor role="group" aria-label={'Santvaros modeliai · '+label}>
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
  {#if title&&title!==value}<small>{title}</small>{/if}
 </div>
{/if}

<style>
 .picker{display:flex;width:100%;min-width:0;height:var(--picker-height,2rem);font-size:.82rem;font-weight:400;padding:.28rem .4rem;gap:.3rem;justify-content:space-between;color:#dce4ee;border:1px solid #303a48;background:#151b24}
 .picker span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .arrow{color:#92e6d9}
 :global(tr.active) .picker{border-color:#47716e}
 .picker:hover,.picker[aria-expanded=true]{border-color:#83e5d4}
 .choices,.family,form{display:flex;align-items:center;flex-wrap:wrap}
 .choices{margin-top:.6rem;gap:.45rem 1rem;padding:.55rem .7rem;border:1px solid #334956;border-radius:8px;background:#15222c;color:#b9cddd;font-size:.81rem}
 .choices.popup{position:fixed;z-index:1000;margin:0;width:min(22rem,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;border-color:#52847e;box-shadow:0 10px 32px #0008;padding:.8rem;gap:.65rem}
 .popup .family,.popup .family span{flex-basis:100%}
 .popup .family span{font-size:.76rem}
 .popup .family button{flex:1 0 auto}
 .popup .project{max-height:none;overflow:visible}
 .popup .project button{flex:0 1 auto}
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
 @container (max-width:840px){.picker{font-size:.78rem;padding-inline:.23rem}}
</style>
