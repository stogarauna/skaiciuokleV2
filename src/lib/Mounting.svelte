<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import {onDestroy} from 'svelte';
 import {supportLoads} from './support-loads';
 import {requiresHalfFramePosition} from './sling-loads';
 import ScreenElevation from './ScreenElevation.svelte';
 import ModelViewBar from './ModelViewBar.svelte';
 import SupportLoads from './SupportLoads.svelte';
 import ManualSupportGeometry from './ManualSupportGeometry.svelte';
 import type {Screen} from './project';
 import {configuredTruss,defaultMounting,defaultManualSimulation,catalogWeights,hangingPlan,selectedSlingLength,mountingSummary,trussSourceLabels,type Mounting,type EquipmentWeights} from './mounting';
 import {readVwxScene} from './drawing-files';
 import {mountingDrawingReader,mountingOverviewObjects,trussParts,vwxMounting} from './vwx-mounting';
 import {projectTrusses,projectHangingWeight} from './rigging-summary';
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
 $: chooseHalfFrame=requiresHalfFramePosition(screen);
 $: summary=mountingSummary(screen,weights,truss);
 $: estimatedScreen=m.mode==='hanging'&&(truss.source==='bounds'||truss.source==='width');
 const weightGroups=[['panels','LED panelės'],['trusses','Santvaros'],['frames','Pakabinimo rėmai'],['slings','Stropai'],['shackles','Šekeliai']] as const;
 let showProjectWeight=false;
 let showPointLoads=false;
 let incompleteGeometry=false;
 $: canSimulate=m.mode==='hanging'&&!drawings?.vwxModels?.length&&(truss.source==='manual'||truss.source==='width');
 $: simulation=canSimulate?m.manualSimulation??defaultManualSimulation(screen):undefined;
 $: simulatedScreen=simulation?.enabled?screen.id:'';
 $: if(simulatedScreen)showPointLoads=true;
 function toggleSimulation(enabled:boolean){
  if(!simulation)return;
  incompleteGeometry=false;
  onchange({...m,manualSimulation:{...simulation,enabled}});
 }
 function setIncomplete(value:boolean){incompleteGeometry=value;}
 $: riggingProject={screens,drawings};
 $: projectTrussLengths=drawings?.vwxModels?.length?projectTrusses(riggingProject,readDrawing):undefined;
 function screenLoad(current:Screen,equipment:EquipmentWeights,lengths:typeof projectTrussLengths){
  const fallback=configuredTruss(current,!!lengths);
  return lengths
   ? lengths.then(trusses=>supportLoads(current,equipment,trusses.get(current.id)??fallback))
   : supportLoads(current,equipment,fallback);
 }
 $: pointLoad=screenLoad(screen,weights,m.mode==='hanging'?projectTrussLengths:undefined);
 function projectWeight(project:typeof riggingProject,equipment:EquipmentWeights,lengths:typeof projectTrussLengths){
  return lengths?lengths.then(map=>projectHangingWeight(project,equipment,map)):projectHangingWeight(project,equipment,new Map());
 }
 $: weight=projectWeight(riggingProject,weights,projectTrussLengths);
 const f=(n:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3}).format(n);
 function setManualLength(input:HTMLInputElement){
  if(!input.reportValidity())return;
  onchange({...m,manualTrussM:input.value===''?undefined:input.valueAsNumber});
 }
