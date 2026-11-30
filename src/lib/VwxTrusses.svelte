<script lang="ts">
 import {overhead} from './vwx-overhead';
 import MountingFront from './MountingFront.svelte';
 import type {Screen} from './project';
 export let screen:Screen;
 import {readVwxScene} from './drawing-files';
 import type {VwxDrawing} from './drawing-project';
 import type {VwxObject} from './vwx-types';
 import type {Mounting} from './mounting';
 export let model:VwxDrawing;
 export let mounting:Mounting;
 export let onchange:(m:Mounting)=>void;
 $: data=readVwxScene(model);

 function toggle(id:string,selected:string[]){
  const ids=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id];
  onchange({...mounting,vwxTrusses:{...mounting.vwxTrusses,[model.hash]:ids}});
 }
 function nominal(name:string){
  // Length suffix in centimetres for these named straight truss series.
  const modelCode=/^(?:FD44|F34)-(100|200)$/i.exec(name.trim());
  if(modelCode)return Number(modelCode[1])/100;
  const values=[...name.matchAll(/(?:^|[\s_-])(\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?=$|[\s_/-])/gi)];
  if(values.length!==1)return;
  const [,raw,unit]=values[0];
  const metres=Number(raw.replace(',','.'))/({mm:1000,cm:100,m:1}[unit.toLowerCase()]??1);
  return metres>0?metres:undefined;
 }
 function length(o:VwxObject){
  const c=o.corners;
  if(!c)return;
  // The first vertex shares local box edges with 1, 3 and 4, even after rotation.
  const edges=[1,3,4].map(i=>Math.hypot(...c[i].map((v,k)=>v-c[0][k]))).sort((a,b)=>b-a);
  return edges[0]>edges[1]*1.1?edges[0]/1000:undefined;
 }
 const fmt=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
</script>
<details open><summary>Santvaros pagal VWX · {model.name}</summary>
 {#await data}<p>Skaitomos santvaros…</p>{:then scene}
  {@const detected=overhead(scene,screen,model.settings,mounting.vwxTrusses?.[model.hash])}
  {@const manual=mounting.vwxTrusses?.[model.hash]}
  {@const selected=manual??detected.ids}
  {@const parts=scene.objects.filter(o=>o.kind==='truss').map(o=>({o,nominal:nominal(o.name),m:nominal(o.name)??length(o)}))}
  {@const chosen=parts.filter(p=>selected.includes(p.o.id))}
  <MountingFront {scene} {screen} trusses={selected} points={detected.pointIds}/>
  {#if mounting.mode==='hanging'}<p><strong>Kabinimo taškai · {detected.pointIds.length}</strong>
   {#if detected.pointIds.length<2} · Nepilna schema. Reikia bent 2 taškų. Patikrinkite šio ekrano taškus „Brėžinių“ plane iš viršaus.{/if}</p>{/if}
  {#if detected.uncovered.length}
   <p class="geometry-warning" role="status"><strong>Patikrinkite santvaros komplektaciją.</strong>
    Pasirinktuose segmentuose nerasta atramos šiems taškams: {detected.uncovered.join(', ')}.
    Patikrinkite galinius segmentus ir taškų priskyrimą.</p>
  {/if}
  {#if detected.gaps.length}<p>{detected.assigned?'Priskirtų':'Pagal padėtį siūlomų'} kabinimo taškų tarpai plane · {detected.gaps.map(g=>fmt.format(g)+' m').join(' / ')}</p>{/if}
  {#if parts.length}
   <p>{manual?'Rankinis segmentų pasirinkimas':detected.ids.length?'Pagal padėtį virš ekrano pasiūlyti segmentai':detected.linked?'Virš ekrano tinkamų segmentų neaptikta.':'Automatiniam parinkimui reikia ekrano, susieto su šio VWX modelio panelėmis.'}</p>
   {#if manual}<button on:click={()=>{const next={...mounting.vwxTrusses};delete next[model.hash];onchange({...mounting,vwxTrusses:next});}}>Grįžti prie automatinio parinkimo</button>{/if}
   <details><summary>Parinkti šio ekrano segmentus ({chosen.length} iš {parts.length})</summary>
    <div class="parts">{#each parts as {o,m,nominal:listed},i (o.id)}
     <label><input type="checkbox" checked={selected.includes(o.id)} on:change={()=>toggle(o.id,selected)}/>
      {i+1}. {o.name} · {m===undefined?'Ilgis nenustatytas':fmt.format(m)+' m ('+(listed?'pagal pavadinimą':'pagal gabaritą')+')'} · {scene.layers.find(l=>l.id===o.layerId)?.name}
      · X {fmt.format(o.position[0]/1000)} / Y {fmt.format(o.position[1]/1000)} m</label>
    {/each}</div>
   </details>
   {#if chosen.length}
    <p>{chosen.map(p=>p.m===undefined?'?':fmt.format(p.m)+' m').join(' + ')} · <strong>{chosen.some(p=>p.m===undefined)?'Bendras ilgis nenustatytas':'Iš viso '+fmt.format(chosen.reduce((sum,p)=>sum+(p.m??0),0))+' m'}</strong></p>
   {/if}
   <small>Kai pavadinime ilgis nenurodytas, tiesaus segmento ilgis įvertinamas pagal 3D gabaritą. Patikrinkite pasirinktus segmentus. Svoris ir taškų apkrovos toliau skaičiuojami pagal ekrano plotį.</small>
  {:else}<p>Šiame modelyje santvarų objektų neatpažinta.</p>{/if}
 {:catch}<p>Nepavyko nuskaityti modelio. Įkelkite VWX iš naujo „Brėžinių“ skiltyje.</p>{/await}
</details>
<style>.geometry-warning{color:#ffca7c}.parts{display:grid;gap:.35rem;max-height:18rem;overflow:auto}summary{color:#66ddc8;cursor:pointer;padding:.6rem 0}</style>
