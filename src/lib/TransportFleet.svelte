<script lang="ts">
 import CaseNeeds from './CaseNeeds.svelte';
 import type {Panel,Screen} from './project';
 import {defaultSizes,emptyRules,type CaseRules} from './case-needs';
 export let panels:Panel[],screens:Screen[],sharedCases:CaseRules,edits:CaseRules,onrules:(v:CaseRules)=>void;
 let feedback='',saving=false;
 $: rules={sizes:{...defaultSizes(panels,boxes),...sharedCases.sizes,...edits.sizes},links:{...sharedCases.links,...edits.links}};
 function size(key:string,n:number|null){
  feedback='';onrules({...edits,sizes:{...edits.sizes,[key]:n}});
 }
 function link(key:string,value:string){
  feedback='';onrules({...edits,links:{...edits.links,[key]:value}});
 }
 async function publish(){
  if(!confirm('Įrašyti šio projekto dėžių talpas ir modelių susiejimus į bendrą katalogą visiems vartotojams?'))return;
  saving=true;
  const snapshot=JSON.stringify(edits);
  try{
   const r=await fetch('/api/cargo',{method:'PATCH',headers:{'content-type':'application/json'},body:snapshot});
   if(!r.ok)throw Error();
   sharedCases=await r.json();
   if(JSON.stringify(edits)===snapshot)onrules(emptyRules());
   feedback='Bendras katalogas atnaujintas.';
  }catch{feedback='Nepavyko įrašyti. Projekto nustatymai išliko.';}finally{saving=false;}
 }
 import Transport from './Transport.svelte';
 import {vehicles,trucksOf,fleetOf,type Box,type Plan,type Fleet} from './transport';
 export let boxes:Box[],admin:boolean,plan:Fleet,onchange:(f:Fleet,record?:boolean)=>void;
 export let onexport:(opener:HTMLButtonElement)=>void;
 export let exportLevel:number|'all'='all';
 export let onclear:(()=>void)|undefined=undefined;
 $: trucks=trucksOf(plan);
 $: active='trucks' in plan?plan.active:0;
 $: current=trucks[active];
 const quantity=(p:Plan)=>p.lines.reduce((n,l)=>n+l.qty,0);
 function select(i:number){
  if(i!==active)onchange(fleetOf(trucks,i));
 }
 function change(p:Plan,record=true){
  onchange(fleetOf(trucks.map((t,i)=>i===active?p:t),active),record);
 }
 function append(p:Plan,previous=current){
  const next=trucks.map((t,i)=>i===active?previous:t);
  onchange(fleetOf([...next,p],next.length));
 }
 function remove(){
  if(trucks.length<2)return;
  if(quantity(current)&&!confirm('Pašalinti transportą Nr. '+(active+1)+' ir jo krovinį ('+quantity(current)+' vnt.)?'))return;
  onchange(fleetOf(trucks.filter((_,i)=>i!==active),active));
 }
</script>

<div class="fleet" role="group" aria-label="Projekto transportas">
 {#each trucks as truck,i}
  <button class="truck" aria-pressed={i===active} on:click={()=>select(i)}>
   <b>Nr. {i+1} · {vehicles[truck.vehicle][0]}</b>
   <span>{(vehicles[truck.vehicle][1]/100).toLocaleString('lt-LT')} m · {quantity(truck)} vnt.</span>
  </button>
 {/each}
 <button class="add" on:click={()=>append({vehicle:current.vehicle,lines:[],order:current.order??'compact',limitWeight:current.limitWeight})}>＋ Pridėti transportą</button>
 {#if trucks.length>1}<button class="remove" on:click={remove}>Pašalinti Nr. {active+1}</button>{/if}
 {#if onclear}<button type="button" class="clear" disabled={saving} on:click={onclear}>Išvalyti transportą</button>{/if}
</div>
<CaseNeeds {screens} {boxes} {trucks} {active} {rules} onchange={change} onlink={link} onsize={size}/>
{#if Object.keys(edits.sizes).length||Object.keys(edits.links).length}
 <div class="fleet"><span>Pakeitimai taikomi šiam projektui.</span>
 {#if admin}<button disabled={saving} on:click={publish}>Įrašyti į bendrą katalogą</button>{/if}
 <button disabled={saving} on:click={()=>{feedback='';onrules(emptyRules());}}>Naudoti bendro katalogo nustatymus</button></div>
{/if}
{#if feedback}<p role="status">{feedback}</p>{/if}
{#key active}
 <Transport {onexport} bind:exportLevel {rules} onsize={size} {boxes} plan={current} onchange={change} onsplit={(a,b)=>append(b,a)}/>
{/key}
<style>
 .fleet{display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;margin-bottom:1rem}
 button{background:#15202b;border:1px solid #496071;border-radius:.5rem;padding:.65rem .85rem;color:inherit;cursor:pointer}
 .truck{display:grid;gap:.25rem;text-align:left}
 .truck span{font-size:.8rem;color:#bdd1e0}
 .truck[aria-pressed=true]{border-color:#5ed9c8;background:#143a3d;color:#82f3df}
 .add{color:#82f3df;border-style:dashed}
 .remove,.clear{color:#ffb6ac}
 .remove,.add+.clear{margin-left:auto}
 button:hover{border-color:currentColor}
</style>
