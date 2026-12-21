<script lang="ts">
 import type {Screen} from './project';
 import type {DrawingProject} from './drawing-project';
 import type {ReportTruss} from './rigging-summary';
 import {rigEdited,rigLimit,type Rig} from './rigs';
 import {defaultMounting,defaultScreenSlingM,enteredSlingWeight,trussUnitWeight,withSupportCount,type EquipmentWeights,type DrawingMount,type Mounting,type hangingPlan} from './mounting';
 import TrussPicker from './TrussPicker.svelte';
 import TrussWeight from './TrussWeight.svelte';
 import {mountScreen,withMountSource} from './drawing-mount';
 import type {readMountView} from './vwx-mounting';
 import {detectVwxScreens} from './vwx-screens';
 import SupportCount from './SupportCount.svelte';
 export let screen:Screen;
 export let drawings:DrawingProject|undefined;
 export let rigs:Rig[]|undefined;
 export let projectModels:string[];
 export let weights:EquipmentWeights;
 export let truss:ReportTruss;
 export let view:Awaited<ReturnType<typeof readMountView>>;
 export let info:DrawingMount;
 export let plan:ReturnType<typeof hangingPlan>;
 export let active:boolean;
 export let open:boolean;
 export let loading:boolean;
 export let onchange:(m:Mounting)=>void;
 export let ontruss:(model:string)=>void;
 export let onbeam:(id:string,patch:{model:string}|{length:number|null})=>void;
 export let onselect:(id:string)=>void;
 export let ontoggle:()=>void;
 export let ondrawings:()=>void;
 export let oncreate:(s:Screen)=>void;
 export let onrig:(rig:Rig)=>void;
 export let onremove:(rig:Rig)=>void;
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
 $: m=screen.mounting??defaultMounting();
 $: fromDrawing=m.source==='drawing';
 $: sources=[...drawings?.vwxModels??[],...drawings?.files.filter(file=>file.hash===drawings?.plan)??[]];
 $: hash=m.drawingHash??truss.hash??info.hash??view?.model?.hash??(view?.plan?drawings?.plan:undefined);
 $: scene=view?.scene;
 $: groups=scene&&open&&active?detectVwxScreens(scene):[];
 $: source=mountScreen(screen).vwxSource;
 $: groupId=source?JSON.stringify([source.layerId,[...source.wallIds].sort()]):'';
 $: matched=groups.find(g=>g.id===groupId);
 $: shared=truss.shared;
 $: estimate=truss.source==='width'||truss.source==='bounds';
 $: length=truss.metres==null?'':truss.source==='manual'?truss.metres:Number(truss.metres.toFixed(3));
 $: slingKey=fromDrawing?'drawingSlingM' as const:'customSlingM' as const;
 $: suffix=' · '+screen.name;
 $: modeLabel=info.mode==='standing'?'Statomas':info.mode==='hanging'?'Kabinamas':'Tikslinti';
 function select(){if(!active)onselect(screen.id);}
 function selectField(event:FocusEvent){
  // Buttons select on click. Closing the previous row on pointer focus would
  // move the new button out from under the pointer before that click fires.
  if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement)select();
 }
 function details(){select();ontoggle();}
 function rename(input:HTMLInputElement){
  if(!shared)return;
  const name=input.value.trim();
  if(name&&name!==shared.name)onrig({...shared,name});
  input.value=shared.name;
 }
 function resetTruss(){
  if(!shared?.origin)return;
  const {model,length,motors}=shared.origin;
  onrig({...shared,model,length,motors});
 }
 function changeSource(value:string,file?:string){
  if(value==='drawing'){
   onchange(withMountSource(screen,'drawing',file).mounting!);
   if(!open&&(!sources.length||!screen.vwxSource&&!m.drawingWall))ontoggle();
  }else if(value==='hanging'||value==='standing'){
   onchange({...m,source:'manual',mode:value});
  }
 }
 function linkGroup(id:string){
  const g=groups.find(item=>item.id===id);
  if(!hash)return;
  const selections={...m.vwxTrusses};
  delete selections[hash];
  onchange({...m,drawingHash:hash,drawingWall:g?{layerId:g.layerId,wallIds:g.wallIds,folded:g.folded}:undefined,
   vwxTrusses:selections,drawingSlingM:undefined,drawingSlingWeight:undefined,drawingSupportCount:undefined,
   drawingTrussM:undefined,drawingTrussName:undefined});
 }
 function setLength(input:HTMLInputElement,key:'truss'|'customTrussKg'|'drawingSlingM'|'customSlingM'){
  if(!input.reportValidity()){
   input.value=String((key==='truss'?length:key==='customTrussKg'?m[key]:info.sling)??'');
   return;
  }
  const value=input.value===''?undefined:input.valueAsNumber;
  if(key==='truss'){
   if(shared)onbeam(shared.id,{length:value??null});
   else if(fromDrawing)onchange({...m,drawingHash:hash,drawingTrussM:value});
   else onchange({...m,source:'manual',manualTrussM:value});
  }else if(key==='customSlingM'&&value!==undefined){
   const next={...m,source:'manual' as const,customSlingKg:undefined};
   if(value===1||value===2||value===3)onchange({...next,customSlingM:undefined,slingLength:value});
   else onchange({...next,customSlingM:value});
  }else if(key==='drawingSlingM')onchange({...m,drawingHash:hash,drawingSlingM:value});
  else onchange({...m,[key]:value});
 }
 function setSlingWeight(input:HTMLInputElement){
  if(info.sling===null)return;
  if(!input.reportValidity()){input.value=String(enteredSlingWeight(m,info.sling)??'');return;}
  const kg=input.value===''?undefined:input.valueAsNumber;
  if(fromDrawing)onchange({...m,drawingHash:hash,drawingSlingWeight:kg?{metres:info.sling,kg}:undefined});
  else onchange({...m,source:'manual',customSlingKg:kg});
 }
 function setCount(input:HTMLInputElement){
  if(!input.reportValidity()){input.value=String(plan.slingCount);return;}
  const slingCount=input.value===''?undefined:input.valueAsNumber;
  if(slingCount===undefined)input.value=plan.supported?String(plan.attachments):'';
  if(m.slingCount!==slingCount)onchange({...m,slingCount});
 }
 function commitOnEnter(e:KeyboardEvent&{currentTarget:HTMLInputElement}){
  if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
 }
