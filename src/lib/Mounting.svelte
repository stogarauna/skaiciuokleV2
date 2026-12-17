<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import MountSource from './MountSource.svelte';
 import TrussPicker from './TrussPicker.svelte';
 import {mountScreen} from './drawing-mount';
 import {onDestroy,tick} from 'svelte';
 import ScreenElevation from './ScreenElevation.svelte';
 import ModelViewBar from './ModelViewBar.svelte';
 import type {Screen} from './project';
 import {configuredTruss,defaultMounting,catalogWeights,hangingPlan,mountingInfo,mountingSummary,trussSourceLabels,withManualTruss,type Mounting,type EquipmentWeights} from './mounting';
 import {mountingPanelOwners,type mountingDrawingReader,readMountView,mountingOverviewObjects,trussParts,vwxMounting} from './vwx-mounting';
 import {drawingMotorCount,type mountingRows,projectHangingWeight,type ReportTruss} from './rigging-summary';
 import {defaultRigSettings,type Rig,type RigSettings} from './rigs';
 import MotorSettings from './MotorSettings.svelte';
 import MountingFront from './MountingFront.svelte';
 import VwxTrusses from './VwxTrusses.svelte';
 import type {DrawingProject} from './drawing-project';
 export let drawings:DrawingProject|undefined=undefined;
 export let screen:Screen;
 export let screens:Screen[];
 export let rigs:Rig[]|undefined=undefined;
 export let weights:EquipmentWeights=catalogWeights();
 export let onchange:(id:string,m:Mounting)=>void;
 export let onbeam:(id:string,patch:{model:string}|{length:number|null})=>void;
 export let onmark:(hash:string,id:string)=>void;
 export let onselect:(id:string)=>void;
 export let ondrawings:()=>void;
 export let readDrawing:ReturnType<typeof mountingDrawingReader>;
 export let report:ReadonlyMap<string,ReportTruss>;
 export let resolving:boolean;
 export let failed:boolean;
 export let rows:ReturnType<typeof mountingRows>;
 export let projectModels:string[];
 export let oncreate:(s:Screen)=>void;
 export let onrig:(rig:Rig)=>void;
 export let onremove:(rig:Rig)=>void;
 $: result=projectHangingWeight({screens,drawings,rigs},weights,report);
 $: pointTotal=rows.reduce((n,r)=>n+(r.info.mode==='hanging'?r.info.points:0),0);
 let scroller:HTMLDivElement;
 let expanded='';
 $: if(expanded&&expanded!==screen.id)expanded='';
 async function showSelection(container:HTMLDivElement,id:string,fromModel=false){
  await tick();
  if(!container||id!==screen.id)return;
  const row=container.querySelector<HTMLElement>('tr[aria-current="true"]');
  if(!row)return;
  const bounds=container.getBoundingClientRect();
  const top=bounds.top+(container.querySelector('thead')?.offsetHeight??0);
  const target=row.getBoundingClientRect();
  const extra=container.querySelector('tr.extra')?.getBoundingClientRect();
  const bottom=extra&&extra.bottom-target.top<bounds.bottom-top?extra.bottom:target.bottom;
  if(target.top<top)container.scrollTop+=target.top-top;
  else if(bottom>bounds.bottom)container.scrollTop+=bottom-bounds.bottom;
  if(fromModel){
   container.scrollLeft=0;
   row.scrollIntoView({block:'nearest',inline:'nearest'});
  }
 }
 $: if(scroller)void showSelection(scroller,screen.id);
 function toggleRow(id:string){
  expanded=expanded===id?'':id;
  if(expanded)void showSelection(scroller,id);
 }
 export function pickScreen(id:string){
  onselect(id);
  void showSelection(scroller,id,true);
 }
 let view:Awaited<ReturnType<typeof readMountView>>,revision=0,loading=false;
 let lastFiles:DrawingProject|undefined,lastKey='';
 async function restore(files:DrawingProject|undefined,s:Screen,all:boolean){
  // Keep the original VWX projection available when only the mounting mode is manual.
  if(all&&s.vwxSource&&s.mounting?.source==='manual')s={...s,mounting:{...s.mounting,source:'drawing',drawingWall:undefined}};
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
 $: linked=mountScreen(screen);
 $: void restore(drawings,screen,overview);
 $: parts=view?.scene?trussParts(view.scene):[];
 $: rig=view?.scene&&view.model?vwxMounting(screen,view.model,view.scene,parts):undefined;
 let truss:ReportTruss;
 $: truss=report.get(screen.id)??configuredTruss(screen);
 $: rigSettings=truss.shared??m.rigging??defaultRigSettings();
 $: sharedWith=truss.shared?rows.filter(r=>r.truss.shared?.id===truss.shared?.id&&r.screen.id!==screen.id&&r.info.mode==='hanging'):[];
 function editRig(patch:Partial<RigSettings>){
  if(truss.shared)onrig({...truss.shared,...patch});
  else onchange(screen.id,{...screen.mounting??defaultMounting(),rigging:{...rigSettings,...patch}});
 }
 $: owners=view?.scene?mountingPanelOwners(view.scene.panels,screens,view.model.hash,report):new Map<string,string>();
 $: info=mountingInfo(screen,truss);
 function setTruss(target:Screen,beam:ReportTruss,value:string){
  const model=value.trim();
  const settings=target.mounting??defaultMounting();
  if(beam.shared){
   onbeam(beam.shared.id,{model});
  }else if(settings.source==='drawing'){
   const current=target.id===screen.id?view:undefined;
   const drawingHash=settings.drawingHash??beam.hash??beam.drawing?.hash??current?.model?.hash??(current?.plan?drawings?.plan:undefined);
   onchange(target.id,{...settings,drawingHash,drawingTrussName:model||undefined});
  }else onchange(target.id,withManualTruss(settings,model));
 }
 $: plan=hangingPlan(screen);
 $: summary=mountingSummary(screen,weights,truss);
 $: estimatedScreen=info.mode==='hanging'&&(truss.source==='bounds'||truss.source==='width'||summary.lines.some(line=>line.group==='trusses'&&line.kg!==null));
 const weightGroups=[['panels','LED panelės'],['trusses','Santvaros'],['frames','Pakabinimo rėmai'],['slings','Stropai'],['shackles','Šekeliai']] as const;
 let showProjectWeight=false;
 const f=(n:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3}).format(n);
