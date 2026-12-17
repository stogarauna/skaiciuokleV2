<script lang="ts">
 import {tick} from 'svelte';
 import {equipmentFields,trussKeys} from './mounting';
 export let label:string;
 export let title='';
 export let value:string;
 export let maxlength:number;
 export let projectModels:string[];
 export let onopen:(()=>void)|undefined=undefined;
 export let onchange:(model:string)=>void;

 const catalog=trussKeys.map(key=>equipmentFields[key].name);
 // Name suggestions only. They are not catalogue entries and carry no inferred mass.
 const suggestions=['Prolyte X30V','Prolyte H40V','Global Truss F34','Global Truss F34P','Global Truss F44','Global Truss F44P'];
 const known=new Set<string>([...catalog,...suggestions]);
 $: other=projectModels.filter(name=>name.length<=maxlength&&!known.has(name));
 $: groups=[
  {name:'Katalogas',models:catalog},
  {name:'Kiti modeliai',models:suggestions},
  {name:'Projekte',models:other}
 ];
 let showing=false;
 let draft='';
 let dialog:HTMLDialogElement;
 async function open(){
  onopen?.();
  draft=value.length<=maxlength?value:'';
  showing=true;
  await tick();
  if(!dialog||dialog.open)return;
  dialog.showModal();
  dialog.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
 }
 function choose(model:string){
  dialog.close();
  if(model!==value)onchange(model);
 }
 function dismissOutside(event:PointerEvent){
  if(event.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
 }
</script>

<button type="button" class="picker" aria-label={label} aria-haspopup="dialog" aria-expanded={showing}
 title={title||value||'Pasirinkite santvarą'} on:click={open}>
 <span>{value||'Pasirinkti'}</span>
 <svg width="32" height="20" viewBox="0 0 32 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M5 5h10M5 10h10M5 15h10M20 8l4 4 4-4"/>
 </svg>
</button>
{#if showing}
 <dialog bind:this={dialog} aria-label="Santvaros modeliai" on:close={()=>showing=false} on:pointerdown={dismissOutside}>
  <div class="heading">
   <div><h3>Santvaros modeliai</h3><span>{label}</span></div>
   <button class="close" type="button" aria-label="Uždaryti" on:click={()=>dialog.close()}>×</button>
  </div>
  {#if title&&title!==value}<p>{title}</p>{/if}
  {#each groups as group}
   {#if group.models.length}
    <h4>{group.name}</h4>
    <div class="models">
     {#each group.models as name}
      <button type="button" aria-pressed={name===value} on:click={()=>choose(name)}>
       {name}{#if name===value}<span aria-hidden="true">✓</span>{/if}
      </button>
     {/each}
    </div>
   {/if}
  {/each}
  <form on:submit|preventDefault={()=>choose(draft.trim())}>
   <label>Kitas modelis<input {maxlength} bind:value={draft} placeholder="Įrašykite modelį" on:focus={e=>e.currentTarget.select()}/></label>
   <button class="primary" type="submit">Taikyti</button>
  </form>
 </dialog>
{/if}

<style>
 .picker{display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%;min-width:0;height:var(--picker-height,2rem);padding:0 0 0 .4rem;font-size:.8rem;font-weight:500;line-height:1.12;background:#141c25;border:1px solid #456669;border-radius:6px;overflow:hidden}
 .picker:hover,.picker[aria-expanded=true]{border-color:var(--accent)}
 .picker span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;text-align:left;overflow-wrap:anywhere;white-space:normal}
 .picker svg{width:1.9rem;height:100%;flex:none;padding:0 2px;background:#224340;color:#8ce5d6;border-left:1px solid #406462;pointer-events:none}
 dialog{position:fixed;inset:0;margin:auto;width:min(28rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 2rem);overflow:auto;overscroll-behavior:contain;padding:1rem;background:#19232e;color:#edf6fa;border:1px solid #46596c;border-radius:12px;box-shadow:0 18px 56px #0007;text-align:left;white-space:normal;overflow-wrap:anywhere;font-size:14px;line-height:1.4;font-weight:500}
 dialog::backdrop{background:#060c13ad}
 .heading{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
 .heading span,p{font-size:13px;color:#b5c5ce}
 .close{flex:none;padding:0;width:34px;height:34px;font-size:22px;background:#253440}
 h3,h4{margin:0}
 h3{font-size:17px}
 h4,form label{display:block;color:#b8cbd7;font-size:13px;font-weight:600}
 h4{margin:14px 0 6px}
 .models{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
 .models button{min-height:40px;padding:8px;display:flex;justify-content:space-between;gap:4px;text-align:left;background:#121b24;border:1px solid #3b4b5a;font-size:13px;white-space:normal}
 .models button:hover{border-color:var(--accent)}
 .models button[aria-pressed=true]{border-color:#6ce4d0;background:#1a403f;color:#96f0e2}
 form{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;margin-top:16px;border-top:1px solid #384854;padding-top:12px}
 form input{display:block;margin-top:6px;width:100%;min-width:0;font-size:14px}
 form input,form button{height:40px}
</style>
