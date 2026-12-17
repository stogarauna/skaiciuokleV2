<script lang="ts">
 import {addCases,capacityKey,caseKey,panelKey,suggested,requirements,type CaseRules} from './case-needs';
 import type {Screen,Panel} from './project';
 import type {Box,Plan} from './transport';
 export let panels:Panel[],screens:Screen[],boxes:Box[],trucks:Plan[],active:number,rules:CaseRules;
 export let onchange:(p:Plan)=>void,onlink:(key:string,value:string)=>void,onsize:(key:string,n:number|null)=>void;
 $: report=requirements(screens,boxes,rules,trucks);
 $: incomplete=report.rows.some(r=>!r.needed);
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
<section>
 <header><strong>Ekranų moduliai</strong><span>Ekranai · {screens.length}</span></header>
 <div class="summary" aria-live="polite">
  <div>Projekte<b>{report.used}</b></div>
  <div>Pilnose dėžėse<b>{report.full??'—'}</b></div>
  <div class="spare">Atsargai<b>{report.spare??'—'}</b></div>
 </div>
 <div class="scroll">
  <table aria-label="Modulių poreikis ir atsarga pagal modelį">
   <thead><tr><th>Modelis</th><th>Projekte</th><th>Dėžės × talpa</th><th>Dėžėse</th><th>Atsargai</th></tr></thead>
   <tbody>
    {#each report.rows as row (row.id)}
     <tr><th scope="row">{row.panel.name}<small>{row.panel.widthM*100} × {row.panel.heightM*100} cm</small></th>
      <td>{row.count}</td>
      <td class:warn={!row.size}>{row.size?row.needed+' × '+row.size:'Trūksta talpos'}</td>
      <td>{row.full??'—'}</td><td class:spare={!!row.spare}>{row.spare??'—'}</td>
     </tr>
    {/each}
   </tbody>
  </table>
 </div>
 {#if report.unknown}<small class="warn">Nežinoma {report.unknown} modulių dėžių talpa. Įveskite ją, kad matytumėte bendrą atsargą.</small>{/if}
 <small>Atsarga skaičiuojama kiekvienam modeliui atskirai, jei visos reikalingos dėžės pilnos. Papildomos dėžės ir faktinis pakrovimas čia neįtraukti.</small>
 <details open={report.rows.some(r=>!r.size||!r.box)}>
 <summary>Projekto dėžės ir talpos</summary>
 {#each report.rows as row (row.id)}
  <div class="model">
   <div><b>{row.panel.name}</b><small>{row.panel.widthM} × {row.panel.heightM} m · {row.count} mod.</small></div>
   <label>Dėžė<select value={row.box?caseKey(row.box):''} on:change={e=>onlink(row.id,e.currentTarget.value)}>
    <option value="">Pasirinkti dėžę</option>
    {#each boxes as b}<option value={caseKey(b)}>{b.name} · {b.l} × {b.w} × {b.h} cm</option>{/each}
   </select></label>
   <label>Modulių dėžėje<input type="number" min="1" max="10000" step="1" placeholder="—" value={row.size??''}
    on:change={e=>{const el=e.currentTarget;if(!el.validity.valid)el.value=String(row.size??'');else onsize(row.key,el.value?el.valueAsNumber:null);}}></label>
   <b class:warn={!row.needed||!row.box}>{row.needed?row.needed+' dėž.'+(!row.box?' · Pasirinkite dėžę':''):row.box?'Įveskite talpą':'Trūksta dėžės'}</b>
  </div>
 {/each}
 </details>
 {#each report.needs as item}
  <small>{item.box.name} · Reikia {item.needed} · Priskirta {item.assigned}
   {#if item.missing}<span class="warn"> · Trūksta {item.missing}</span>
   {:else if item.assigned>item.needed}<span class="warn"> · Papildomai {item.assigned-item.needed}</span>{/if}
  </small>
 {/each}
 {#if report.rows.some(r=>r.needed&&!r.box)}<small class="warn">Dėžių kiekis įskaičiuotas. Kad būtų galima jas pakrauti, pasirinkite dėžę su matmenimis.</small>{/if}
 <footer><b>{incomplete?'Kol kas apskaičiuota':'Iš viso reikia'} {report.total} dėž.</b>
  <button disabled={!report.missing} on:click={assign}>Pridėti trūkstamas dėžes į Nr. {active+1} ({report.missing})</button>
 </footer>
 <small>Skaičiuojamos visiems sunkvežimiams priskirtos dėžės, įskaitant netilpusias. Kitą įrangą pridėkite ranka.</small>
 {#if message}<small class="warn">{message}</small>{/if}
 <details><summary>Visi ekranų modeliai ir dėžių talpos ({panels.length})</summary>
  {#each panels as p,i}
   {@const key=panelKey(p)}
   {@const id=rules.links[key]??suggested(p,boxes)}
   {@const selected=boxes.find(b=>caseKey(b)===id)}
   {@const capacity=capacityKey(key,selected?id:'',rules)}
   <div class="model">
    <div><b>{i+1}. {p.name}</b><small>{p.widthM*100} × {p.heightM*100} cm</small></div>
    <label>Dėžė<select value={selected?id:''} on:change={e=>onlink(key,e.currentTarget.value)}>
     <option value="">Pasirinkti dėžę</option>
     {#each boxes as b}<option value={caseKey(b)}>{b.name} · {b.l} × {b.w} × {b.h} cm</option>{/each}
    </select></label>
    <label>Modulių dėžėje<input aria-label={p.name+' – talpa'} type="number" min="1" max="10000" value={rules.sizes[capacity]??''} placeholder="—" on:change={e=>{
     const el=e.currentTarget;if(el.validity.valid)onsize(capacity,el.value?el.valueAsNumber:null);else el.value=String(rules.sizes[capacity]??'');
    }}/></label>
    <small>{selected?rules.sizes[capacity]?'Nustatyta':'Trūksta talpos':'Pasirinkite dėžę'}</small>
   </div>
  {/each}
 </details>
</section>
<style>
 .summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem}
 .summary div{display:grid;align-content:space-between;gap:.3rem;background:#101d27;padding:.8rem;border-radius:.5rem;color:#c4d6e0;font-size:.88rem}
 .summary b{font-size:clamp(1.45rem,3vw,2rem);line-height:1.15;color:white;font-variant-numeric:tabular-nums}
 .summary .spare{background:#113b39;color:#b5eee4}
 .summary .spare b,td.spare{color:#74ead1}
 .scroll{overflow-x:auto;min-width:0}
 section{grid-template-columns:minmax(0,1fr)}
 table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
 th,td{padding:.55rem .7rem;border-bottom:1px solid #334956;text-align:right;white-space:nowrap}
 th:first-child{text-align:left}
 thead th{color:#b9cddd;font-size:.82rem;font-weight:500}
 tbody th,td:last-child{font-weight:600}
 tbody th small{font-weight:400}
 @media(max-width:600px){.summary div{padding:.45rem;font-size:.76rem}.summary{gap:.25rem}th,td{padding:.4rem;font-size:.84rem}}

 summary{cursor:pointer;color:#86e1d4;padding:.5rem 0}details .model{margin-bottom:.55rem} section{display:grid;gap:.65rem;background:#172630;border:1px solid #354d5e;border-radius:.65rem;padding:1rem;margin-bottom:1rem}
 header,footer{display:flex;align-items:center;justify-content:space-between;gap:.7rem;flex-wrap:wrap}
 .model{display:grid;grid-template-columns:1fr 1.4fr 8rem 8rem;align-items:center;gap:.8rem;border-top:1px solid #334956;padding-top:.7rem}
 label,small,header span{font-size:.82rem;color:#b9cddd;display:block}
 input,select,button{box-sizing:border-box;border:1px solid #496071;border-radius:.4rem;padding:.5rem;background:#101b25;color:#eff8ff}
 input,select{width:100%;margin-top:.25rem}label{min-width:0}
 button{background:#75e0d2;color:#112630;font-weight:650;cursor:pointer}button:disabled{opacity:.55;cursor:default}
 .warn{color:#ffcd83}
 @media(max-width:850px){.model{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
</style>