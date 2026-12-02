<script lang="ts">
 import {tick} from 'svelte';
 import {reportSections,type ReportSection,type ReportSelection} from './report-sections.ts';
 export let onexport:(selection:ReportSelection)=>Promise<void>;

 const storageKey='led-studija-report-selection-v1';
 let dialog:HTMLDialogElement;
 let opener:HTMLButtonElement;
 let mode:'firstPage'|'all'|'custom'='firstPage';
 let sections:ReportSection[]=[];
 let busy=false,error='';

 export async function open(button:HTMLButtonElement){
  if(dialog.open)return;
  opener=button;
  mode='firstPage';sections=[];error='';
  try{
   const saved:unknown=JSON.parse(localStorage.getItem(storageKey)??'null');
   if(saved==='all')mode='all';
   if(Array.isArray(saved)){
    sections=reportSections.map(section=>section.id).filter(id=>saved.includes(id));
    if(sections.length)mode='custom';
   }
  }catch{ /* Storage is optional. */ }
  await tick();
  if(dialog.open)return;
  dialog.showModal();
  dialog.querySelector<HTMLInputElement>('input[name="report-mode"]:checked')?.focus();
 }
 function close(){
  dialog.close();
  opener.focus();
 }
 async function submit(){
  if(busy || (mode==='custom'&&!sections.length))return;
  const selection:ReportSelection=mode==='custom'?[...sections]:mode;
  busy=true;error='';
  try{
   await onexport(selection);
   try{localStorage.setItem(storageKey,JSON.stringify(selection));}catch{ /* The file has already been downloaded. */ }
   close();
  }catch(e){
   error='Nepavyko sukurti PDF. Bandykite dar kartą.';
   console.error(e);
  }finally{busy=false;}
 }
</script>

<dialog bind:this={dialog} aria-labelledby="report-title"
 on:cancel={event=>{event.preventDefault();if(!busy)close();}}>
 <form on:submit|preventDefault={submit}>
  <h2 id="report-title">PDF suvestinė</h2>
  <fieldset class="report-modes" disabled={busy} aria-label="Suvestinės turinys">
   <label><input name="report-mode" type="radio" value="firstPage" bind:group={mode}/>Tik pirmas lapas</label>
   <label><input name="report-mode" type="radio" value="all" bind:group={mode}/>Visa suvestinė</label>
   <label><input name="report-mode" type="radio" value="custom" bind:group={mode}/>Pasirinkti skiltis</label>
  </fieldset>
  {#if mode==='custom'}
   <fieldset class="report-sections" disabled={busy}>
    <legend>Įtraukti į PDF</legend>
    {#each reportSections as section (section.id)}
     <label><input type="checkbox" value={section.id} bind:group={sections}/>{section.label}</label>
    {/each}
   </fieldset>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <footer>
   <button class="secondary" type="button" disabled={busy} on:click={close}>Atšaukti</button>
   <button class="primary" type="submit" disabled={busy||(mode==='custom'&&!sections.length)}>{busy?'Ruošiamas PDF…':'Atsisiųsti PDF'}</button>
  </footer>
 </form>
</dialog>

<style>
 dialog{box-sizing:border-box;width:min(28rem,calc(100vw - 2rem));max-height:calc(100dvh - 2rem);overflow:auto;margin:auto;padding:1.4rem;background:#171e27;color:#e2e8f0;border:1px solid #3a495b;border-radius:12px;box-shadow:0 18px 58px #0007}
 dialog::backdrop{background:#060b12b8}
 h2{margin:0 0 1rem;font-size:1.2rem}
 fieldset{padding:0;margin:0;border:0;min-width:0}
 .report-modes{display:grid;gap:.38rem}
 label{display:flex;align-items:center;gap:.7rem;cursor:pointer;color:#e2e8f0;font-size:.875rem;min-height:2.5rem}
 .report-modes label{padding:.4rem .7rem;border:1px solid #364453;border-radius:6px}
 .report-modes label:has(input:checked){background:#213934;border-color:#518477}
 input[type=radio],input[type=checkbox]{width:1rem;height:1rem;min-width:1rem;margin:0;padding:0;accent-color:var(--accent,#66ddc8)}
 .report-sections{margin-top:1rem;padding:0 .2rem}
 legend{margin-bottom:.2rem;font-size:.84rem;color:#b4c9d4}
 .report-sections label{min-height:2rem}
 .error{color:#ffc2b8;font-size:.85rem}
 footer{display:flex;justify-content:flex-end;gap:.6rem;margin-top:1.15rem}
 footer button{padding:.65rem 1rem}
</style>
