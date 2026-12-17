<script lang="ts">
 import {onDestroy} from 'svelte';
 import type {Project,Screen} from './project';
 import {readVwxScene} from './drawing-files';
 import {configuredTruss,defaultMounting,hangingPlan,mountingInfo} from './mounting';
 import {mountingDrawingReader} from './vwx-mounting';
 import {projectTrusses,type ReportTruss} from './rigging-summary';
 import {rigInventory} from './rigging-inventory';
 import {newRig,rigLimit,validRigs,type Rig,type RigOrigin} from './rigs';
 import RigEditor from './RigEditor.svelte';
 import RigSource from './RigSource.svelte';

 export let project:Project;
 export let onchange:(p:Project)=>void;
 export let onselect:(id:string)=>void;
 export let ondrawings:()=>void;
 const readDrawing=mountingDrawingReader(readVwxScene);
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
 let focus='',error='',failure='',oursOnly=false;
 let trusses=new Map<string,ReportTruss>();
 let request=0;
 async function resolve(p:Project){
  const revision=++request;
  try{
   const next=await projectTrusses(p,readDrawing);
   if(revision===request){trusses=next;failure='';}
  }catch{if(revision===request)failure='Nepavyko perskaityti kabinimo duomenų. Patikrinkite brėžinį.';}
 }
 onDestroy(()=>{request++;});
 $: void resolve(project);
 $: rigs=project.rigs??[];
 $: active=rigs.find(r=>r.id===focus)??rigs[0];
 $: inventory=rigInventory(project,trusses);
 $: entries=project.screens.map(s=>{
  const t:ReportTruss=trusses.get(s.id)??configuredTruss(s);
  return {s,t,info:mountingInfo(s,t),plan:hangingPlan(s)};
 });
 $: members=active?entries.filter(e=>e.t.shared?.id===active.id&&e.info.mode==='hanging'):[];
 $: free=entries.filter(e=>!e.t.shared&&e.info.mode==='hanging');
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
 function createFor(s:Screen){
  const current=entries.find(e=>e.s===s);
  if(!current)return;
  const {info,t}=current;
  const rig=newRig(rigs);
  rig.model=info.trussName.slice(0,200);
  rig.length=t.source==='width'?null:t.metres;
  if(t.hash&&t.segmentIds?.length){
   rig.motors=t.pointIds?.length||null;
   rig.origin={hash:t.hash,segmentIds:t.segmentIds,pointIds:t.pointIds??[],layer:info.run.slice(0,500),
    model:rig.model,name:rig.name,length:rig.length,motors:rig.motors,estimated:t.source==='bounds'};
  }
  if(save([...rigs,rig],project.screens.map(item=>item===s?linked(s,rig.id):item)))focus=rig.id;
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
 function assign(s:Screen,value:string){
  if(value==='create'){createFor(s);return;}
  const rig=rigs.find(r=>r.id===value);
  let replacement=linked(s,rig?.id);
  if(value==='standing'||value==='hanging'){
   replacement={...replacement,mounting:{...replacement.mounting,source:'manual',mode:value}};
  }
  if(save(rigs,project.screens.map(item=>item===s?replacement:item))&&rig)focus=rig.id;
 }
</script>

<div class="planner">
 <div class="top">
  <h2>Santvaros <small>· {rigs.length}</small></h2>
  <button type="button" class="secondary" on:click={ondrawings}>{project.drawings?.vwxModels?.length?'Atidaryti brėžinį':'Įkelti brėžinį'}</button>
  <button type="button" class="primary" disabled={rigs.length>=rigLimit} on:click={()=>add()}>＋ Pridėti santvarą</button>
 </div>
 {#if project.drawings?.vwxModels?.length}
  <RigSource drawings={project.drawings} {rigs} {readDrawing} onadd={add}/>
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
      {#each members as {s,info,plan} (s.id)}
       <button type="button" class="wall" title="Atidaryti ekrano kabinimą" on:click={()=>onselect(s.id)}
        style:--spacing={100/Math.max(1,plan.slingCount)+'%'} class:unmarked={!plan.slingCount||plan.slingCount>32}>
        <strong>{s.name} · {f(plan.width)} m</strong>
        <span>{plan.slingCount} × {info.sling===null?'?':f(info.sling)} m · {plan.shackleCount} šek.</span>
       </button>
      {/each}
     </div>
    {/if}
    <div class="attach">
     {#if free.length}
      <select aria-label={'Priskirti ekraną santvarai '+active.name} value="" on:change={e=>{
       const item=free.find(row=>row.s.id===e.currentTarget.value);e.currentTarget.value='';
       if(item)assign(item.s,active.id);
      }}>
       <option value="" disabled>＋ Priskirti ekraną ({free.length})</option>
       {#each free as {s}}<option value={s.id}>{s.name} · {s.panel.name}</option>{/each}
      </select>
     {:else if !members.length}<small>Ekranų nepriskirta</small>{/if}
     <small>Schema be mastelio</small>
    </div>
   </RigEditor>
  {/key}
 {/if}
 {#if entries.length}
  <section class="block">
   <h3>Ekranai <small>· {entries.length}</small></h3>
   {#each entries as {s,t,info,plan} (s.id)}
    <div class="screen-line">
     <button class="screen-name" type="button" on:click={()=>onselect(s.id)}>
      <strong>{s.name}</strong><small>{s.panel.name} · {f(plan.width)} m</small>
     </button>
     <label>
      <select aria-label={'Santvara arba montavimo būdas · '+s.name} value={info.mode==='standing'?'standing':t.shared?.id??''}
       on:change={e=>{
        const choice=e.currentTarget.value;
        e.currentTarget.value=info.mode==='standing'?'standing':t.shared?.id??'';
        assign(s,choice);
       }}>
       {#if info.mode==='standing'||info.mode==='unknown'}<option value="hanging">Kabinamas rankiniu būdu</option>{/if}
       <option value="" disabled={info.mode==='standing'||!!(t.shared&&!s.mounting?.rigId)}>{info.mode==='unknown'?'Tikslinti montavimą':s.mounting?.source==='drawing'?'Pagal brėžinį':'Kabinamas · atskira santvara'}</option>
       {#each rigs as r}<option value={r.id} disabled={info.mode==='standing'}>{r.name}{t.shared?.id===r.id&&!s.mounting?.rigId?' · iš VWX':''}</option>{/each}
       {#if !t.shared&&info.mode==='hanging'&&rigs.length<rigLimit}<option value="create">＋ Kurti iš ekrano duomenų</option>{/if}
       <option value="standing">Statomas</option>
      </select>
     </label>
     <button class="secondary" type="button" aria-label={'Patikslinti kabinimą · '+s.name} on:click={()=>onselect(s.id)}>Patikslinti →</button>
    </div>
   {/each}
  </section>
 {/if}
 {#if entries.length||rigs.length}
  <section class="block">
   <div class="top">
    <h3>Projekto komplektacija</h3>
     <label class="filter"><input type="checkbox" bind:checked={oursOnly}/> Tik mūsų įranga</label>
   </div>
   {#if failure}<p>Komplektacija nepasiekiama.</p>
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
 .attach{justify-content:space-between;margin-top:12px}
 .attach select{width:auto;max-width:100%;font-size:.83rem;padding:7px 10px;color:var(--accent);border-color:#406363}
 .block{border:1px solid #334453;background:#18222c;padding:14px 16px;border-radius:9px}
 .screen-line{display:grid;grid-template-columns:1fr minmax(0,1.3fr) auto;align-items:center;gap:12px;margin-top:10px;border-top:1px solid #324250;padding-top:10px}
 .screen-name{background:none;text-align:left;display:grid;justify-content:start;padding:2px 0;font-size:.88rem;overflow-wrap:anywhere;gap:3px}
 .screen-name strong{color:var(--accent)}
 .filter{font-size:.82rem;cursor:pointer}
 .scroll{overflow-x:auto;margin-top:12px}
 table{width:100%;border-collapse:collapse;font-size:.83rem;font-variant-numeric:tabular-nums}
 td,th{padding:10px 8px;border-bottom:1px solid #334251;text-align:right;font-weight:450}
 thead{background:#202f3b;color:#b8cbd9}th:first-child{text-align:left}
 tr>:last-child{color:#91ecdb;background:#1a3b3e;font-weight:650}
 .mobile{display:none}
 @container (max-width:590px){
  .screen-line{grid-template-columns:minmax(0,1fr) auto}.screen-line label{grid-row:2;grid-column:1/-1}
  .block{padding-inline:10px}.walls{padding-inline:0;gap:8px;grid-auto-columns:minmax(min(100%,8.5rem),1fr)}td,th{padding:8px 4px}
  .mobile{display:block;font-size:.73rem;margin-top:3px}.purpose{display:none}
  tbody th{overflow-wrap:anywhere}table{font-size:.79rem}
 }
</style>
