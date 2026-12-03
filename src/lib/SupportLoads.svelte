<script lang="ts">
 import {supportLoads,supportScopeNote} from './support-loads';
 export let load:ReturnType<typeof supportLoads>;
 export let screenSpan:{start:number;end:number}|undefined=undefined;
 export let onchange:(count:number)=>void;
 export let onoffset:(offset:0.5|1)=>void;
 const f=(n:number,d=2)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:d}).format(n);
 const markerColor=(kg:number|null,peak:number|null)=>kg!==null&&kg===peak?'#f4b85b':'#64d7c3';
 $: slings=load.slingPositions;
 $: footprint=load.manualSimulation&&screenSpan&&Number.isFinite(screenSpan.start)&&Number.isFinite(screenSpan.end)&&screenSpan.end>screenSpan.start?screenSpan:undefined;
 $: supportX=load.points.map(p=>p.x).filter(Number.isFinite);
 $: start=Math.min(0,slings[0]??0,footprint?.start??0,...supportX);
 $: end=Math.max(load.width,slings[slings.length-1]??load.width,footprint?.end??0,...supportX);
 $: xOnDrawing=(x:number)=>20+760*(x-start)/(end>start?end-start:1);
</script>

<section aria-label="Santvaros kabinimo taškų apkrovos">
 {#if load.source==='manual'&&!load.manualSimulation}
  <div class="controls">
   <label>Kabinimo taškų skaičius<select value={load.count} on:change={e=>onchange(+e.currentTarget.value)}>
    {#each [2,3,4,5,6,7,8] as n}<option value={n}>{n}</option>{/each}
   </select></label>
   <label>Kraštinių taškų atstumas nuo galų<select value={load.offset} on:change={e=>onoffset(+e.currentTarget.value as 0.5|1)}>
    <option value={0.5}>Po 0,5 m nuo abiejų galų</option><option value={1}>Po 1 m nuo abiejų galų</option>
   </select></label>
  </div>
 {/if}
 {#each load.issues as issue}<p class="issue">{issue}</p>{/each}
 {#if (load.points.length || slings.length) && load.width>0}
  <figure>
   <svg viewBox={footprint?'0 0 800 147':'0 0 800 102'} role="img" aria-label="Santvaros, viršutinių kabinimo taškų ir stropų išdėstymas">
    <line x1={xOnDrawing(0)} y1="58" x2={xOnDrawing(load.width)} y2="58" stroke="#466371" stroke-width="6"/>
    {#each load.points as point,index}
     {@const x=xOnDrawing(point.x)}
     {@const labelX=20+760*(index+0.5)/load.points.length}
     {#if Number.isFinite(x)}<g><title>{point.name} · {f(point.x,3)} m</title>
      <text x={labelX} y="19" text-anchor="middle">{index+1}</text>
      <path d={`M${labelX} 24 L${x} 47 V58`} stroke={markerColor(point.kg,load.peak)} fill="none"/>
      <circle cx={x} cy="58" r="4" fill={markerColor(point.kg,load.peak)}/>
     </g>{/if}
    {/each}
    {#each slings as position,index}
     {@const x=xOnDrawing(position)}
     {@const outside=position<0 || position>load.width}
     <g><title>S{index+1} · {f(position,3)} m{outside?' · už santvaros ribų':''}</title>
      {#if outside}
       <path d={`M${x-4} 70 l8 8 M${x+4} 70 l-8 8`} stroke="#ffaf75" stroke-width="2"/>
      {:else}
       <line x1={x} x2={x} y1="61" y2="70" stroke="#94bafa"/>
       <path d={`M${x-3.5} 70 h7 l-3.5 6 Z`} fill="#94bafa"/>
      {/if}
     </g>
    {/each}
    {#if xOnDrawing(load.width)-xOnDrawing(0)>85}
     <text x={xOnDrawing(0)} y="98">0 m</text><text x={xOnDrawing(load.width)} y="98" text-anchor="end">{f(load.width,3)} m</text>
    {:else}
     <text x={Math.max(95,Math.min(705,xOnDrawing(load.width/2)))} y="98" text-anchor="middle">Santvara 0–{f(load.width,3)} m</text>
    {/if}
    {#if footprint}
     {@const a=xOnDrawing(footprint.start)}{@const b=xOnDrawing(footprint.end)}
     <path d={`M${a} 110 v13 M${a} 116 H${b} M${b} 110 v13`} stroke="#c4aaef" stroke-width="2" fill="none"/>
     <text x={Math.max(48,Math.min(752,(a+b)/2))} y="140" text-anchor="middle">Ekranas</text>
    {/if}
   </svg>
   <figcaption>
    {#if load.points.length}<span>Viršuje · santvaros kabinimo taškai ({load.points.length})</span>{/if}
    {#if footprint}<span>Ekranas · nuo {f(footprint.start,3)} iki {f(footprint.end,3)} m.</span>{/if}
    {#if slings.length}
     <span>Apačioje · stropų vietos ({slings.length}).
      {#if slings.length===1}S1 ties {f(slings[0],3)} m.
      {:else}S1 ties {f(slings[0],3)} m, S{slings.length} ties {f(slings[slings.length-1],3)} m. Žingsnis {f(slings[1]-slings[0],3)} m.{/if}
     </span>
    {/if}
   </figcaption>
  </figure>
 {/if}
 {#if load.points.length && load.width>0}
  <div class="table-wrap"><table>
   <thead><tr><th scope="col">Nr.</th><th scope="col">Taškas</th><th scope="col">Nuo santvaros pradžios</th><th scope="col">Nuo ankstesnio taško</th><th scope="col">Statinė apkrova</th><th scope="col">Dalis</th></tr></thead>
   <tbody>{#each load.points as point,index}
    <tr class:peak={point.kg!==null&&point.kg===load.peak}>
     <td>{index+1}</td><th scope="row">{point.name}</th><td>{f(point.x,3)} m</td>
     <td>{index?f(point.x-load.points[index-1].x,3)+' m':'—'}</td>
     <td>{point.kg===null?'—':f(point.kg)+' kg'}</td><td>{load.ready?f(point.share*100)+' %':'—'}</td>
    </tr>
   {/each}</tbody>
  </table></div>
 {/if}
 {#if load.total!==null}<p class="total">Bendra modelio apkrova <strong>{f(load.total)} kg</strong></p>{/if}
 <p class="help">{load.modelNote}</p>
 <p class="help">{supportScopeNote}</p>
</section>

<style>
 section{padding:.5rem 0}
 .controls{display:flex;flex-wrap:wrap;gap:.75rem 1rem}
 label,.help,th{color:#b2c1cd;font-size:.8rem}
 select{display:block;margin-top:.3rem}
 figure,.table-wrap{background:#141b24;border:1px solid #354352;border-radius:8px;overflow-x:auto}
 figure{margin:.9rem 0 .5rem;padding:.25rem}
 figcaption{display:flex;flex-wrap:wrap;gap:.25rem 1rem;padding:.4rem .6rem;color:#b2c1cd;font-size:.78rem}
 svg{width:100%;min-width:420px;display:block}
 svg text{fill:#dce8ed;font-size:13px}
 table{width:100%;border-collapse:collapse;font-size:.85rem;font-variant-numeric:tabular-nums}
 th,td{text-align:right;padding:.5rem .65rem}
 th:first-child,td:first-child,th:nth-child(2){text-align:left}
 tbody th{color:inherit;overflow-wrap:anywhere;min-width:6rem}
 tbody tr{border-top:1px solid #354352}
 tbody td{white-space:nowrap}
 .peak td:nth-last-child(2),.issue{color:#f4b85b}
 .total{font-size:.88rem;margin:.7rem 0}.total strong{margin-left:.35rem}
</style>
