<script lang="ts">
 import type {Project} from './project';
 import {readVwxScene} from './drawing-files';
 import {mountingDrawingReader} from './vwx-mounting';
 import {projectTrusses,riggingColumns,riggingRows} from './rigging-summary';
 export let project:Project;
 let open=false;
 const readDrawing=mountingDrawingReader(readVwxScene);
 $: hanging=project.screens.some(s=>s.mounting?.source==='drawing'||s.mounting?.mode!=='standing');
 $: rows=open&&hanging?projectTrusses(project,readDrawing).then(trusses=>riggingRows(project,trusses)):undefined;
</script>
{#if hanging}
 <details bind:open>
  <summary>Kabinimo įranga pagal ekraną</summary>
  {#if rows}{#await rows}<p>Skaitoma komplektacija…</p>{:then entries}
   {#if entries.length}
   <div class="table-wrap"><table><thead><tr>{#each riggingColumns as label}<th scope="col">{label}</th>{/each}</tr></thead>
    <tbody>{#each entries as row}<tr><th scope="row">{row[0]}</th>{#each row.slice(1) as value}<td>{value}</td>{/each}</tr>{/each}</tbody></table></div>
   {:else}<p>Projekte nėra kabinamų ekranų.</p>{/if}
  {:catch}<p>Nepavyko nuskaityti kabinimo įrangos.</p>{/await}{/if}
 </details>
{/if}
<style>
 details{margin-top:1rem;border-top:1px solid #354352}summary{cursor:pointer;font-size:.88rem;color:#97e6d7;padding:.85rem 0 .15rem;font-weight:600}
 .table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.83rem;margin-top:.65rem;text-align:left}
 th,td{padding:.52rem .65rem;border-bottom:1px solid #34424f}thead th{font-weight:600;color:#b3c5d2}tbody th{font-weight:600}th:first-child{padding-left:0}
</style>
