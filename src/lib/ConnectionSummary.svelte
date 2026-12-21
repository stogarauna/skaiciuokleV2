<script lang="ts">
 import type {Screen} from './project';
 import type {powerPlan} from './power';
 import {stageboxPlan} from './stagebox';
 import {signalLineSummary,signalOutputs} from './signal-output';
 import {connectionSummary} from './connection-summary';

 export let screens:Screen[];
 export let powerPlans:WeakMap<Screen,ReturnType<typeof powerPlan>>;
 export let moving=false;
 const format=new Intl.NumberFormat('lt-LT');
 const columns=['Grandinės','32 A įvadai','Stagebox','UTP pagr.','UTP atsarg.','UTP iš viso'];
 const signalCache=new WeakMap<Screen,ReturnType<typeof signalLineSummary>>();
 function linesFor(screen:Screen){
  const cached=signalCache.get(screen);
  if(cached)return cached;
  const lines=signalLineSummary(signalOutputs(screen));
  signalCache.set(screen,lines);
  return lines;
 }
 // Moving a screen only changes its position. Keep its totals steady during the drag.
 let counts:ReturnType<typeof connectionSummary>;
 $: if(!moving)counts=connectionSummary(stageboxPlan(screens,powerPlans),linesFor);
 const quantity=(value:number,incomplete:boolean)=>incomplete&&!value?'—':format.format(value);
</script>

{#if counts}
 <section class="connections" aria-label="Projekto maitinimas ir signalas">
  <div class="summary-grid">
   <div>
    <small>Maitinimo grandinės</small>
    <strong>{quantity(counts.circuits,counts.powerIncomplete)}</strong>
    <span>Įvadai į ekranus</span>
   </div>
   <div>
    <small>32 A įvadai</small>
    <strong>{quantity(counts.feeds,counts.powerIncomplete)}</strong>
    <span>Nepriklausomi</span>
   </div>
   <div>
    <small>Stagebox</small>
    <strong>{quantity(counts.boxes,counts.powerIncomplete)}</strong>
    {#if counts.outlets}<span>Laisvi išvadai · {format.format(counts.freeOutlets)}/{format.format(counts.outlets)}</span>{/if}
   </div>
   <div>
    <small>UTP linijos iš viso</small>
    <strong>{quantity(counts.utp,counts.signalIncomplete)}</strong>
    {#if counts.utp || !counts.signalIncomplete}<span>{format.format(counts.main)} pagr. + {format.format(counts.backup)} atsarg.</span>{/if}
   </div>
  </div>
  {#if counts.powerIncomplete || counts.signalIncomplete}
   <p role="status">{counts.powerIncomplete && counts.signalIncomplete?'Maitinimo ir signalo planai nebaigti.':counts.powerIncomplete?'Maitinimo planas nebaigtas.':'Signalo planas nebaigtas.'} Įtrauktos tik suplanuotos jungtys.</p>
  {/if}
  <details>
   <summary>Maitinimas ir UTP pagal ekraną</summary>
   <div class="table-wrap">
    <table aria-label="Maitinimas ir UTP pagal ekraną">
     <thead><tr>
      <th scope="col">Ekranas</th>
      {#each columns as column}<th scope="col">{column}</th>{/each}
     </tr></thead>
     <tbody>
      {#each counts.rows as row (row.screen.id)}
       <tr>
        <th scope="row">{row.screen.name}</th>
        {#each [row.circuits,row.feeds,row.boxes] as value,i}
         <td data-label={columns[i]}>{quantity(value,!!row.powerIssue)}</td>
        {/each}
        {#each [row.lines.count,row.lines.backup,row.lines.total] as value,i}
         <td data-label={columns[i+3]}>{quantity(value,!row.lines.complete)}</td>
        {/each}
       </tr>
       {#if row.powerIssue || !row.lines.complete}
        <tr class="issues"><td colspan="7">
         {#if row.powerIssue}<div>Maitinimas · {row.powerIssue}</div>{/if}
         {#if !row.lines.complete}<div>UTP · Patikrinkite signalo linijas skiltyje „Komutacija“.</div>{/if}
        </td></tr>
       {/if}
      {/each}
     </tbody>
    </table>
   </div>
  </details>
 </section>
{/if}

<style>
 .connections,details{margin-top:1rem;border-top:1px solid #354352}
 .connections{container-type:inline-size;padding-top:1rem;font-variant-numeric:tabular-nums}
 .summary-grid{row-gap:0}
 .summary-grid>div{display:grid;grid-template-rows:subgrid;grid-row:span 3;padding-right:.45rem;min-width:0}
 .summary-grid>div:last-child{padding-right:0}
 strong{display:block;color:#a6e9de}
 span{display:block;margin-top:.3rem;color:#afc0d1;font-size:.75rem;line-height:1.45}
 summary{cursor:pointer;font-size:.88rem;color:#97e6d7;padding:.85rem 0 .15rem;font-weight:600}
 .table-wrap{overflow-x:auto}
 table{width:100%;border-collapse:collapse;font-size:.8rem;margin-top:.6rem;text-align:right}
 th,td{padding:.5rem .4rem;border-bottom:1px solid #34424f}
 th{font-weight:600}
 thead{color:#b3c5d2}
 th:first-child,.issues td{text-align:left;padding-left:0}
 tbody th{min-width:6rem;max-width:16rem;overflow-wrap:anywhere}
 tbody td:last-child{color:#a6e9de;font-weight:600}
 p,.issues td:last-child{font-size:.78rem;color:#ffce85;line-height:1.45;font-weight:400}
 p{margin:.75rem 0 0}
 @media(max-width:760px){.summary-grid>div:nth-child(n+3){padding-top:1rem}}
 @container(max-width:490px){
  table,tbody{display:block}
  thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem .25rem;text-align:left;padding:.6rem 0}
  tr:not(:first-child):not(.issues){border-top:1px solid #34424f}
  th,td{border:0;padding:0}
  tbody th,.issues td{grid-column:1/-1;max-width:none}
  td[data-label]::before{content:attr(data-label);display:block;font-size:.73rem;font-weight:400;color:#afc0d1;margin-bottom:.12rem}
  tr.issues{padding-top:0}
 }
</style>
