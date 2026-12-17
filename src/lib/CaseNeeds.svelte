<script lang="ts">
 import {addCases,caseKey,requirements,type CaseRules} from './case-needs';
 import type {Screen} from './project';
 import type {Box,Plan} from './transport';
 export let screens:Screen[],boxes:Box[],trucks:Plan[],active:number,rules:CaseRules;
 export let onchange:(p:Plan)=>void,onlink:(key:string,value:string)=>void,onsize:(key:string,n:number|null)=>void;
 $: report=requirements(screens,boxes,rules,trucks);
 $: splitCases=report.needs.some(r=>r.shared&&r.assigned>0&&r.assigned!==r.needed);
 const cm=(m:number)=>(m*100).toLocaleString('lt-LT',{maximumFractionDigits:2});
 let message='';
 function assign(){
  const current=trucks[active];
  if(current.positions&&!confirm('Pridėjus dėžes šis transportas bus išdėstytas iš naujo. Tęsti?'))return;
  const next=addCases(current,report.needs);
  const count=(p:Plan)=>p.lines.reduce((a,l)=>a+l.qty,0);
  const added=count(next)-count(current);
  message=added<report.missing?'Pasiekta plano riba. Likusias dėžes pridėkite į kitą transportą.':'';
  if(added)onchange(next);
 }
