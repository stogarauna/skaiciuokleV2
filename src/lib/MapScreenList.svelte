<script lang="ts">
 import {afterUpdate} from 'svelte';
 import type {Screen} from './project.ts';
 import {screenPower} from './power.ts';
 import {signalLineSummary,signalOutputs} from './signal-output.ts';
 import {mapItemKey,mapItemName,type MapItem,type OutputOverview} from './map-layout.ts';
 export let overview:OutputOverview;
 export let onshow:(item:MapItem)=>void;
 export let ondrag:(event:DragEvent,id:string)=>void;
 export let onend:()=>void;
 const number=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
 // Switching OUT or selecting a part does not change the screen's routing.
 const usageCache=new WeakMap<Screen,{lines:ReturnType<typeof signalLineSummary>;watts:number|null}>();
 function screenUsage(screen:Screen){
  const cached=usageCache.get(screen);
  if(cached)return cached;
  const usage={lines:signalLineSummary(signalOutputs(screen)),watts:screenPower(screen).totalWatts};
  usageCache.set(screen,usage);
  return usage;
 }
 let filter:'all'|'page'|'pending'='all';
 let list:HTMLDivElement;
 $: ({roster,page,selectedKey}=overview);
 $: if(filter==='pending'&&!roster.pending)filter='all';
 $: groups=roster.screens.map(g=>({...g,visible:g.parts.filter(item=>
  filter==='page'?item.output===page:filter==='pending'?item.suggested:true
 )})).filter(g=>g.visible.length);

 // Follow canvas selection within the list without scrolling the whole workspace.
 let previous='';
 afterUpdate(()=>{
  const key=selectedKey+'/'+page+'/'+filter;
  if(key===previous)return;
  previous=key;
  const entry=list.querySelector<HTMLElement>('.entry[aria-pressed=true]');
  if(!entry)return;
  const area=list.getBoundingClientRect(),row=entry.getBoundingClientRect();
  if(row.top<area.top)list.scrollTop-=area.top-row.top+36;
  else if(row.bottom>area.bottom)list.scrollTop+=row.bottom-area.bottom+5;
 });
</script>

