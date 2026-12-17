<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import MountSource from './MountSource.svelte';
 import {mountScreen} from './drawing-mount';
 import {onDestroy} from 'svelte';
 import {supportLoads} from './support-loads';
 import ScreenElevation from './ScreenElevation.svelte';
 import ModelViewBar from './ModelViewBar.svelte';
 import SupportLoads from './SupportLoads.svelte';
 import type {Screen} from './project';
 import {configuredTruss,defaultMounting,catalogWeights,hangingPlan,mountingInfo,mountingSummary,trussSourceLabels,type Mounting,type EquipmentWeights} from './mounting';
 import {readVwxScene} from './drawing-files';
 import {mountingDrawingReader,readMountView,mountingOverviewObjects,trussParts,vwxMounting} from './vwx-mounting';
 import {projectTrusses,projectHangingWeight} from './rigging-summary';
 import VwxTrusses from './VwxTrusses.svelte';
 import type {DrawingProject} from './drawing-project';
 export let drawings:DrawingProject|undefined=undefined;
 export let screen:Screen;
 export let screens:Screen[];
 export let weights:EquipmentWeights=catalogWeights();
 export let onchange:(m:Mounting)=>void;
 const readDrawing=mountingDrawingReader(readVwxScene);
 let view:Awaited<ReturnType<typeof readMountView>>,revision=0,loading=false;
 let lastFiles:DrawingProject|undefined,lastKey='';
 async function restore(files:DrawingProject|undefined,s:Screen){
  const mount=s.mounting;
  const key=JSON.stringify([s.id,mount?.source,mount?.drawingHash,mountScreen(s).vwxSource,
   Object.keys(mount?.vwxTrusses??{}).sort(),files?.plan?mount?.drawingSlingM:undefined]);
  if(files===lastFiles&&key===lastKey)return;
  lastFiles=files;lastKey=key;
  const request=++revision;
  view=undefined;
  loading=mount?.source==='drawing'&&!!files;
  if(!loading)return;
  try{
   const next=await readMountView(s,files,readDrawing);
   if(request===revision)view=next;
  }finally{if(request===revision)loading=false;}
 }
 onDestroy(()=>{revision++;});
 let m:Mounting;
 $: m={source:'manual',...screen.mounting??defaultMounting()};
 $: fromDrawing=m.source==='drawing';
 $: linked=mountScreen(screen);
 $: void restore(drawings,screen);
 $: parts=view?.scene?trussParts(view.scene):[];
 $: rig=view?.scene&&view.model?vwxMounting(screen,view.model,view.scene,parts):undefined;
 $: truss=rig?.truss??view?.plan??configuredTruss(screen);
 $: info=mountingInfo(screen,truss);
 $: plan=hangingPlan(screen);
 $: summary=mountingSummary(screen,weights,truss);
 $: estimatedScreen=info.mode==='hanging'&&(truss.source==='bounds'||truss.source==='width');
 $: load=supportLoads(screen,weights,truss);
 const weightGroups=[['panels','LED panelės'],['trusses','Santvaros'],['frames','Pakabinimo rėmai'],['slings','Stropai'],['shackles','Šekeliai']] as const;
 let showProjectWeight=false;
 export let onselect:(id:string)=>void=()=>{};
 export let ondrawings:()=>void=()=>{};
 let showScreens=false;
 async function projectWeight(items:Screen[],files:DrawingProject|undefined,equipment:EquipmentWeights){
  const project={screens:items,drawings:files};
  const trusses=await projectTrusses(project,readDrawing);
  return {...projectHangingWeight(project,equipment,trusses),
   rows:items.map(s=>({screen:s,info:mountingInfo(s,trusses.get(s.id)??configuredTruss(s))}))};
 }
 $: weight=projectWeight(screens,drawings,weights);
 const f=(n:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3}).format(n);
