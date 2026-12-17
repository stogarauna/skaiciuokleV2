<script lang="ts">
 import type {Screen} from './project';
 import {withDrawingSupportCount} from './vwx-rig-assignments';

 export let modelHash:string;
 export let markFor='';
 export let screens:Screen[]=[];
 export let counts:Map<string,number>=new Map();
 export let onmounting:(items:Screen[])=>void;

 let skipped:string[]=[],error='';
 let previousTarget='';
 // When editing from one screen, don't replace other screens' entered counts.
 $: if(previousTarget!==markFor){
  previousTarget=markFor;
  skipped=markFor?screens.filter(s=>s.id!==markFor&&counts.has(s.id)).map(s=>s.id):[];
 }
 $: assigned=screens.filter(screen=>counts.has(screen.id));
 $: selected=assigned.filter(screen=>!skipped.includes(screen.id));
 $: ready=selected.length>0 && selected.every(screen=>counts.get(screen.id)!>0);

 function toggle(id:string) {
  skipped=skipped.includes(id)?skipped.filter(s=>s!==id):[...skipped,id];
  error='';
 }
 function transfer() {
  if(!ready)return;
  try {
   const updates=selected.map(screen=>withDrawingSupportCount(screen,counts.get(screen.id)!,modelHash));
   onmounting(updates);
   error='';
  }catch(e){error=e instanceof Error?e.message:'Nepavyko perkelti taškų skaičiaus.';}
 }
</script>

{#if assigned.length}
 <details class="assigned" open>
  <summary>Ekranų kabinimo taškai</summary>
  <div class="counts">{#each assigned as screen (screen.id)}
   {@const count=counts.get(screen.id)??0}
   <label><input type="checkbox" checked={!skipped.includes(screen.id)} on:change={()=>toggle(screen.id)}/>
    <strong>{screen.name}</strong><span>{count} tšk.</span>
    {#if count<2||count>8}<small>Vienodų tarpų modelis taikomas 2–8 taškams.</small>{/if}
   </label>
  {/each}</div>
  <p class="model">Patvirtinus pažymėtiems ekranams bus skaičiuojami tik plane priskirti taškai. Anksčiau įvestas kiekis bus pakeistas.</p>
  <button type="button" disabled={!ready} on:click={transfer}>Patvirtinti ir perkelti į kabinimą</button>
  {#if error}<p role="alert">{error}</p>{/if}
 </details>
{/if}

<style>
 .assigned{padding:.6rem .75rem;border:1px solid #354351;border-radius:6px;color:#d4e4e8}
 summary{cursor:pointer;font-weight:600}
 .counts{display:flex;flex-wrap:wrap;gap:.4rem .9rem;margin:.55rem 0}
 label{display:inline-flex;align-items:center;gap:.35rem;font-size:.85rem}input{width:auto;margin:0;accent-color:#64dbca}
 label span{color:#bcd0da}label small,p[role=alert]{color:#ffd287}.model{font-size:.8rem;color:#bcd0da;margin:.3rem 0 .55rem}
 button{padding:.45rem .7rem;border:1px solid #47897f;border-radius:6px;background:#24303c;color:#e4edf2;font:inherit;font-size:.82rem;cursor:pointer}
 button:disabled{opacity:.55;cursor:default}
</style>
