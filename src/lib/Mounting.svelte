<script lang="ts">
 import {onDestroy} from 'svelte';
 import {supportLoads} from './support-loads';
 import SupportLoads from './SupportLoads.svelte';
 import type {Screen} from './project';
 import {configuredTruss,defaultMounting,catalogWeights,equipmentFields,equipmentKeys,hangingPlan,hangingFrameWeight,selectedSlingLength,mountingSummary,trussSourceLabels,type Mounting,type EquipmentWeights} from './mounting';
 import {readVwxScene} from './drawing-files';
 import {mountingDrawingReader,mountingOverviewObjects,trussParts,vwxMounting} from './vwx-mounting';
 import VwxTrusses from './VwxTrusses.svelte';
 import type {DrawingProject} from './drawing-project';
 export let drawings:DrawingProject|undefined=undefined;
 export let screen:Screen;
 export let screens:Screen[];
 export let weights:EquipmentWeights=catalogWeights();
 export let onchange:(m:Mounting)=>void;
 const readDrawing=mountingDrawingReader(readVwxScene);
 let view:Awaited<ReturnType<typeof readDrawing>>,revision=0,loading=false;
 let lastFiles:DrawingProject|undefined,lastSource:Screen['vwxSource'],lastHashes:string|undefined;
 async function restore(files:DrawingProject|undefined,source:Screen['vwxSource'],hashes:string){
  if(files===lastFiles&&source===lastSource&&hashes===lastHashes)return;
  lastFiles=files;lastSource=source;lastHashes=hashes;
  const request=++revision;
  view=undefined;
  loading=!!files?.vwxModels?.length;
  if(!loading)return;
  const result=await readDrawing(files,source,hashes?hashes.split(','):[]);
  if(request===revision){view=result;loading=false;}
 }
 onDestroy(()=>{revision++;});
 $: m=screen.mounting??defaultMounting();
 $: selectionKey=(drawings?.vwxModels?.length??0)>1?Object.keys(m.vwxTrusses??{}).sort().join(','):'';
 $: source=screen.vwxSource;
 $: void restore(drawings,source,selectionKey);
 $: parts=view?.scene?trussParts(view.scene):[];
 $: rig=view?.scene?vwxMounting(screen,view.model,view.scene,parts):undefined;
 $: truss=rig?.truss??configuredTruss(screen,!!drawings?.vwxModels?.length);
 $: plan=hangingPlan(screen);
 $: summary=mountingSummary(screen,weights,truss);
 $: load=supportLoads(screen,weights,truss);
 const f=(n:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3}).format(n);
 function setManualLength(input:HTMLInputElement){
  if(!input.reportValidity())return;
  onchange({...m,manualTrussM:input.value===''?undefined:input.valueAsNumber});
 }