</script>
{#if report.rows.length}
<section aria-label="Ekranų moduliai">
 <header>
  <strong>Ekranų moduliai</strong>
  <small>Ekranai · {screens.length}</small>
 </header>
 <div class="summary" aria-live="polite">
  <div>Projekte<b>{report.used}</b></div>
  <div>{report.preview?'Tilptų dėžėse':'Dėžėse'}<b>{report.full??'—'}</b></div>
  <div class="balance" class:low={report.shortage>0}>
   {#if report.unknown}
    Atsargai<b>—</b>
   {:else if report.shortage}
    Trūksta<b>{report.shortage}</b>
    {#if report.spare}<small>Kitų modelių atsargai · {report.spare}</small>{/if}
   {:else}
    {report.preview?'Liktų atsargai':'Atsargai'}<b>{report.spare??'—'}</b>
   {/if}
  </div>
 </div>
 <table aria-label="Modulių poreikis ir atsarga pagal modelį">
  <thead>
   <tr><th>Modelis</th><th>Projekte</th><th class="box">Dėžė</th><th>Mod. dėžėje</th>
    <th>Reikia dėž.</th><th>Priskirta dėž.</th><th>{report.preview?'Tilptų':'Dėžėse'}</th><th>Atsargai</th></tr>
  </thead>
  <tbody>
   {#each report.rows as row (row.id)}
    <tr>
     <th scope="row">{row.panel.name}<small>{cm(row.panel.widthM)} × {cm(row.panel.heightM)} cm</small></th>
     <td class="used" data-label="Projekte">{row.count}</td>
     <td class="box" data-label="Dėžė">
      <select aria-label={'Dėžė · '+row.panel.name} class:missing={!row.box}
       value={row.box?caseKey(row.box):''} on:change={e=>onlink(row.id,e.currentTarget.value)}>
       <option value="">Pasirinkti dėžę</option>
       {#each boxes as b}<option value={caseKey(b)}>{b.name} · {b.l} × {b.w} × {b.h} cm</option>{/each}
      </select>
     </td>
     <td class="size" data-label="Mod. dėžėje">
      <input aria-label={'Modulių dėžėje · '+row.panel.name} type="number" min="1" max="10000" step="1"
       class:missing={!row.size} placeholder="—" value={row.size??''}
       on:keydown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
       on:change={e=>{
        const el=e.currentTarget;
        if(!el.validity.valid)el.value=String(row.size??'');
        else onsize(row.key,el.value?el.valueAsNumber:null);
       }}/>
     </td>
     <td data-label="Reikia dėž.">{row.needed??'—'}</td>
     <td data-label="Priskirta dėž." class:warn={!!row.needed&&row.assigned<row.needed}>{row.assigned}</td>
     <td data-label={report.preview?'Tilptų':'Dėžėse'}>{row.full??'—'}</td>
     <td data-label="Atsargai" class:spare={!!row.spare} class:warn={!!row.shortage}>
      {row.shortage?'−'+row.shortage:row.spare??'—'}
     </td>
    </tr>
   {/each}
  </tbody>
 </table>
 <footer>
  <div>
   {#if report.rows.length>1}
    <strong>{report.unknown?'Apskaičiuota':'Reikia'} {report.total} dėž. · Priskirta {report.assigned} dėž.</strong>
   {/if}
   <small>{report.preview?'Kol dėžės nepriskirtos, rodoma, kiek modulių tilptų į reikalingas dėžes.':'Talpa skaičiuojama pagal visiems sunkvežimiams priskirtas dėžes, įskaitant netilpusias.'}</small>
  </div>
  {#if report.missing}
   <button on:click={assign}>Pridėti trūkstamas dėžes į Nr. {active+1} ({report.missing})</button>
  {/if}
 </footer>
 {#if report.unknown}<small class="warn">Trūksta duomenų apie {report.unknown} mod. Lentelėje patikslinkite pažymėtus laukus.</small>
 {:else if report.rows.some(r=>!r.box)}<small class="warn">Kad galėtumėte pridėti dėžes į transportą, pasirinkite jas lentelėje.</small>{/if}
 {#if splitCases}<small>Bendras dėžes paskirstome modeliams lentelės eilės tvarka. Papildomas priskiriame pirmajam iš tų modelių.</small>{/if}
 {#if message&&report.missing}<small class="warn">{message}</small>{/if}
</section>
{/if}
<style>
 section{display:grid;grid-template-columns:minmax(0,1fr);gap:.65rem;container-type:inline-size;background:#172630;border:1px solid #354d5e;border-radius:.65rem;padding:1rem;margin-bottom:1rem;font-variant-numeric:tabular-nums}
 header,footer{display:flex;align-items:center;justify-content:space-between;gap:.7rem;flex-wrap:wrap}
 small{display:block;color:#b9cddd;font-size:.81rem;font-weight:400}
 .summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
 .summary div{display:grid;align-content:space-between;gap:.3rem;background:#101d27;padding:.8rem;border-radius:.5rem;color:#c4d6e0;font-size:.88rem}
 .summary b{font-size:clamp(1.45rem,3vw,2rem);line-height:1.15;color:white}
 .summary .balance{background:#113b39;color:#b5eee4}
 .balance b,td.spare{color:#74ead1}
 .summary .low{background:#3b3023}
 .warn,.summary .low,.low b{color:#ffcd83}
 table{width:100%;border-collapse:collapse;font-size:.91rem}
 th,td{padding:.5rem .55rem;border-bottom:1px solid #334956;text-align:right}
 th:first-child,.box{text-align:left}
 th:first-child{width:23%;padding-left:0;overflow-wrap:anywhere}
 th:last-child,td:last-child{padding-right:0}
 thead th{color:#b9cddd;font-size:.82rem;font-weight:500;white-space:nowrap}
 tbody th,td:last-child,.used{font-weight:650}
 .box{width:28%}
 input,select{box-sizing:border-box;border:1px solid #496071;border-radius:.4rem;padding:.48rem;background:#101b25;color:#eff8ff;min-width:0}
 select{width:100%;text-overflow:ellipsis}
 input{width:5rem;text-align:center}
 .missing{border-color:#c39b60}
 footer{font-size:.87rem}
 footer strong+small{margin-top:.18rem}
 button{background:#75e0d2;color:#112630;padding:.65rem .85rem;font-weight:650;cursor:pointer}
 @container(max-width:940px){
  table,tbody{display:block}
  thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  tr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem .4rem;align-items:center;border-bottom:1px solid #334956;padding:.75rem 0}
  tr:first-child{padding-top:.2rem}
  td,th{border:0;padding:0;text-align:left}
  th:first-child,.box{width:auto;grid-column:span 3}
  td::before{content:attr(data-label);display:block;font-size:.77rem;font-weight:400;color:#b9cddd;margin-bottom:.3rem}
  input{width:100%}
 }
 @container(max-width:490px){
  .summary div{padding:.48rem;font-size:.76rem}
  .summary{gap:.3rem}
  td::before{font-size:.71rem}
  footer button{width:100%}
 }
</style>
