<script lang="ts">
 import type {DrawingProject,VwxDrawing} from './drawing-project';
 import {rigCandidates,type RigCandidate} from './rig-candidates';
 import type {mountingDrawingReader} from './vwx-mounting';
 import {claimedSegments,objectKey,rigLimit,type Rig,type RigOrigin} from './rigs';

 export let drawings:DrawingProject;
 export let rigs:Rig[];
 export let inUse:Set<string>;
 export let readDrawing:ReturnType<typeof mountingDrawingReader>;
 export let onadd:(origin:RigOrigin)=>void;
 export let startCollapsed=false;
 let chosen='',query='',all=false,loaded:VwxDrawing|undefined,request=0,loading=false,error='';
 let candidates:RigCandidate[]=[];
 let collapsed=startCollapsed||rigs.some(r=>r.origin?.hash===(drawings.activeVwx??drawings.vwxModels?.[0]?.hash));
 export function expand(){collapsed=false;}
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
 $: models=drawings.vwxModels??[];
 $: current=models.find(m=>m.hash===chosen)??models.find(m=>m.hash===drawings.activeVwx)??models[0];
 async function scan(m:VwxDrawing|undefined){
  if(!m||m===loaded)return;
  loaded=m;
  const key=++request;
  loading=true;error='';candidates=[];query='';all=false;
  try{
   const found=await readDrawing(drawings,undefined,[m.hash]);
   if(key!==request)return;
   if(!found?.scene)throw Error();
   candidates=rigCandidates(found.scene,m);
   all=!candidates.some(c=>c.video);
  }catch{if(key===request)error='Nepavyko nuskaityti santvarų. Įkelkite brėžinį iš naujo arba pridėkite santvarą ranka.';}
  finally{if(key===request)loading=false;}
 }
 $: if(!collapsed)void scan(current);
 $: claimed=claimedSegments(rigs);
 $: available=candidates.filter(c=>!c.segmentIds.some(id=>inUse.has(objectKey(current.hash,id))));
 $: likely=available.filter(c=>c.video).length;
 $: shown=available.filter(c=>(all||!likely||c.video||query.trim())&&
   (c.name+' '+c.model+' '+c.layer).toLocaleLowerCase('lt').includes(query.trim().toLocaleLowerCase('lt')));
 function add(c:RigCandidate){
  const origin={hash:current.hash,name:c.name.slice(0,100),model:c.model.slice(0,200),layer:c.layer.slice(0,500),
   estimated:c.estimated,length:c.length&&c.length<=10000?c.length:null,motors:c.motors&&c.motors<=10000?c.motors:null,
   segmentIds:c.segmentIds,pointIds:c.pointIds};
  onadd(origin);
  collapsed=true;
 }
</script>

<section>
 <div class="top">
  <button type="button" class="toggle" aria-expanded={!collapsed} on:click={()=>collapsed=!collapsed}>
   <span>{collapsed?'▸':'▾'} Santvaros iš brėžinio</span>
   {#if loaded===current&&!loading&&!error}<small>{likely} vaizdo įrangai · iš viso {available.length}</small>{/if}
  </button>
  {#if models.length>1}<select aria-label="Santvarų brėžinys" value={current.hash} on:change={e=>{chosen=e.currentTarget.value;collapsed=false;}}>
   {#each models as m}<option value={m.hash}>{m.name}</option>{/each}
  </select>{:else}<small>{current.name}</small>{/if}
 </div>
 {#if !collapsed}
  {#if loading}<p role="status">Ieškoma santvarų ir motorų…</p>
  {:else if error}<p role="alert">{error}</p>
  {:else if available.length}
   <div class="filters">
    <input type="search" aria-label="Ieškoti santvaros" placeholder="Ieškoti pagal pavadinimą, tipą arba sluoksnį" bind:value={query}/>
    {#if likely&&likely<available.length}<label><input type="checkbox" bind:checked={all}/> Rodyti visas ({available.length})</label>{/if}
   </div>
   <div class="results">
   {#each shown as c}
    {@const taken=c.segmentIds.some(id=>claimed.has(objectKey(current.hash,id)))}
    <div class="result">
     <div><strong>{c.name}</strong><small>{c.layer} · {c.model||'Tipą tikslinti'}</small></div>
     <div>{c.length===null?'Ilgį tikslinti':(c.estimated?'≈ ':'')+f(c.length)+' m'}<small>Segmentų · {c.segmentIds.length}</small></div>
     <div>Motorų · {c.motors??'?'}</div>
     <button type="button" class="secondary" disabled={taken||rigs.length>=rigLimit} on:click={()=>add(c)}>{taken?'Įtraukta':'Pridėti'}</button>
    </div>
   {:else}<p>Pagal šią paiešką santvarų nerasta.</p>{/each}
   </div>
   <small>Į projektą pateks tik pasirinktos santvaros. Patikrinkite siūlomus motorų kiekius.</small>
  {:else if candidates.length}<p>Visos brėžinio santvaros jau priskirtos ekranams.</p>
  {:else}<p>Matomuose VWX sluoksniuose santvarų nerasta. Patikrinkite brėžinio sluoksnius arba pridėkite santvarą ranka.</p>{/if}
 {/if}
</section>
<style>
 section{border:1px solid #354555;background:#18222c;border-radius:10px;padding:12px 16px}
 .top,.filters,.toggle{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}
 .top{justify-content:space-between}
 .toggle{font-size:.92rem;color:var(--accent);background:none;padding:4px 0}
 .top>small{max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .filters{margin:12px 0}.filters input[type=search]{flex:1;min-width:min(100%,14rem)}
 label{display:flex;gap:4px;align-items:center}
 select{max-width:50%}
 small{color:#abc0d2;font-size:.78rem;display:block;font-weight:400}
 .results{max-height:14rem;overflow:auto;margin-bottom:8px}
 .result{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(7rem,1fr) minmax(6rem,.8fr) 6rem;gap:12px;align-items:center;border-top:1px solid #344250;padding:9px 0;font-size:.86rem;overflow-wrap:anywhere}
 .result small{margin-top:5px}
 @container (max-width:610px){
  .result{grid-template-columns:1fr 1fr}.top>small,select{max-width:100%}
 }
</style>
