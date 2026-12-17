<script lang="ts">
 import {onDestroy,tick} from 'svelte';
 import type {Project,Screen} from './project';
 import {readVwxScene} from './drawing-files';
 import {defaultMounting,type EquipmentWeights,type Mounting as MountSettings} from './mounting';
 import {mountingDrawingReader} from './vwx-mounting';
 import {mountingRows,projectTrusses,type ReportTruss} from './rigging-summary';
 import {rigInventory} from './rigging-inventory';
 import {newRig,rigLimit,validRigs,type Rig,type RigOrigin} from './rigs';
 import Mounting from './Mounting.svelte';
 import RigEditor from './RigEditor.svelte';
 import RigSource from './RigSource.svelte';

 export let project:Project;
 export let screen:Screen|undefined;
 export let weights:EquipmentWeights;
 export let overview:boolean;
 export let ontoggle:()=>void;
 export let onmounting:(id:string,m:MountSettings)=>void;
 export let onbeam:(id:string,patch:{model:string}|{length:number|null})=>void;
 export let onmark:(hash:string,id:string)=>void;
 export let onchange:(p:Project)=>void;
 export let onselect:(id:string)=>void;
 export let ondrawings:()=>void;
 const readDrawing=mountingDrawingReader(readVwxScene);
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
 let focus='',error='',failure='',oursOnly=false;
 let lastScreen:string|undefined,lastLinkedRig:string|undefined;
 let trusses=new Map<string,ReportTruss>();
 let request=0,resolving=false;
 let table:Mounting|undefined,source:RigSource|undefined;
 let rigStart:HTMLDivElement,stock:HTMLElement;
 export function showRigs(fromDrawing=false){
  if(fromDrawing)source?.expand();
  if(screen)rigStart?.scrollIntoView({block:'start'});
 }
 function showRig(id:string){
  focus=id;
  showRigs();
 }

 async function resolve(p:Project){
  const revision=++request;
  resolving=true;
  try{
   const next=await projectTrusses(p,readDrawing);
   if(revision===request){trusses=next;failure='';}
  }catch{
   if(revision===request){trusses=new Map();failure='Nepavyko perskaityti kabinimo duomenų. Patikrinkite brėžinį.';}
  }finally{if(revision===request)resolving=false;}
 }
 onDestroy(()=>{request++;});
 $: void resolve(project);
 $: rigs=project.rigs??[];
 // Follow a newly selected screen, while keeping an explicit rig selection
 // during edits to the same screen or the motor kit.
 function followScreen(id:string|undefined,linkedId:string|undefined){
  if(linkedId&&(id!==lastScreen||linkedId!==lastLinkedRig))focus=linkedId;
  lastScreen=id;
  lastLinkedRig=linkedId;
 }
 $: followScreen(screen?.id,screen&&trusses.get(screen.id)?.shared?.id);
 $: active=rigs.find(r=>r.id===focus)??rigs[0];
 $: inventory=rigInventory(project,trusses);
 $: entries=mountingRows(project.screens,trusses);
 $: members=active?entries.filter(e=>e.truss.shared?.id===active.id&&e.info.mode==='hanging'):[];
 $: free=entries.filter(e=>!e.truss.shared&&e.info.mode==='hanging');
 function save(next:Rig[],screens=project.screens){
  if(!validRigs(next)){error='Patikrinkite santvaros duomenis. Tas pats segmentas gali priklausyti tik vienai santvarai.';return false;}
  error='';
  onchange({...project,rigs:next,screens});
  return true;
 }
 function linked(s:Screen,id:string|undefined){
  return {...s,mounting:{...s.mounting??defaultMounting(),rigId:id}};
 }
 function add(origin?:RigOrigin){
  const rig=newRig(rigs,origin);
  if(save([...rigs,rig]))focus=rig.id;
 }
 async function createFor(s:Screen){
  const current=entries.find(e=>e.screen.id===s.id);
  if(!current||current.truss.shared||current.info.mode!=='hanging'||rigs.length>=rigLimit||resolving)return;
  const {info,truss:t}=current;
  const rig=newRig(rigs);
  rig.model=info.trussName.slice(0,200);
  rig.length=t.source==='width'?null:t.metres;
  if(t.hash&&t.segmentIds?.length){
   rig.motors=t.pointIds?.length||null;
   rig.origin={hash:t.hash,segmentIds:t.segmentIds,pointIds:t.pointIds??[],layer:info.run.slice(0,500),
    model:rig.model,name:rig.name,length:rig.length,motors:rig.motors,estimated:t.source==='bounds'};
  }
  if(save([...rigs,rig],project.screens.map(item=>item.id===s.id?linked(item,rig.id):item)))focus=rig.id;
  await tick();
  showRigs();
 }
 function change(rig:Rig){
  if(rigs.some(other=>other.id!==rig.id&&other.name===rig.name)){
   error='Šis santvaros pavadinimas jau naudojamas. Įrašykite kitą.';return;
  }
  if(save(rigs.map(r=>r.id===rig.id?rig:r)))focus=rig.id;
 }
 function remove(rig:Rig){
  if(!confirm('Pašalinti santvarą „'+rig.name+'“? Ekranai liks projekte su savo kabinimo nustatymais.'))return;
  save(rigs.filter(r=>r.id!==rig.id),project.screens.map(s=>s.mounting?.rigId===rig.id?linked(s,undefined):s));
 }
 function assign(s:Screen,rig:Rig){
  save(rigs,project.screens.map(item=>item.id===s.id?linked(item,rig.id):item));
 }