<section class="out-list" aria-label="Ekranų priskyrimas išvestims">
 <div class="filters" role="group" aria-label="Filtruoti ekranus">
  <button type="button" aria-pressed={filter==='all'} on:click={()=>filter='all'}>Visi <b>{roster.screens.length}</b></button>
  <button type="button" aria-pressed={filter==='page'} aria-label={'Tik OUT '+page} on:click={()=>filter='page'}>OUT {page}</button>
  <button type="button" aria-pressed={filter==='pending'} disabled={!roster.pending} on:click={()=>filter='pending'}>Nepriskirti <b>{roster.pending}</b></button>
 </div>
 <div class="groups" bind:this={list}>
  {#each groups as group (group.screen.id)}
   {@const {screen,parts,index,pending}=group}
   {@const split=parts.length>1}
   {@const {lines,watts}=screenUsage(screen)}
   {@const lineInfo=lines.count+' pagr. + '+lines.backup+' atsarg.'+(lines.complete?'':' · Patikrinkite linijas skiltyje „Komutacija“.')}
   {@const first=group.visible.find(p=>p.output===page)??group.visible[0]}
   <div class="wall" class:current={group.visible.some(p=>mapItemKey(p)===selectedKey&&p.output===page)}
    style:--swatch={parts[0].color} role="group" aria-label={screen.name}>
    <button type="button" class="name" title={screen.panel.name+' · '+screen.cols+' × '+screen.rows}
     draggable={!split} on:dragstart={e=>ondrag(e,mapItemKey(first))} on:dragend={onend} on:click={()=>onshow(first)}>
     <i aria-hidden="true"></i><strong>{screen.name}</strong><small>{String(index+1).padStart(2,'0')}</small>
     <span class="usage">
      <span class="utp" class:incomplete={!lines.complete} title={lineInfo}>
       <b>{lines.total||lines.complete?number.format(lines.total):'—'} UTP</b>
       {#if lines.total}<span class="breakdown">({lines.count} + {lines.backup})</span>{/if}
       {#if !lines.complete}<span aria-label="Patikrinti komutaciją" role="img">⚠</span>{/if}
      </span>
      <span class="watts" title={watts===null?'Kataloge trūksta panelės galios':'Viso ekrano galia pagal katalogą · '+number.format(watts)+' W'}>
       <b>{watts===null?'—':number.format(watts/1000)} kW</b>
      </span>
     </span>
    </button>
    {#if split}<div class="progress">Priskirta dalių <b>{parts.length-pending} / {parts.length}</b></div>{/if}
    {#each group.visible as item (mapItemKey(item))}
     {@const id=mapItemKey(item)}
     {@const issue=roster.problems.get(item)}
     {@const status=item.suggested?'Nepriskirta · Siūloma OUT '+item.output:'OUT '+item.output}
     <button type="button" draggable="true" class="entry" class:pending={item.suggested} class:here={item.output===page}
      aria-pressed={id===selectedKey&&page===item.output}
      aria-label={mapItemName(item)+' · '+status+(issue?' · '+issue:'')}
      title={mapItemName(item)+' · '+item.width+' × '+item.height+' px · '+status+' · Rodyti OUT '+item.output}
      on:click={()=>onshow(item)} on:dragstart={e=>ondrag(e,id)} on:dragend={onend}>
      <span class="details">
       {#if item.part}<span>Dalis {item.part.index+1}/{item.part.count}</span>{/if}
       {#if item.suggested}<span class="state">Nepriskirta</span>
       {:else if !item.part}<span>{item.width} × {item.height} px</span>{/if}
      </span>
      <span class="badge">{item.suggested?'Siūloma ':''}OUT {item.output}</span>
      {#if issue}<span class="warning">! {issue}</span>{/if}
     </button>
    {/each}
   </div>
  {:else}
   <p class="no-items">OUT {page} tuščias</p>
  {/each}
 </div>
</section>
<style>
 .out-list{min-width:0}
 .filters{display:flex;gap:4px;padding:3px;background:#10161f;border-radius:8px;margin-bottom:10px}
 .filters button{flex:1 1 auto;min-height:31px;padding:5px 4px;gap:4px;white-space:nowrap;color:#b1bfce;background:none;font-size:11px}
 .filters button:disabled{opacity:.63}
 .filters button[aria-pressed=true]{background:#293644;color:#fff}
 .filters b{color:#8ce5d6;font-variant-numeric:tabular-nums}
 .filters button:last-child:enabled b{color:#ffd08c}
 .groups{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;max-height:60vh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:2px}
 .wall{min-width:0;background:#1c2531;border:1px solid #334051;border-radius:8px;overflow:hidden}
 .wall.current{border-color:#559f98}
 .name,.progress{align-items:center;gap:8px;padding:9px 10px 6px}
 .name{display:grid;grid-template-columns:9px minmax(0,1fr) auto;row-gap:4px;width:100%;text-align:left;background:transparent;border-radius:0}
 .usage,.utp{display:flex;align-items:baseline;gap:4px;flex-wrap:wrap}
 .usage{grid-column:1/-1;justify-content:space-between;font-size:11px;line-height:1.35;font-variant-numeric:tabular-nums}
 .usage b,.breakdown{white-space:nowrap}
 .usage b{font-weight:650}
 .utp{color:#abd5f7}
 .breakdown{font-weight:500;color:#afc1d2}
 .watts{color:#f2d098}
 .incomplete{color:#ffb795}
 .name:hover{background:#283947}
 .name:focus-visible{outline-offset:-2px}
 .no-items{padding:10px;font-size:12px;color:#a6b6c7;text-align:center}
 .name i{width:9px;height:9px;background:var(--swatch);border-radius:3px;flex-shrink:0}
 .name strong{font-size:12px;line-height:1.35;overflow-wrap:anywhere}
 .name small,.progress b{margin-left:auto;font-size:10px;color:#a6b6c7;white-space:nowrap}
 .progress{display:flex;color:#acbdcf;font-size:10.5px;padding-top:0}
 .entry{width:100%;display:flex;flex-wrap:wrap;justify-content:space-between;text-align:left;background:transparent;color:#aec1d0;
  padding:7px 9px;border-radius:0;font-size:11px;font-weight:500;gap:4px}
 .entry+.entry,.progress+.entry{border-top:1px solid #313d4d}
 .entry.here{background:#20313a}
 .entry[aria-pressed=true]{background:#21403e;color:#e3faf6;box-shadow:inset 3px 0 #72ddc8}
 .entry:hover{background:#2b404c}
 .entry:focus-visible{outline-offset:-2px}
 .details{display:grid;gap:3px}
 .badge{font-size:11px;font-weight:700;color:#9be9d8;background:#183c37;padding:3px 6px;border:1px solid #356159;border-radius:5px;white-space:nowrap}
 .pending .badge{color:#ffdc9b;background:#382e20;border:1px dashed #997542}
 .state{color:#ffd089;font-weight:650}
 .warning{flex-basis:100%;font-size:11px;color:#ffaf98}
 @media(max-width:760px){.groups{grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));align-items:start;max-height:39vh}}
</style>