</script>
<section class="mounting" aria-label={'Montavimas ir svoris · '+screen.name}>
 <h2>{screen.name}</h2>
 <div class="controls">
  <label class="field">Montavimo būdas<select value={m.mode} on:change={e=>onchange({...m,mode:e.currentTarget.value as Mounting['mode']})}><option value="hanging">Kabinamas</option><option value="standing">Statomas</option></select></label>
  {#if m.mode==='hanging'}
   <label class="field">Santvaros tipas<select value={m.truss} on:change={e=>onchange({...m,truss:e.currentTarget.value as Mounting['truss']})}><option value="trussF45">Global Truss F45</option><option value="truss30">Prolyte H30V</option></select></label>
   <label class="field">Stropų ilgis<select value={selectedSlingLength(m)} on:change={e=>onchange({...m,slingLength:+e.currentTarget.value as 1|2|3})}>{#each [1,2,3] as n}<option value={n}>{n} m</option>{/each}</select></label>
  {/if}
 </div>
 <dl class="metrics">
  {#if m.mode==='hanging'}
   <div><dt>Santvaros ilgis</dt><dd>{truss.metres===null?'—':(truss.source==='bounds'?'≈ ':'')+f(truss.metres)+' m'}</dd><small>{trussSourceLabels[truss.source]}</small></div>
  {/if}
  <div><dt>{m.mode==='hanging'?'Bendras kabinimo svoris':'Panelių svoris'}</dt><dd>{truss.source==='bounds'&&m.mode==='hanging'?'≈ ':''}{f(summary.total)} kg</dd>{#if summary.incomplete}<small class="warning">Nepilna suma</small>{/if}</div>
 </dl>
 {#if m.mode==='hanging'}
  {#each summary.issues as issue}<p class="warning">{issue}</p>{/each}
  {#if truss.source==='width'||truss.source==='manual'}
   <details><summary>Įvesti išmatuotą santvaros ilgį</summary>
    <label class="field length">Santvaros ilgis, m<input type="number" min="0.001" max="1000" step="any" placeholder={f(plan.width)} value={m.manualTrussM??''} on:change={e=>setManualLength(e.currentTarget)}/></label>
   </details>
  {/if}
 {/if}
 {#if loading}<p role="status">Skaitomas VWX brėžinys…</p>
 {:else if view?.scene&&rig}<VwxTrusses {screen} model={view.model} scene={view.scene} {rig} mounting={m} {onchange}
  loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else if view}<p class="warning">Nepavyko perskaityti „{view.model.name}“. Įkelkite brėžinį iš naujo.</p>{/if}
 {#if m.mode==='hanging'}
  <details><summary>Pakabinimo komplektacija <small>{plan.attachments} strop. · {plan.attachments} šek.</small></summary>
   <dl class="spec-list"><div><dt>Ekrano plotis</dt><dd>{f(plan.width)} m</dd></div><div><dt>Pakabinimo rėmai</dt><dd>{[plan.fullFrames && `${plan.fullFrames} × 1 m`,plan.halfFrames && `${plan.halfFrames} × 0,5 m`].filter(Boolean).join(' + ')||'—'}</dd></div><div><dt>Stropai / šekeliai</dt><dd>{plan.attachments} / {plan.attachments} vnt.</dd></div></dl>
  </details>
 {/if}
 <details><summary>Svorio suvestinė</summary>
  <dl class="spec-list">{#each summary.lines as line}<div><dt>{line.name} · {f(line.quantity)} {line.unit}</dt><dd>{line.kg===null?'Svoris nenurodytas':f(line.quantity*line.kg)+' kg'}</dd></div>{/each}</dl>
  <p class="help">{m.mode==='hanging'?'Į svorį įtrauktos panelės, santvara, pakabinimo rėmai, stropai ir šekeliai. Varikliai, grandinės ir kabeliai skaičiuojami atskirai.':'Rodomas panelių svoris. Statymo atramos ir pagrindo rėmai skaičiuojami atskirai.'}</p>
 </details>
 {#if m.mode==='hanging'}
  <details><summary>Taškų apkrovos · vienodų tarpų modelis <small>{load.peak===null?'Apkrovos neskaičiuojamos':'Didžiausia '+f(load.peak)+' kg'}</small></summary>
   <SupportLoads {load} onchange={supportCount=>onchange({...m,supportCount})} onoffset={supportOffset=>onchange({...m,supportOffset})}/>
  </details>
  <details><summary>Įrangos vienetiniai svoriai · visam projektui</summary>
   <dl class="spec-list">
    {#each equipmentKeys as key}<div><dt>{equipmentFields[key].name}</dt><dd>{weights[key]===null?'Nenurodyta':f(weights[key])+' '+equipmentFields[key].unit}</dd></div>{/each}
    {#each ([1,0.5] as const) as length}
     {#if length===1?plan.fullFrames:plan.halfFrames}
      {@const weight=hangingFrameWeight(screen,length)}
      <div><dt>{f(length)} m pakabinimo rėmas</dt><dd>{weight===null?'Nenurodyta':f(weight)+' kg/vnt.'}</dd></div>
     {/if}
    {/each}
   </dl>
  </details>
 {/if}
</section>
<style>
 .mounting{background:#1b222c;border:1px solid #354352;border-radius:10px;padding:clamp(14px,2vw,22px);margin-bottom:20px}
 h2{margin:0 0 1rem;font-size:1.15rem}
 .controls,.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.65rem 1rem}
 .field{font-size:.8rem;color:#b9c6d3;margin:0}.field select,.field input{font-size:.86rem;margin-top:.3rem}
 .metrics{background:#152029;border:1px solid #344854;border-radius:8px;margin:.9rem 0;padding:.8rem 1rem}
 dt,.help,small{font-size:.79rem;color:#b1c0cd}.metrics dd{margin:.2rem 0;font-size:1.36rem;font-weight:700;font-variant-numeric:tabular-nums}
 .warning{color:#ffca7c;font-size:.85rem}
 details{border-top:1px solid #354352}summary{cursor:pointer;font-size:.88rem;font-weight:600;color:#98e7d9;padding:.72rem 0}
 summary small{font-weight:400;margin-left:.4rem}.spec-list{margin:0 0 .8rem}.spec-list div{padding:.55rem 0}.length{max-width:14rem;margin:0 0 .8rem}
</style>