</script>

<div class="tools">
 {#if screen}
  <button class="jump" type="button" on:click={()=>showRigs()}>↓ Santvaros ir motorai</button>
  <button class="jump" type="button" on:click={()=>stock?.scrollIntoView({block:'start'})}>↓ Komplektacija</button>
 {/if}
 <slot/>
</div>
{#if screen}
 <Mounting bind:this={table} {screen} {weights} {overview} {ontoggle} {onbeam} {onselect} {onmark} {ondrawings}
  {rigs} drawings={project.drawings} screens={project.screens} onchange={onmounting}
  {readDrawing} report={trusses} rows={entries} {resolving} failed={!!failure} oncreate={createFor} onrig={showRig}/>
{/if}
<div class="planner">
 <div class="top" bind:this={rigStart}>
  <h2>Santvaros ir motorai <small>· {rigs.length}</small></h2>
  {#if screen}<button type="button" class="jump" on:click={()=>screen&&table?.pickScreen(screen.id)}>↑ Ekranai</button>{/if}
  <button type="button" class="secondary" on:click={ondrawings}>{project.drawings?.vwxModels?.length?'Atidaryti brėžinį':'Įkelti brėžinį'}</button>
  <button type="button" class="primary" disabled={rigs.length>=rigLimit} on:click={()=>add()}>＋ Pridėti santvarą</button>
 </div>
 {#if project.drawings?.vwxModels?.length}
  <RigSource bind:this={source} startCollapsed={!!screen} drawings={project.drawings} {rigs} {readDrawing} onadd={add}/>
 {:else if project.drawings?.files.length}
  <p>Plane pažymėtus taškus galite priskirti ekranams skiltyje „Brėžiniai“. Santvaras ir motorus įrašykite ranka.</p>
 {:else if !rigs.length}
  <p>Pridėkite santvarą ranka arba pasirinkite ją iš VWX brėžinio. Vienai santvarai galite priskirti kelis ekranus.</p>
 {/if}
 {#if error||failure}<p class="warning" role="alert">{error||failure}</p>{/if}
 {#if active}
  {#if rigs.length>1}
   <div role="group" aria-label="Projekto santvaros" class="tabs">
    {#each rigs as r (r.id)}
     <button type="button" class="secondary" aria-pressed={active===r} on:click={()=>focus=r.id}>
      {r.name} <small>{r.length===null?'?':f(r.length)} m · {r.motors??'?'} mot.</small>
     </button>
    {/each}
   </div>
  {/if}
  {#key active.id}
   <RigEditor rig={active} onchange={change} onremove={()=>remove(active)}>
    {#if members.length}
     <div class="walls">
      {#each members as {screen:s,info,plan} (s.id)}
       <button type="button" class="wall" aria-current={screen?.id===s.id?'true':undefined} title="Pažymėti ekraną lentelėje" on:click={()=>table?.pickScreen(s.id)}
        style:--spacing={100/Math.max(1,plan.slingCount)+'%'} class:unmarked={!plan.slingCount||plan.slingCount>32}>
        <strong>{s.name} · {f(plan.width)} m</strong>
        <span>{#if plan.supported||s.mounting?.slingCount!==undefined}{plan.slingCount} × {info.sling===null?'?':f(info.sling)} m · {plan.shackleCount} šek.{:else}Kiekį tikslinti{/if}</span>
       </button>
      {/each}
     </div>
    {/if}
    <div class="attach">
     {#if free.length}
      <select aria-label={'Priskirti ekraną santvarai '+active.name} value="" on:change={e=>{
       const item=free.find(row=>row.screen.id===e.currentTarget.value);e.currentTarget.value='';
       if(item)assign(item.screen,active);
      }}>
       <option value="" disabled>＋ Priskirti ekraną ({free.length})</option>
       {#each free as {screen:s}}<option value={s.id}>{s.name} · {s.panel.name}</option>{/each}
      </select>
     {:else if !members.length}<small>Ekranų nepriskirta</small>{/if}
     <small>Schema be mastelio</small>
    </div>
   </RigEditor>
  {/key}
 {/if}
 {#if entries.length||rigs.length}
  <section class="block" bind:this={stock}>
   <div class="top">
    <h3>Projekto komplektacija</h3>
    {#if screen}<button type="button" class="jump" on:click={()=>screen&&table?.pickScreen(screen.id)}>↑ Ekranai</button>{/if}
     <label class="filter"><input type="checkbox" bind:checked={oursOnly}/> Tik mūsų įranga</label>
   </div>
   {#if failure}<p>Komplektacija nepasiekiama.</p>
   {:else if resolving&&!trusses.size&&entries.length}<p role="status">Skaičiuojama komplektacija…</p>
   {:else}
    <div class="scroll"><table aria-label="Projekto komplektacija">
     <thead><tr><th>Įranga</th>
      {#if !oursOnly}<th class="purpose">Riggingui</th><th class="purpose">Ekranams</th><th>Iš viso</th><th>Tiekia kiti</th>{/if}
      <th>Vežamės mes</th>
     </tr></thead>
     <tbody>
     {#each inventory.rows.filter(item=>!oursOnly||item.ours>0) as item}
      <tr><th scope="row">{item.name}<small>, {item.unit}</small>
       {#if !oursOnly}
        <small class="mobile">{[item.rigging&&f(item.rigging)+' riggingui',item.screens&&f(item.screens)+' ekranams'].filter(Boolean).join(' · ')}</small>
       {/if}
       </th>
       {#if !oursOnly}<td class="purpose">{item.rigging?f(item.rigging):'—'}</td><td class="purpose">{item.screens?f(item.screens):'—'}</td>
        <td>{f(item.total)}</td><td>{f(item.others)}</td>{/if}
       <td>{f(item.ours)}</td>
      </tr>
     {:else}
      <tr><td colspan={oursOnly?2:6}>{oursOnly?'Mūsų įrangos sąrašas tuščias.':'Įrangos dar nėra.'}</td></tr>
     {/each}
     </tbody>
    </table></div>
    {#each inventory.warnings as note}<p class="warning">{note}</p>{/each}
   {/if}
  </section>
 {/if}
</div>

<style>
 .tools{display:flex;align-items:center;gap:.45rem 1rem;flex-wrap:wrap;margin-bottom:.75rem}
 .tools :global(.empty-actions){margin-left:auto}
 .jump{background:none;color:var(--accent);font-size:.8rem;padding:.3rem .1rem}
 .jump:hover{text-decoration:underline}
 .block,.top{scroll-margin-top:1rem}
 .planner{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;container-type:inline-size;font-size:.86rem;margin:14px 0 24px}
 .top,.tabs,.attach,.filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 h2,h3{font-size:1rem;margin:0 auto 0 0;font-weight:650}
 h2{font-size:1.05rem}
 small,p{color:#aec0d2;font-size:.8rem;font-weight:400}
 p{margin:0;line-height:1.6}.warning{color:#f3c987;margin-top:.6rem;overflow-wrap:anywhere}
 .tabs button{flex-wrap:wrap;justify-content:flex-start;max-width:100%;overflow-wrap:anywhere}
 .tabs [aria-pressed=true]{background:#1e403f;border-color:#5fafa4;color:#95f1df}
 .walls{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(min(100%,10rem),1fr);gap:14px;overflow-x:auto;padding:0 2% 2px}
 .wall{position:relative;display:grid;gap:5px;margin-top:18px;border:1px solid #458c8a;border-radius:4px;padding:13px 10px;
  background:linear-gradient(90deg,#61b3b332 1px,transparent 1px) left top/20px 20px,linear-gradient(#61b3b332 1px,transparent 1px) left top/20px 20px,#173f48;
  font-size:.87rem;overflow-wrap:anywhere}
 .wall:not(.unmarked):before{content:'';position:absolute;top:-19px;height:18px;left:0;width:100%;background:linear-gradient(to right,transparent calc(50% - 1px),#8eafb4 calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)) left center / var(--spacing) 100%}
 .wall span{font-size:.77rem;color:#b1e0e0}
 .wall:hover{border-color:var(--accent)}
 .wall[aria-current=true]{border-color:#fff0a3;color:#fff0a3}
 .attach{justify-content:space-between;margin-top:12px}
 .attach select{width:auto;max-width:100%;font-size:.83rem;padding:7px 10px;color:var(--accent);border-color:#406363}
 .block{border:1px solid #334453;background:#18222c;padding:14px 16px;border-radius:9px}
 .filter{font-size:.82rem;cursor:pointer}
 .scroll{overflow-x:auto;margin-top:12px}
 table{width:100%;border-collapse:collapse;font-size:.83rem;font-variant-numeric:tabular-nums}
 td,th{padding:10px 8px;border-bottom:1px solid #334251;text-align:right;font-weight:450}
 thead{background:#202f3b;color:#b8cbd9}th:first-child{text-align:left}
 tr>:last-child{color:#91ecdb;background:#1a3b3e;font-weight:650}
 .mobile{display:none}
 @container (max-width:590px){
  .block{padding-inline:10px}.walls{padding-inline:0;gap:8px;grid-auto-columns:minmax(min(100%,8.5rem),1fr)}td,th{padding:8px 4px}
  .mobile{display:block;font-size:.73rem;margin-top:3px}.purpose{display:none}
  tbody th{overflow-wrap:anywhere}table{font-size:.79rem}
 }
</style>