</script>

<tr class:active aria-current={active?'true':undefined} on:focusin={selectField}>
 <th scope="row">
  <button type="button" class="name" aria-pressed={active} on:click={select} title={screen.name}>{screen.name}</button>
  <button type="button" class="more" aria-label={'Papildomi nustatymai'+suffix} aria-expanded={open&&active}
   on:click={details} title="Brėžinys, susiejimas ir svoriai">{open&&active?'▾':'▸'} {fromDrawing?'Brėžinys':'Rankinis'}</button>
 </th>
 <td>
  <select value={fromDrawing?'drawing':m.mode} aria-label={'Montavimo būdas'+suffix} title={info.reason} on:change={e=>changeSource(e.currentTarget.value)}>
   <option value="drawing">{fromDrawing?modeLabel:'Iš brėžinio'}</option>
   <option value="hanging">Kabinamas{fromDrawing?' · rankinis':''}</option>
   <option value="standing">Statomas{fromDrawing?' · rankinis':''}</option>
  </select>
 </td>
 {#if info.mode==='hanging'}
  <td><SupportCount compact {screen} {info} detected={truss.drawing?.points} onchange={n=>onchange(withSupportCount(screen,n,hash))}/></td>
  <td>
   <TrussPicker label={'Santvaros tipas'+suffix} {projectModels} maxlength={shared?200:100}
    value={info.trussName} title={shared?'Keičiama visiems santvaros „'+shared.name+'“ ekranams':info.trussName}
    onopen={select} onchange={ontruss}/>
   <TrussWeight rate={trussUnitWeight(screen,info,weights)} metres={truss.metres}/>
   {#if shared}
    <button class="more" type="button" on:click={details} aria-expanded={open&&active} title="Santvaros nustatymai">{open&&active?'▾':'▸'} {shared.name}</button>
   {:else if fromDrawing&&m.drawingTrussName}
    <button class="more" type="button" aria-label={'Grąžinti santvaros tipą iš brėžinio'+suffix} on:click={()=>ontruss('')}>↶ Iš brėžinio</button>
   {/if}
  </td>
  <td>
   <div class:estimate>
   {#if estimate}<span title="Apytikslis ilgis">≈</span>{/if}
   <input aria-label={'Santvaros ilgis, m'+suffix} type="number" step="any" min="0.001" max={shared?10000:1000}
    readonly={truss.overlap} title={truss.overlap?'Bendri segmentai. Ilgius keiskite segmentų sąraše.':shared?'Bendra santvara · '+shared.name:''}
    value={length} placeholder="?" on:keydown={commitOnEnter} on:change={e=>setLength(e.currentTarget,'truss')}/>
   </div>
   {#if truss.overlap}<small>Segmentai</small>
   {:else if !shared&&(fromDrawing?m.drawingTrussM:m.manualTrussM)!==undefined}
    <button class="more" type="button" aria-label={'Grąžinti santvaros ilgį'+suffix} on:click={()=>onchange({...m,[fromDrawing?'drawingTrussM':'manualTrussM']:undefined})}>↶ Auto</button>
   {/if}
  </td>
  <td>
   <input type="number" aria-label={'Stropų ilgis, m'+suffix} required={!fromDrawing} min="0.001" max="1000" step="any"
    title={info.slingUnspecified?'Brėžinyje ilgis nenurodytas. Taikomas pradinis ilgis '+f(defaultScreenSlingM)+' m.':info.sling===null?info.slingNote:undefined}
    placeholder="?" value={info.sling??''} on:keydown={commitOnEnter} on:change={e=>setLength(e.currentTarget,slingKey)}/>
   {#if fromDrawing&&m.drawingSlingM}
    <button class="more" type="button" aria-label={'Grąžinti stropų ilgį iš brėžinio'+suffix} on:click={()=>onchange({...m,drawingSlingM:undefined})}>↶ Auto</button>
   {:else if fromDrawing&&info.sling===null&&plan.slingCount}
    {@const proposed=info.proposedSling??defaultScreenSlingM}
    <button class="more" type="button" aria-label={'Patvirtinti '+f(proposed)+' m visam ekranui'+suffix} title={info.slingNote}
     on:click={()=>onchange({...m,drawingHash:hash,drawingSlingM:proposed})}>+ {f(proposed)} m</button>
   {/if}
  </td>
  <td>
   <input type="number" aria-label={'Stropų kiekis, vnt.'+suffix} inputmode="numeric" min="0" max="10000" step="1" placeholder="?"
    value={plan.supported||m.slingCount!==undefined?plan.slingCount:''} on:change={e=>setCount(e.currentTarget)} on:keydown={commitOnEnter}/>
   {#if m.slingCount!==undefined}
    <button type="button" class="more" aria-label={'Grąžinti automatinį stropų kiekį'+suffix} on:click={()=>onchange({...m,slingCount:undefined})}>↶ {plan.supported?plan.attachments:'Valyti'}</button>
   {/if}
  </td>
  <td class="auto">
   <output aria-label={'Šekelių kiekis, vnt.'+suffix} title="Vienas šekelis kiekvienam ekrano stropui">{plan.supported||m.slingCount!==undefined?plan.shackleCount:'—'}</output>
  </td>
  <td class="auto">
   <output class="frames" aria-label={'Pakabinimo rėmai'+suffix} title={'Ekrano plotis · '+f(plan.width)+' m'}>
    {#if plan.fullFrames}<span>{plan.fullFrames} × 1 m</span>{/if}
    {#if plan.halfFrames}<span>{plan.halfFrames} × 0,5 m</span>{/if}
    {#if !plan.supported}<small>Tikslinti</small>{:else if !plan.attachments}—{/if}
   </output>
  </td>
 {:else}
  <td colspan="7" class="empty">
   {#if info.mode==='standing'}Statomam ekranui kabinimo įrangos nereikia.
   {:else}<button type="button" class="more" on:click={details}>Patikslinti brėžinį</button> arba pasirinkite montavimo būdą.{/if}
  </td>
 {/if}
</tr>
{#if open&&active}
 <tr class="extra"><td colspan="9">
  <div class="controls">
   {#if fromDrawing}
    {#if sources.length}
     <label>Brėžinys<select value={hash??''} on:change={e=>changeSource('drawing',e.currentTarget.value)}>
      {#if !sources.some(file=>file.hash===hash)}<option disabled value={hash??''}>{loading?'Įkeliama…':'Pasirinkite brėžinį'}</option>{/if}
      {#each sources as file}<option value={file.hash}>{file.name}</option>{/each}
     </select></label>
     {#if groups.length}
      <label>Ekranas brėžinyje<select value={matched?.id??''} on:change={e=>linkGroup(e.currentTarget.value)}>
       <option value="" disabled={!m.drawingWall}>{m.drawingWall?'Grąžinti pradinį susiejimą':'Pasirinkite ekraną'}</option>
       {#each groups as g}<option value={g.id}>{g.name} · {g.cols} × {g.rows}</option>{/each}
      </select></label>
     {/if}
    {/if}
    <button class="secondary" type="button" on:click={ondrawings}>{sources.length?'Brėžiniai':'Įkelti brėžinį'}</button>
   {/if}
   {#if info.mode!=='standing'}
    {#if rigs?.length}
     <label>Projekto santvara<select aria-label="Projekto santvara" value={m.rigId??''} on:change={e=>onchange({...m,rigId:e.currentTarget.value||undefined})}>
      <option value="">{fromDrawing?'Pagal brėžinį':'Atskira santvara'}</option>
      {#each rigs as r}<option value={r.id}>{r.name} · {r.model}</option>{/each}
     </select></label>
    {/if}
    {#if shared}
     <label>Santvaros pavadinimas<input maxlength="100" value={shared.name} on:keydown={commitOnEnter} on:change={e=>rename(e.currentTarget)}/></label>
     {#if rigEdited(shared)}<button type="button" class="more" on:click={resetTruss}>Grąžinti VWX reikšmes</button>{/if}
     <button type="button" class="more remove" on:click={()=>shared&&onremove(shared)}>Pašalinti santvarą</button>
    {:else if info.mode==='hanging'&&(rigs?.length??0)<rigLimit}
     <button type="button" class="secondary" on:click={()=>oncreate(screen)} title="Prie šios santvaros galėsite priskirti kitus ekranus">Kurti bendrą santvarą</button>
    {/if}
    {#if !fromDrawing&&!shared&&m.customTruss!==undefined}
     <label>Santvaros svoris, kg/m<input type="number" min="0.001" max="1000" step="any" value={m.customTrussKg??''} on:keydown={commitOnEnter} on:change={e=>setLength(e.currentTarget,'customTrussKg')}/></label>
    {/if}
    {#if info.sling!==null&&![1,2,3].includes(info.sling)&&plan.slingCount}
     <label>Vieno stropo svoris, kg<input type="number" min="0.001" max="1000" step="any" placeholder="Nežinomas" value={enteredSlingWeight(m,info.sling)??''} on:keydown={commitOnEnter} on:change={e=>setSlingWeight(e.currentTarget)}/></label>
    {/if}
   {/if}
  </div>
  {#if info.mode==='standing'&&!fromDrawing}<p>Norėdami susieti su brėžiniu, stulpelyje „Montavimas“ pasirinkite „Iš brėžinio“.</p>{/if}
  {#if shared}<p>Santvarą „{shared.name}“ galima pasirinkti ir kitų ekranų eilutėse.</p>{/if}
  {#if fromDrawing}
   <p>{info.reason} {info.run}</p>
   {#if scene&&!scene.ledAccessories&&!scene.objects.some(o=>o.trussModel)&&info.mode!=='standing'}
    <p>Įkelkite originalų VWX iš naujo, kad būtų perskaityti ir kabinimo priedai.</p>
   {/if}
  {/if}
  {#if info.mode==='hanging'&&plan.supported}
   <p>Rėmai parinkti pagal {f(plan.width)} m ekrano plotį. Stropai skaičiuojami kas 0,5 m, kiekvienam stropui priskiriamas vienas šekelis.</p>
  {/if}
 </td></tr>
{/if}
<style>
 tr{--row-bg:#19222d;background:var(--row-bg)}
 tr:hover{--row-bg:#1d2b37}tr.active{--row-bg:#203d40}tr.extra{--row-bg:#16272f}
 th,td{padding:.29rem .38rem;text-align:left;border-bottom:1px solid #334250;vertical-align:top}
 th{position:sticky;left:0;z-index:1;background:var(--row-bg);padding-left:.8rem}
 .active th{box-shadow:inset 3px 0 #fff0a3}.active .name{color:#fff0a3}
 input,select{height:2rem;font-size:.84rem;padding:.28rem .4rem;min-width:0;font-variant-numeric:tabular-nums}
 input[type=number]{text-align:center}
 .auto{text-align:center;background:#66ddc805}
 output{display:flex;flex-direction:column;justify-content:center;min-height:2rem;color:#a6e9de;line-height:1.35;font-weight:600;font-variant-numeric:tabular-nums}
 .frames{font-size:.79rem;white-space:nowrap}
 .estimate{position:relative}.estimate span{position:absolute;top:.47rem;left:.35rem;color:#c5d5e0;pointer-events:none}
 .estimate input{padding-left:1rem;padding-right:.15rem}
 input:read-only{color:#b5c6d4}
 .active input,.active select{border-color:#406363}
 .name,.more{display:block;color:#e1edf9;background:none;text-align:left;padding:.13rem 0;font-size:.84rem;max-width:100%;overflow-wrap:anywhere;line-height:1.2}
 .more,small{font-size:.73rem;color:#91e2d5;font-weight:500;line-height:1.25}
 small{display:block;margin-top:.18rem;color:#bccddc}
 .name:hover,.more:hover{text-decoration:underline}
 .empty,p,label{font-size:.8rem;color:#b9c9d6}
 .empty{vertical-align:middle}.empty button{display:inline}
 .extra td{padding:.75rem 1rem}
 .controls{display:flex;flex-wrap:wrap;gap:.65rem;align-items:end}
 label{flex:1 1 11rem;min-width:0;max-width:22rem}
 label select,label input{margin-top:.3rem}
 p{margin:.5rem 0 0}
 .controls button{height:2rem}
 .controls .remove{color:#f2ada9}
 @container (max-width:840px){
  input,select{font-size:.78rem;padding-inline:.3rem}
  th,td{padding-inline:.25rem}
  .name{font-size:.8rem}.frames{font-size:.73rem}
 }
</style>
