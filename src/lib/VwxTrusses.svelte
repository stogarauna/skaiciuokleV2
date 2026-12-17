<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import MountingFront from './MountingFront.svelte';
 import type {Screen} from './project';
 import type {VwxDrawing} from './drawing-project';
 import {vwxObjectLabel,type VwxScene} from './vwx-types';
 import type {Mounting} from './mounting';
 import {f45SegmentLengths,type VwxMounting} from './vwx-mounting';
 export let screen:Screen;
 export let owners:ReadonlyMap<string,string>;
 export let onselect:(id:string)=>void;
 export let model:VwxDrawing;
 export let scene:VwxScene;
 export let rig:VwxMounting;
 export let loadOverview:()=>Promise<Set<string>>;
 export let mounting:Mounting;
 export let onchange:(m:Mounting)=>void;
 $: ({selected,chosen,detected,parts,manual}=rig);
 function select(ids?:string[]){
  const next={...mounting.vwxTrusses};
  if(ids)next[model.hash]=ids;
  else delete next[model.hash];
  onchange({...mounting,vwxTrusses:next});
 }
 function measure(id:string,input:HTMLInputElement|HTMLSelectElement){
  if(!input.reportValidity())return;
  const lengths={...mounting.vwxSegmentMetres?.[model.hash]};
  if(input.value==='')delete lengths[id];
  else lengths[id]=Number(input.value);
  onchange({...mounting,vwxSegmentMetres:{...mounting.vwxSegmentMetres,[model.hash]:lengths}});
 }
 const fmt=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
</script>
<section aria-label="Santvara pagal VWX">
 {#if (rig.truss.drawing?.mode??mounting.mode)==='hanging'}
  {#if detected.pointIds.length<2}<p class="warning">VWX plane rasta mažiau nei 2 taškai. Patikrinkite planą iš viršaus.</p>{/if}
 {/if}
 {#if detected.uncovered.length}
  <p class="warning" role="status"><strong>Patikrinkite santvaros komplektaciją.</strong> Pasirinktuose segmentuose nerasta atramos šiems taškams: {detected.uncovered.join(', ')}.</p>
 {/if}
 <MountingFront {overview} {ontoggle} {scene} {screen} {owners} {onselect} {loadOverview} trusses={selected} points={detected.pointIds}/>
 <details>
  <summary>Santvara pagal VWX <span>{model.name}</span></summary>
  <dl class="rig-data">
   <div><dt>Segmentai</dt><dd>{#if chosen.length>1&&chosen.every(p=>p.m===chosen[0].m)&&chosen[0].m!==undefined}{chosen.length} × {chosen[0].estimated?'≈ ':''}{fmt.format(chosen[0].m)} m{:else}{chosen.map(p=>p.m===undefined?'?':fmt.format(p.m)+' m').join(' + ')||'—'}{/if}</dd></div>
   <div><dt>Taškai VWX plane</dt><dd>{detected.pointIds.length}</dd></div>
   {#if detected.gaps.length&&!screen.vwxSource?.folded}<div><dt>Tarpai tarp taškų plane</dt><dd>{detected.gaps.map(g=>fmt.format(g)+' m').join(' / ')}</dd></div>{/if}
  </dl>
 </details>
 {#if parts.length}
  <details><summary>Segmentų pasirinkimas ir ilgiai · {chosen.length} iš {parts.length}{manual?' · rankinis pasirinkimas':''}</summary>
   {#if mounting.drawingTrussM!==undefined}
    <p class="warning">Lentelėje įvestas ilgis · {fmt.format(mounting.drawingTrussM)} m</p>
    <button type="button" class="secondary" on:click={()=>onchange({...mounting,drawingTrussM:undefined})}>Skaičiuoti ilgį pagal segmentus</button>
   {/if}
   {#if manual}<button type="button" class="secondary" on:click={()=>select()}>Grįžti prie automatinio parinkimo</button>{/if}
   <div class="parts">{#each parts as {o,m,nominal,entered},i (o.id)}
    <label><input type="checkbox" checked={selected.includes(o.id)} on:change={()=>select(selected.includes(o.id)?selected.filter(x=>x!==o.id):[...selected,o.id])}/>
     {i+1}. {vwxObjectLabel(o)}{o.trussModel&&o.trussModel!==o.name?' · '+o.trussModel:''} · {m===undefined?'Ilgis nenustatytas':fmt.format(m)+' m ('+(nominal?'pagal pavadinimą':entered!==undefined?'įvesta ranka':rig.isF45?'pagal F45 katalogą':'apytiksliai')+')'} · {scene.layers.find(l=>l.id===o.layerId)?.name}
     · X {fmt.format(o.position[0]/1000)} / Y {fmt.format(o.position[1]/1000)} m</label>
    {#if selected.includes(o.id)&&nominal===undefined}
     {#if rig.isF45}
      <label class="measure">{i+1} segmento ilgis<select value={entered??''} on:change={e=>measure(o.id,e.currentTarget)}>
       <option value="">Automatiškai</option>
       {#each f45SegmentLengths as length}<option value={length}>{fmt.format(length)} m</option>{/each}
      </select></label>
     {:else}
      <label class="measure">Išmatuotas {i+1} segmento ilgis, m<input type="number" min="0.001" max="1000" step="any" value={entered??''} on:change={e=>measure(o.id,e.currentTarget)}/></label>
     {/if}
    {/if}
   {/each}</div>
  </details>
 {:else}<p>Šiame modelyje santvarų neatpažinta.</p>{/if}
</section>
<style>
 section{margin:1rem 0}summary span{margin-left:.5rem;color:#adbfcd;font-size:.78rem;font-weight:400;overflow-wrap:anywhere}
 .rig-data{display:flex;flex-wrap:wrap;gap:.65rem 2rem;margin:.8rem 0}
 dt{color:#b9c6d3;font-size:.78rem}dd{margin:.2rem 0;font-size:.92rem;font-weight:600}
 .warning{color:#ffca7c;font-size:.85rem}.parts{display:grid;gap:.45rem;max-height:18rem;overflow:auto;font-size:.85rem;padding:.5rem 0}
 .measure{display:flex;align-items:center;gap:.5rem;margin-left:1.25rem}.measure input{max-width:7rem}
 summary{color:#80e4d2;cursor:pointer;padding:.65rem 0;font-size:.85rem}
</style>