</script>
<section class="mounting" aria-label={'Montavimas ir svoris · '+screen.name}>
 <div class="table-title">
  <h2>Kabinimas pagal ekranus</h2>
  {#if failed}<small class="warning">Nepavyko perskaityti brėžinio</small>
  {:else}
   <small>{result.count} kab. · {screens.length-result.count-result.unknown} stat.{#if result.unknown} · Tikslinti {result.unknown}{/if}</small>
   <strong>{pointTotal} tšk.</strong>
  {/if}
 </div>
 <div class="scroll" bind:this={scroller}>
  <table aria-label="Kabinimas pagal ekranus" aria-busy={resolving}>
   <thead><tr>
    <th scope="col">Ekranas</th><th scope="col">Montavimas</th><th scope="col">Taškai</th>
    <th scope="col">Santvara</th><th scope="col" title="Santvaros ilgis">Ilgis, m</th>
    <th scope="col">Stropai, m</th><th scope="col">Stropai, vnt.</th>
    <th scope="col" title="Po vieną šekelį stropui">Šekeliai, vnt.</th>
    <th scope="col" title="Pakabinimo rėmų kiekis ir ilgis">Rėmai</th>
   </tr></thead>
   <tbody>
    {#each rows as row (row.screen.id)}
     <MountSource {...row} {drawings} {rigs} {weights} {projectModels} active={screen.id===row.screen.id} open={expanded===row.screen.id}
      view={screen.id===row.screen.id?view:undefined} {loading}
      {onselect} {oncreate} {onrig} {onremove} ontoggle={()=>toggleRow(row.screen.id)}
      onchange={next=>onchange(row.screen.id,next)} ontruss={model=>setTruss(row.screen,row.truss,model)} {onbeam} {ondrawings}/>
    {/each}
   </tbody>
  </table>
 </div>
 {#if info.mode==='hanging'}
  {#key screen.id}
   <TrussPicker quick label={screen.name} {projectModels} maxlength={truss.shared?200:100} value={info.trussName}
    title={truss.shared?'Keičiama visiems santvaros „'+truss.shared.name+'“ ekranams':''}
    onchange={model=>setTruss(screen,truss,model)}/>
  {/key}
 {/if}
 {#if screens.length>1}
  <p class="help">Paspaudus ekraną vaizde, pažymima jo eilutė. Bendri taškai įskaičiuoti prie kiekvieno ekrano.</p>
 {/if}
 <div class="selected-info">
  <strong>{screen.name}</strong>
  {#if info.mode==='hanging'}<span>{truss.shared?'Santvara '+truss.shared.name:trussSourceLabels[truss.source]}</span>{/if}
  <span>{info.mode==='hanging'?(truss.shared?'Su visa santvara':'Kabinamas svoris'):'Panelės'} · <b>{estimatedScreen?'≈ ':''}{f(summary.total)} kg</b></span>
  {#if summary.incomplete}<span class="warning">Nepilna suma</span>{/if}
  {#if info.mode!=='standing'&&info.hash&&(view?.scene||view?.plan)}
   <button class="secondary" type="button" on:click={()=>info.hash&&onmark(info.hash,screen.id)}>Žymėti taškus plane</button>
  {/if}
 </div>
 {#if !loading&&!failed}
  {#if info.mode==='hanging'}
   {#if sharedWith.length}
    <p class="help">Ši santvara ir jos motorai bendri su kitais ekranais ({sharedWith.map(r=>r.screen.name).join(', ')}).</p>
   {/if}
   {#key screen.id}
    <MotorSettings settings={rigSettings} detected={truss.shared?null:drawingMotorCount(truss)} onchange={editRig}/>
   {/key}
   {#if !truss.shared&&!info.points}
    <p class="warning">Įveskite taškų kiekį arba pažymėkite taškus plane.</p>
   {/if}
   {#if m.shackleCount!==undefined&&m.shackleCount!==plan.shackleCount}
    <p class="warning">Anksčiau įvestas šekelių kiekis ({m.shackleCount} vnt.) nebetaikomas. Kiekį lemia ekrano stropai.</p>
   {/if}
   {#if m.source==='drawing'&&m.drawingSupportCount!==undefined}<p class="help">Pakeistas taškų kiekis. Jų vietos brėžinyje nekeičiamos.</p>{/if}
  {/if}
  {#if summary.weightNotice}<p class="warning">{summary.weightNotice}</p>{/if}
  {#if summary.issues.length}<p class="warning">{summary.issues.join(' ')}</p>{/if}
 {/if}
 {#key screen.id}
 {#if loading}<p role="status">Skaitomas VWX brėžinys…</p>
 {:else if overview&&view?.scene&&view.model&&(m.source==='manual'||truss.shared)}
  <MountingFront {owners} onselect={pickScreen} {overview} {ontoggle} screen={linked} scene={view.scene} trusses={[]}
   points={[]} loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else if view?.scene&&view.model&&truss.shared?.origin?.hash===view.model.hash}
  <MountingFront {owners} onselect={pickScreen} {overview} {ontoggle} screen={linked} scene={view.scene} trusses={truss.shared.origin.segmentIds}
   points={truss.shared.origin.pointIds} loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else if view?.scene&&view.model&&rig&&!truss.shared}<VwxTrusses {owners} onselect={pickScreen} {overview} {ontoggle} screen={linked} model={view.model} scene={view.scene} {rig} mounting={m} onchange={next=>onchange(screen.id,next)}
  loadOverview={mountingOverviewObjects.bind(null,screens,drawings,view.model,readDrawing)}/>
 {:else}
  {#if view?.model&&!view.scene}<p class="warning">Nepavyko perskaityti „{view.model.name}“. Įkelkite brėžinį iš naujo.</p>{/if}
  <ModelViewBar title={'Vaizdas iš priekio · '+(overview?'Visas modelis':screen.name)} {overview} {ontoggle}/>
  <ScreenElevation screens={overview?screens:[screen]} selected={screen.id} onselect={pickScreen}/>
 {/if}
 <details><summary>Svorio suvestinė · {screen.name} <small>{estimatedScreen?'≈ ':''}{f(summary.total)} kg{summary.incomplete?' · nepilna suma':''}</small></summary>
  <dl class="spec-list">{#each summary.lines as line}
    <div><dt>{line.name} · {f(line.quantity)} {line.unit}{#if line.group==='trusses'&&line.kg!==null} × {f(line.kg)} kg/m{/if}</dt>
     <dd>{line.kg===null?'Svoris nenurodytas':(line.group==='trusses'?'≈ ':'')+f(line.quantity*line.kg)+' kg'}</dd></div>
   {/each}</dl>
  <p class="help">{info.mode==='hanging'?'Varikliai, grandinės ir kabeliai skaičiuojami atskirai.':info.mode==='standing'?'Statymo atramos ir pagrindo rėmai skaičiuojami atskirai.':'Kol montavimo būdas neaiškus, rodomas tik panelių svoris.'}</p>
 </details>
 {/key}
 {#if !failed}
  {#if result.unknown}<p class="warning">Į kabinamą svorį neįtraukti ekranai, kurių montavimo būdą reikia patikslinti ({result.unknown}).</p>{/if}
  <details class="project-weight"  bind:open={showProjectWeight}>
   <summary>Viso projekto kabinamas svoris <strong>{(result.unknown||result.missing.size)&&result.total===0?'Svoris nenustatytas':(result.estimated||result.groups.trusses>0?'≈ ':'')+f(result.total)+' kg'}</strong>{#if result.unknown||result.missing.size}<small class="warning">Nepilna suma</small>{/if}</summary>
   {#if result.count}
    <p class="help">Kabinami ekranai · {result.count}</p>
    <dl class="spec-list">{#each weightGroups as [group,label]}
     <div><dt>{label}</dt><dd>{#if result.missing.has(group)}{result.groups[group]>0?f(result.groups[group])+' kg · nepilna suma':'Trūksta duomenų'}{:else}{group==='trusses'&&result.groups.trusses>0?'≈ ':''}{f(result.groups[group])} kg{/if}</dd></div>
    {/each}</dl>
    <p class="help">Variklių, grandinių ir kabelių svoris skaičiuojamas atskirai.</p>
    {#if result.estimated}<p class="help">Dalis santvarų ilgių įvertinta pagal ekrano plotį arba VWX geometriją.</p>{/if}
   {:else if !result.unknown}<p class="help">Projekte nėra kabinamų ekranų.</p>{/if}
  </details>
 {:else}
  <p class="warning" role="status">Nepavyko suskaičiuoti viso projekto kabinamo svorio. Patikrinkite VWX brėžinį.</p>
 {/if}
</section>
<style>
 .mounting{background:#1b222c;border:1px solid #354352;border-radius:10px;padding:clamp(14px,2vw,22px);margin-bottom:0}
 h2{margin:0;font-size:1.04rem}
 .table-title,.selected-info{display:flex;align-items:center;gap:.45rem 1rem;flex-wrap:wrap}
 .table-title{margin:0 0 .7rem}.table-title strong{margin-left:auto;font-variant-numeric:tabular-nums}
 .selected-info{padding:.75rem 0;border-bottom:1px solid #354352;font-size:.81rem;color:#b1c0cd}
 .selected-info strong{color:#fff0a3;overflow-wrap:anywhere;font-size:.92rem}.selected-info b{color:#edf4fa}
 .selected-info button{margin-left:auto;padding:.45rem .7rem}
 .scroll{overflow:auto;max-height:24rem;border:1px solid #354352;border-radius:.5rem;scrollbar-color:#556b80 #141c25;scroll-padding:3.5rem 0 0 8rem;container-type:inline-size}
 table{width:100%;font-size:.83rem;border-collapse:separate;border-spacing:0;table-layout:fixed;min-width:45rem}
 thead{position:sticky;top:0;background:#222e3b;z-index:3}
 th{text-align:left;padding:.65rem .38rem;color:#bdcfde;font-size:.76rem;vertical-align:bottom;background:#222e3b}
 th:first-child{width:15%;position:sticky;left:0;padding-left:.8rem}th:nth-child(2){width:15%}
 th:nth-child(3){width:8%}th:nth-child(4){width:17%}
 th:nth-child(n+5){width:8.5%;text-align:center}th:last-child{width:11%}th:nth-child(3){text-align:center}
 @container (max-width:900px){
  th:first-child{width:13.5%}th:nth-child(3){width:7.5%}th:nth-child(4){width:20.5%}th:last-child{width:9.5%}
 }
 @container (max-width:840px){th{font-size:.73rem;padding-inline:.25rem}}
 dt,.help,small{font-size:.79rem;color:#b1c0cd}.help{margin:.5rem 0 0}
 p.warning{margin:.4rem 0;line-height:1.55}
 .warning{color:#ffca7c;font-size:.85rem}
 details{border-top:1px solid #354352}summary{cursor:pointer;font-size:.88rem;font-weight:600;color:#98e7d9;padding:.72rem 0}
 .project-weight summary strong{margin-left:.65rem;color:#edf4fa;font-size:1rem;font-variant-numeric:tabular-nums}
 summary small{font-weight:400;margin-left:.4rem}.project-weight summary small{margin-left:.5rem}.spec-list{margin:0 0 .8rem}.spec-list div{padding:.55rem 0}
</style>