</script>
<section class="mounting" aria-label={'Montavimas ir svoris · '+screen.name}>
 {#key screen.id}
 <h2>{screen.name}</h2>
 <MountSource {screen} {m} {drawings} {view} {loading} {info} {onchange} {ondrawings}/>
 <dl class="metrics">
  {#if info.mode==='hanging'}
   <div><dt>Santvaros ilgis</dt><dd>{truss.metres===null?'—':(truss.source==='bounds'?'≈ ':'')+f(truss.metres)+' m'}</dd><small>{trussSourceLabels[truss.source]}</small></div>
  {/if}
  <div><dt>{info.mode==='hanging'?'Pasirinkto ekrano kabinamas svoris':'Panelių svoris'}</dt><dd>{estimatedScreen?'≈ ':''}{f(summary.total)} kg</dd>{#if summary.incomplete}<small class="warning">Nepilna suma</small>{/if}</div>
 </dl>
 {#if !loading}
  {#each summary.issues as issue}{#if issue!==info.slingNote}<p class="warning">{issue}</p>{/if}{/each}
 {/if}
 {#if loading}<p role="status">Skaitomas VWX brėžinys…</p>
 {:else if view?.scene&&view.model&&rig}<VwxTrusses {overview} {ontoggle} screen={linked} model={view.model} scene={view.scene} {rig} mounting={m} {onchange}
  loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else}
  {#if view?.model}<p class="warning">Nepavyko perskaityti „{view.model.name}“. Įkelkite brėžinį iš naujo.</p>{/if}
  <ModelViewBar title={'Vaizdas iš priekio · '+(overview?'Visas modelis':screen.name)} {overview} {ontoggle}/>
  <ScreenElevation screens={overview?screens:[screen]}/>
 {/if}
 {#if info.mode==='hanging'}
  <details><summary>Pakabinimo komplektacija <small>{plan.attachments} strop. · {plan.attachments} šek.</small></summary>
   <dl class="spec-list"><div><dt>Ekrano plotis</dt><dd>{f(plan.width)} m</dd></div><div><dt>Pakabinimo rėmai</dt><dd>{[plan.fullFrames && `${plan.fullFrames} × 1 m`,plan.halfFrames && `${plan.halfFrames} × 0,5 m`].filter(Boolean).join(' + ')||'—'}</dd></div><div><dt>Stropai / šekeliai</dt><dd>{plan.attachments} / {plan.attachments} vnt.</dd></div></dl>
  </details>
 {/if}
 <details><summary>Svorio suvestinė · {screen.name} <small>{estimatedScreen?'≈ ':''}{f(summary.total)} kg{summary.incomplete?' · nepilna suma':''}</small></summary>
  <dl class="spec-list">{#each summary.lines as line}<div><dt>{line.name} · {f(line.quantity)} {line.unit}</dt><dd>{line.kg===null?'Svoris nenurodytas':f(line.quantity*line.kg)+' kg'}</dd></div>{/each}</dl>
  <p class="help">{info.mode==='hanging'?'Varikliai, grandinės ir kabeliai skaičiuojami atskirai.':info.mode==='standing'?'Statymo atramos ir pagrindo rėmai skaičiuojami atskirai.':'Kol montavimo būdas neaiškus, rodomas tik panelių svoris.'}</p>
 </details>
 {#if info.mode==='hanging'}
  <details><summary>Taškų apkrovos · vienodų tarpų modelis <small>{load.peak===null?'Apkrovos neskaičiuojamos':'Didžiausia '+f(load.peak)+' kg'}</small></summary>
   <SupportLoads {load} {fromDrawing} onchange={supportCount=>onchange({...m,supportCount})} onoffset={supportOffset=>onchange({...m,supportOffset})}/>
  </details>
 {/if}
 {/key}
 {#await weight}
  <p role="status">Skaičiuojamas viso projekto kabinamas svoris…</p>
 {:then result}
  {#if screens.length>1}
   <details bind:open={showScreens}>
    <summary>Kabinimas pagal ekranus <small>Kabinami · {result.count} &nbsp; Statomi · {screens.length-result.count-result.unknown} &nbsp; Tikslinti · {result.unknown}</small></summary>
    <div class="scroll"><table>
     <thead><tr><th>Ekranas</th><th>Šaltinis</th><th>Montavimas</th><th>Santvara</th><th>Stropai</th></tr></thead>
     <tbody>{#each result.rows as row}
      <tr class:active={screen.id===row.screen.id}>
       <td><button type="button" class="secondary" on:click={()=>onselect(row.screen.id)}>{row.screen.name}</button></td>
       <td>{row.screen.mounting?.source==='drawing'?'Brėžinys':'Rankinis'}</td>
       <td>{row.info.mode==='standing'?'Statomas':row.info.mode==='hanging'?'Kabinamas':'Tikslinti'}</td>
       <td>{row.info.mode==='hanging'?row.info.trussName||'Tikslinti':'—'}{#if row.info.mode==='hanging'&&row.info.run}<br/><small>{row.info.run}</small>{/if}</td>
       <td>{row.info.mode==='hanging'?row.info.sling===null?'Tikslinti':f(row.info.sling)+' m':'—'}</td>
      </tr>
     {/each}</tbody>
    </table></div>
   </details>
  {/if}
  {#if result.unknown}<p class="warning">Į kabinamą svorį neįtraukti ekranai, kurių montavimo būdą reikia patikslinti ({result.unknown}).</p>{/if}
  <details class="project-weight"  bind:open={showProjectWeight}>
   <summary>Viso projekto kabinamas svoris <strong>{(result.unknown||result.missing.size)&&result.total===0?'Svoris nenustatytas':(result.estimated?'≈ ':'')+f(result.total)+' kg'}</strong>{#if result.unknown||result.missing.size}<small class="warning">Nepilna suma</small>{/if}</summary>
   {#if result.count}
    <p class="help">Kabinami ekranai · {result.count}</p>
    <dl class="spec-list">{#each weightGroups as [group,label]}
     <div><dt>{label}</dt><dd>{#if result.missing.has(group)}{result.groups[group]>0?f(result.groups[group])+' kg · nepilna suma':'Trūksta duomenų'}{:else}{f(result.groups[group])} kg{/if}</dd></div>
    {/each}</dl>
    <p class="help">Variklių, grandinių ir kabelių svoris skaičiuojamas atskirai.</p>
    {#if result.estimated}<p class="help">Dalis santvarų ilgių įvertinta pagal ekrano plotį arba VWX geometriją.</p>{/if}
   {:else if !result.unknown}<p class="help">Projekte nėra kabinamų ekranų.</p>{/if}
  </details>
 {:catch}
  <p class="warning" role="status">Nepavyko suskaičiuoti viso projekto kabinamo svorio. Patikrinkite VWX brėžinį.</p>
 {/await}
</section>
<style>
 .mounting{background:#1b222c;border:1px solid #354352;border-radius:10px;padding:clamp(14px,2vw,22px);margin-bottom:20px}
 h2{margin:0 0 1rem;font-size:1.15rem}
 .metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.65rem 1rem}
 .scroll{overflow-x:auto;margin-bottom:.75rem}
 table{width:100%;font-size:.83rem;border-collapse:collapse}
 th,td{text-align:left;padding:.45rem .7rem;border-bottom:1px solid #354352}
 th{color:#b9c6d3}.active{background:#263743}
 .metrics{background:#152029;border:1px solid #344854;border-radius:8px;margin:.9rem 0;padding:.8rem 1rem}
 dt,.help,small{font-size:.79rem;color:#b1c0cd}.metrics dd{margin:.2rem 0;font-size:1.36rem;font-weight:700;font-variant-numeric:tabular-nums}
 .warning{color:#ffca7c;font-size:.85rem}
 details{border-top:1px solid #354352}summary{cursor:pointer;font-size:.88rem;font-weight:600;color:#98e7d9;padding:.72rem 0}
 .project-weight summary strong{margin-left:.65rem;color:#edf4fa;font-size:1rem;font-variant-numeric:tabular-nums}
 summary small{font-weight:400;margin-left:.4rem}.spec-list{margin:0 0 .8rem}.spec-list div{padding:.55rem 0}
</style>