</script>
<section class="mounting" aria-label={'Montavimas ir svoris · '+screen.name}>
 {#key screen.id}
 <h2>{screen.name}</h2>
 <div class="controls">
  <label class="field">Montavimo būdas<select value={m.mode} on:change={e=>onchange({...m,mode:e.currentTarget.value as Mounting['mode']})}><option value="hanging">Kabinamas</option><option value="standing">Statomas</option></select></label>
  {#if m.mode==='hanging'}
   <label class="field">Santvaros tipas<select value={m.truss} on:change={e=>onchange({...m,truss:e.currentTarget.value as Mounting['truss']})}><option value="trussF45">Global Truss F45</option><option value="truss30">Prolyte H30V</option></select></label>
   <label class="field">Stropų ilgis<select value={selectedSlingLength(m)} on:change={e=>onchange({...m,slingLength:+e.currentTarget.value as 1|2|3})}>{#each [1,2,3] as n}<option value={n}>{n} m</option>{/each}</select></label>
   {#if chooseHalfFrame}
    <label class="field">0,5 m rėmo vieta ekrane
     <select value={m.halfFrameAfter!==undefined&&m.halfFrameAfter<=plan.fullFrames?m.halfFrameAfter:''}
      on:change={e=>onchange({...m,halfFrameAfter:e.currentTarget.value===''?undefined:Number(e.currentTarget.value)})}>
      <option value="">Pasirinkite vietą</option>
      {#each Array.from({length:plan.fullFrames+1},(_,i)=>i) as before}
       <option value={before}>{f(before)}–{f(before+0.5)} m</option>
      {/each}
     </select>
     <small>Nuo ekrano pradžios didėjančių santvaros koordinačių kryptimi.</small>
    </label>
   {/if}
  {/if}
 </div>
 <dl class="metrics">
  {#if m.mode==='hanging'}
   <div><dt>Santvaros ilgis</dt><dd>{truss.metres===null?'—':(truss.source==='bounds'?'≈ ':'')+f(truss.metres)+' m'}</dd><small>{trussSourceLabels[truss.source]}</small></div>
  {/if}
  <div><dt>{m.mode==='hanging'?'Pasirinkto ekrano kabinamas svoris':'Panelių svoris'}</dt><dd>{estimatedScreen?'≈ ':''}{f(summary.total)} kg</dd>{#if summary.incomplete}<small class="warning">Nepilna suma</small>{/if}</div>
 </dl>
 {#if m.mode==='hanging'}
  {#if simulation}
   <label class="manual-toggle"><input type="checkbox" checked={simulation.enabled}
    on:change={e=>toggleSimulation(e.currentTarget.checked)}/>Rankinis modeliavimas</label>
   {#if simulation.enabled}
    <ManualSupportGeometry {simulation} defaultOffset={m.supportOffset??0.5}
     onchange={manualSimulation=>onchange({...m,manualSimulation})} oninvalid={setIncomplete}/>
   {/if}
  {/if}
  {#await pointLoad}
   <p role="status">Skaitomi kabinimo taškai iš VWX brėžinio…</p>
  {:then load}
   {#if !simulation?.enabled||!incompleteGeometry}
    <details bind:open={showPointLoads}><summary>Taškų apkrovos · {load.source==='vwx'?'VWX brėžinys':load.manualSimulation?'rankinis modelis':'vienodi tarpai'} <small>{load.peak===null?'Apkrovos neskaičiuojamos':'Didžiausia '+f(load.peak)+' kg'}</small></summary>
     <SupportLoads {load} screenSpan={load.manualSimulation&&simulation?{start:simulation.screenStart,end:simulation.screenStart+plan.width}:undefined}
      onchange={supportCount=>onchange({...m,supportCount})} onoffset={supportOffset=>onchange({...m,supportOffset})}/>
    </details>
   {/if}
  {:catch}
   <p class="warning" role="status">Nepavyko apskaičiuoti taškų apkrovų. Patikrinkite projekto kabinimo duomenis.</p>
  {/await}
  {#each summary.issues as issue}<p class="warning">{issue}</p>{/each}
  {#if !simulation?.enabled&&(truss.source==='width'||truss.source==='manual')}
   <details><summary>Įvesti išmatuotą santvaros ilgį</summary>
    <label class="field length">Santvaros ilgis, m<input type="number" min="0.001" max="1000" step="any" placeholder={f(plan.width)} value={m.manualTrussM??''} on:change={e=>setManualLength(e.currentTarget)}/></label>
   </details>
  {/if}
 {/if}
 {#if loading}<p role="status">Skaitomas VWX brėžinys…</p>
 {:else if view?.scene&&rig}<VwxTrusses {overview} {ontoggle} {screen} model={view.model} scene={view.scene} {rig} mounting={m} {onchange}
  loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else}
  {#if view}<p class="warning">Nepavyko perskaityti „{view.model.name}“. Įkelkite brėžinį iš naujo.</p>{/if}
  <ModelViewBar title={'Vaizdas iš priekio · '+(overview?'Visas modelis':screen.name)} {overview} {ontoggle}/>
  <ScreenElevation screens={overview?screens:[screen]}/>
 {/if}
 {#if m.mode==='hanging'}
  <details><summary>Pakabinimo komplektacija <small>{plan.attachments} strop. · {plan.attachments} šek.</small></summary>
   <dl class="spec-list"><div><dt>Ekrano plotis</dt><dd>{f(plan.width)} m</dd></div><div><dt>Pakabinimo rėmai</dt><dd>{[plan.fullFrames && `${plan.fullFrames} × 1 m`,plan.halfFrames && `${plan.halfFrames} × 0,5 m`].filter(Boolean).join(' + ')||'—'}</dd></div><div><dt>Stropai / šekeliai</dt><dd>{plan.attachments} / {plan.attachments} vnt.</dd></div></dl>
  </details>
 {/if}
 <details><summary>Svorio suvestinė · {screen.name} <small>{estimatedScreen?'≈ ':''}{f(summary.total)} kg{summary.incomplete?' · nepilna suma':''}</small></summary>
  <dl class="spec-list">{#each summary.lines as line}<div><dt>{line.name} · {f(line.quantity)} {line.unit}</dt><dd>{line.kg===null?'Svoris nenurodytas':f(line.quantity*line.kg)+' kg'}</dd></div>{/each}</dl>
  <p class="help">{m.mode==='hanging'?'Į svorį įtrauktos panelės, santvara, pakabinimo rėmai, stropai ir šekeliai. Varikliai, grandinės ir kabeliai skaičiuojami atskirai.':'Rodomas panelių svoris. Statymo atramos ir pagrindo rėmai skaičiuojami atskirai.'}</p>
 </details>
 {/key}
 {#await weight}
  <p role="status">Skaičiuojamas viso projekto kabinamas svoris…</p>
 {:then result}
  <details class="project-weight" bind:open={showProjectWeight}>
   <summary>Viso projekto kabinamas svoris <strong>{result.missing.size&&result.total===0?'Svoris nenustatytas':(result.estimated?'≈ ':'')+f(result.total)+' kg'}</strong>{#if result.missing.size}<small class="warning">Nepilna suma</small>{/if}</summary>
   {#if result.count}
    <p class="help">Kabinami ekranai · {result.count}</p>
    <dl class="spec-list">{#each weightGroups as [group,label]}
     <div><dt>{label}</dt><dd>{#if result.missing.has(group)}{result.groups[group]>0?f(result.groups[group])+' kg · nepilna suma':'Trūksta duomenų'}{:else}{f(result.groups[group])} kg{/if}</dd></div>
    {/each}</dl>
    <p class="help">Variklių, grandinių ir kabelių svoris skaičiuojamas atskirai.</p>
    {#if result.estimated}<p class="help">Dalis santvarų ilgių įvertinta pagal ekrano plotį arba VWX gabaritus.</p>{/if}
   {:else}<p class="help">Projekte nėra kabinamų ekranų.</p>{/if}
  </details>
 {:catch}
  <p class="warning" role="status">Nepavyko suskaičiuoti viso projekto kabinamo svorio. Patikrinkite VWX brėžinį.</p>
 {/await}
</section>
<style>
 .mounting{background:#1b222c;border:1px solid #354352;border-radius:10px;padding:clamp(14px,2vw,22px);margin-bottom:20px}
 h2{margin:0 0 1rem;font-size:1.15rem}
 .controls,.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.65rem 1rem}
 .manual-toggle{display:flex;align-items:center;gap:.5rem;width:max-content;font-size:.9rem;font-weight:600;cursor:pointer;margin:.7rem 0}
 .manual-toggle input{width:1rem;height:1rem;margin:0;accent-color:#65d4bf}
 .field{font-size:.8rem;color:#b9c6d3;margin:0}.field select,.field input{font-size:.86rem;margin-top:.3rem}
 .metrics{background:#152029;border:1px solid #344854;border-radius:8px;margin:.9rem 0;padding:.8rem 1rem}
 dt,.help,small{font-size:.79rem;color:#b1c0cd}.metrics dd{margin:.2rem 0;font-size:1.36rem;font-weight:700;font-variant-numeric:tabular-nums}
 .warning{color:#ffca7c;font-size:.85rem}
 details{border-top:1px solid #354352}summary{cursor:pointer;font-size:.88rem;font-weight:600;color:#98e7d9;padding:.72rem 0}
 .project-weight summary strong{margin-left:.65rem;color:#edf4fa;font-size:1rem;font-variant-numeric:tabular-nums}
 summary small{font-weight:400;margin-left:.4rem}.spec-list{margin:0 0 .8rem}.spec-list div{padding:.55rem 0}.length{max-width:14rem;margin:0 0 .8rem}
</style>
