<script lang="ts">
 import {onDestroy} from 'svelte';
 import type {ManualSimulation} from './mounting';
 export let simulation:ManualSimulation;
 export let defaultOffset:number;
 export let onchange:(simulation:ManualSimulation)=>void;
 export let oninvalid:(invalid:boolean)=>void;
 type Field='length'|'screenStart'|number;
 let drafts:Partial<Record<Field,string>>={};
 const metres=new Intl.NumberFormat('lt-LT',{useGrouping:false,maximumFractionDigits:6});
 const format=(n:number)=>metres.format(n);
 function parse(field:string|number,text:string):number|null {
  const value=text.trim().replace('−','-').replace(',','.');
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value))return null;
  const n=Number(value);
  return Number.isFinite(n)&&Math.abs(n)<=1000&&(field!=='length'||n>0)?n:null;
 }
 $: incomplete=Object.entries(drafts).some(([field,text])=>parse(field,text!)===null);
 $: oninvalid(incomplete);
 onDestroy(()=>oninvalid(false));
 function edit(field:Field,text:string){
  drafts={...drafts,[field]:text};
  const n=parse(field,text);
  if(n===null)return;
  if(typeof field==='number'){
   if(n!==simulation.points[field])onchange({...simulation,points:simulation.points.map((x,i)=>i===field?n:x)});
  }else if(simulation[field]!==n){
   onchange({...simulation,[field]:n});
  }
 }
 function finish(field:Field){
  if(drafts[field]===undefined)return;
  const next={...drafts};delete next[field];drafts=next;
 }
 const pointFields=()=>simulation.points.map((x,i)=>({x,draft:drafts[i]}));
 function updatePoints(fields:{x:number;draft?:string}[]){
  const next:typeof drafts={};
  if(drafts.length!==undefined)next.length=drafts.length;
  if(drafts.screenStart!==undefined)next.screenStart=drafts.screenStart;
  fields.forEach(({draft},i)=>{if(draft!==undefined)next[i]=draft;});
  drafts=next;
  onchange({...simulation,points:fields.map(field=>field.x)});
 }
 function addPoint(){
  const fields=pointFields();
  if(fields.length>=8)return;
  let index=1;
  for(let i=2;i<fields.length;i++){
   if(fields[i].x-fields[i-1].x>fields[index].x-fields[index-1].x)index=i;
  }
  fields.splice(index,0,{x:(fields[index-1].x+fields[index].x)/2,draft:undefined});
  updatePoints(fields);
 }
 function removePoint(index:number){
  if(simulation.points.length>2)updatePoints(pointFields().filter((_,i)=>i!==index));
 }
 function distribute(){
  const {length}=simulation;
  const count=simulation.points.length;
  const offset=length>2*defaultOffset?defaultOffset:0;
  updatePoints(Array.from({length:count},(_,i)=>({x:offset+(length-2*offset)*i/(count-1)})));
 }
 const invalid=(field:Field,text:string|undefined)=>text!==undefined&&parse(field,text)===null;
</script>

<section aria-label="Rankinė santvaros ir taškų geometrija">
 <p class="hint">0 m yra santvaros pradžia. Neigiama ekrano pradžios koordinatė reiškia, kad ekrano kraštas išsikiša už jos.</p>
 <div class="dimensions">
  <label>Santvaros ilgis, m
   <input type="text" inputmode="decimal" autocomplete="off" value={drafts.length??format(simulation.length)}
    aria-invalid={invalid('length',drafts.length)} on:input={e=>edit('length',e.currentTarget.value)} on:blur={()=>finish('length')}/>
  </label>
  <label>Ekrano pradžia nuo santvaros pradžios, m
   <input type="text" inputmode="decimal" autocomplete="off" value={drafts.screenStart??format(simulation.screenStart)}
    aria-invalid={invalid('screenStart',drafts.screenStart)} on:input={e=>edit('screenStart',e.currentTarget.value)} on:blur={()=>finish('screenStart')}/>
  </label>
 </div>
 <div class="point-tools">
  <strong>Viršutiniai taškai ({simulation.points.length})</strong>
  <button type="button" disabled={simulation.points.length>=8} on:click={addPoint}>+ Pridėti tašką</button>
  <button type="button" on:click={distribute}>Išdėstyti vienodais tarpais</button>
 </div>
 <p class="hint">Įveskite 2–8 taškų koordinates nuo santvaros pradžios. Naujas taškas įterpiamas didžiausio tarpo viduryje.</p>
 <div class="positions">
  {#each simulation.points as x,i}
   <div class="position">
   <label>T{i+1}, m
    <input type="text" inputmode="decimal" autocomplete="off" value={drafts[i]??format(x)} aria-invalid={invalid(i,drafts[i])}
     on:input={e=>edit(i,e.currentTarget.value)} on:blur={()=>finish(i)}/>
   </label>
   {#if simulation.points.length>2}<button type="button" class="remove" aria-label={'Pašalinti T'+(i+1)} title={'Pašalinti T'+(i+1)} on:click={()=>removePoint(i)}>×</button>{/if}
   </div>
  {/each}
 </div>
 {#if incomplete}<p class="issue" role="status">Ilgis turi būti didesnis už 0 ir neviršyti 1000 m, koordinatės – nuo −1000 iki 1000 m. Palikus lauką bus grąžinta paskutinė įvesta skaitinė reikšmė.</p>{/if}
</section>

<style>
 section{margin:.5rem 0 1rem}
 .hint,label{font-size:.8rem;color:#b9c6d3}
 .hint{margin:.6rem 0}
 .dimensions,.positions{display:grid;gap:.65rem 1rem}
 .dimensions{grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}
 .positions{grid-template-columns:repeat(auto-fit,minmax(min(100%,8rem),1fr))}
 .position{display:flex;align-items:end;gap:.25rem}
 .position label{min-width:0;flex:1}
 .point-tools{display:flex;align-items:center;flex-wrap:wrap;gap:.65rem 1rem;margin-top:.75rem}
 .point-tools strong{font-size:.9rem}
 input{display:block;width:100%;box-sizing:border-box;margin-top:.25rem}
 button{width:auto;margin:0}
 button.remove{padding:.3rem .5rem;align-self:end}
 input[aria-invalid=true]{border-color:#f4b85b}
 .issue{color:#f4b85b;font-size:.85rem}
</style>
