<script lang="ts">
 import type {Screen} from './project';
 import type {DrawingProject} from './drawing-project';
 import type {DrawingMount,Mounting} from './mounting';
 import {selectedSlingLength} from './mounting';
 import {mountScreen,withMountSource} from './drawing-mount';
 import type {readMountView} from './vwx-mounting';
 import {detectVwxScreens} from './vwx-screens';
 export let screen:Screen;
 export let m:Mounting;
 export let drawings:DrawingProject|undefined;
 export let view:Awaited<ReturnType<typeof readMountView>>;
 export let info:DrawingMount;
 export let loading:boolean;
 export let onchange:(m:Mounting)=>void;
 export let ondrawings:()=>void;
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:3});
 $: fromDrawing=m.source==='drawing';
 $: sources=[...drawings?.vwxModels??[],...drawings?.files.filter(file=>file.hash===drawings?.plan)??[]];
 $: hash=m.drawingHash??view?.model?.hash??(view?.plan?drawings?.plan:undefined);
 $: scene=view?.scene;
 $: groups=scene?detectVwxScreens(scene):[];
 $: source=mountScreen(screen).vwxSource;
 $: groupId=source?JSON.stringify([source.layerId,[...source.wallIds].sort()]):'';
 $: matched=groups.find(g=>g.id===groupId);
 function changeSource(source:'manual'|'drawing',file?:string){
  onchange(withMountSource(screen,source,file).mounting!);
 }
 function linkGroup(id:string){
  const g=groups.find(item=>item.id===id);
  if(!hash)return;
  const selections={...m.vwxTrusses};
  delete selections[hash];
  onchange({...m,drawingHash:hash,drawingWall:g?{layerId:g.layerId,wallIds:g.wallIds,folded:g.folded}:undefined,
   vwxTrusses:selections,drawingSlingM:undefined});
 }
 function setLength(input:HTMLInputElement,key:'manualTrussM'|'customTrussKg'|'customSlingKg'|'drawingSlingM'|'customSlingM'){
  if(!input.reportValidity())return;
  const value=input.value===''?undefined:input.valueAsNumber;
  if(key==='customSlingM'&&value!==undefined){
   const next={...m,customSlingKg:undefined};
   if(value===1||value===2||value===3)onchange({...next,customSlingM:undefined,slingLength:value});
   else onchange({...next,customSlingM:value});
  }else if(key==='drawingSlingM')onchange({...m,drawingHash:hash,drawingSlingM:value});
  else onchange({...m,[key]:value});
 }
 function setTruss(key:string){
  if(key==='custom')onchange({...m,customTruss:''});
  else if(key==='truss30'||key==='trussF45')onchange({...m,truss:key,customTruss:undefined,customTrussKg:undefined});
 }
</script>

<div class="bar">
 <div role="group" aria-label="Kabinimo duomenų šaltinis">
  <button type="button" aria-pressed={fromDrawing} on:click={()=>changeSource('drawing')}>Iš brėžinio</button>
  <button type="button" aria-pressed={!fromDrawing} on:click={()=>changeSource('manual')}>Rankinis</button>
 </div>
 {#if fromDrawing}<button class="secondary" type="button" on:click={ondrawings}>{sources.length?'Brėžiniai':'Įkelti brėžinį'}</button>{/if}
</div>
{#if fromDrawing}
 {#if !sources.length}
  <p>Įkelkite VWX arba planą ir susiekite jį su šiuo ekranu.</p>
 {:else}
  <div class="controls">
   <label>Brėžinys<select value={hash??''} on:change={e=>changeSource('drawing',e.currentTarget.value)}>
    {#if !sources.some(file=>file.hash===hash)}<option disabled value={hash??''}>{loading?'Įkeliama…':'Pasirinkite brėžinį'}</option>{/if}
    {#each sources as file}<option value={file.hash}>{file.name}</option>{/each}
   </select></label>
   {#if groups.length}
    <label>Ekranas brėžinyje<select value={matched?.id??''} on:change={e=>linkGroup(e.currentTarget.value)}>
     <option value="" disabled={!m.drawingWall}>{m.drawingWall?'Grąžinti pradinį susiejimą':'Pasirinkite ekraną'}</option>
     {#each groups as g}<option value={g.id}>{g.name} · {g.cols} × {g.rows}</option>{/each}
    </select></label>
   {/if}
  </div>
  {#if view&&!loading}
   <dl>
    <div><dt>Montavimas</dt><dd>{info.mode==='standing'?'Statomas':info.mode==='hanging'?'Kabinamas':'Tikslinti'}</dd>
     {#if info.mode!=='unknown'}<small>{info.reason}</small>{/if}</div>
    {#if info.mode==='hanging'}
     <div><dt>Santvara</dt><dd>{info.trussName||'Tikslinti'}</dd><small>{info.run}</small></div>
     <div><dt>Stropų ilgis</dt><dd>{info.sling!==null?f(info.sling)+' m':'Tikslinti'}</dd>
      {#if m.drawingSlingM}<small>Patvirtinta ranka</small>{:else if info.sling!==null}<small>Pagal brėžinį</small>{:else if info.slingNote}<small class="note">{info.slingNote}</small>{/if}</div>
     {#if view.plan}<div><dt>Kabinimo taškai</dt><dd>{info.points}</dd></div>{/if}
    {/if}
   </dl>
   {#if info.mode==='hanging'}
    {#if info.sling===null&&info.proposedSling}
     <button type="button" class="secondary" on:click={()=>onchange({...m,drawingHash:hash,drawingSlingM:info.proposedSling})}>Patvirtinti {f(info.proposedSling)} m visam ekranui</button>
    {/if}
    <details open={info.sling===null||!!m.drawingSlingM}>
     <summary>Patikslinti stropų ilgį šiam ekranui</summary>
     <div class="bar">
      <label>Stropų ilgis, m<input type="number" step="any" min="0.001" max="1000" placeholder="Pagal brėžinį" value={m.drawingSlingM??''} on:change={e=>setLength(e.currentTarget,'drawingSlingM')}/></label>
      {#if m.drawingSlingM}<button type="button" class="secondary" on:click={()=>onchange({...m,drawingSlingM:undefined})}>Grąžinti brėžinio reikšmę</button>{/if}
     </div>
    </details>
   {/if}
   {#if scene&&!scene.ledAccessories&&!scene.objects.some(o=>o.trussModel)&&info.mode!=='standing'}
    <p>Jei brėžinį įkėlėte ankstesnėje versijoje, iš naujo įkelkite originalų VWX, kad būtų perskaityti ir kabinimo priedai.</p>
   {/if}
  {/if}
 {/if}
{:else}
 <div class="controls">
  <label>Montavimo būdas<select value={m.mode} on:change={e=>onchange({...m,source:'manual',mode:e.currentTarget.value as Mounting['mode']})}>
   <option value="hanging">Kabinamas</option><option value="standing">Statomas</option>
  </select></label>
  {#if m.mode==='hanging'}
   <label>Santvaros tipas<select value={m.customTruss!==undefined?'custom':m.truss} on:change={e=>setTruss(e.currentTarget.value)}>
    <option value="trussF45">Global Truss F45</option><option value="truss30">Prolyte H30V</option><option value="custom">Kita santvara</option>
   </select></label>
   <label>Santvaros ilgis, m<input type="number" min="0.001" max="1000" step="any" placeholder="Pagal ekrano plotį" value={m.manualTrussM??''} on:change={e=>setLength(e.currentTarget,'manualTrussM')}/></label>
   <label>Stropų ilgis, m<input type="number" required min="0.001" max="1000" step="any" value={m.customSlingM??selectedSlingLength(m)} on:change={e=>setLength(e.currentTarget,'customSlingM')}/></label>
  {/if}
 </div>
 {#if m.mode==='hanging'&&(m.customTruss!==undefined||m.customSlingM)}
  <div class="controls">
   {#if m.customTruss!==undefined}
    <label>Santvaros modelis<input type="text" maxlength="100" placeholder="Pvz., Global Truss F44P" value={m.customTruss} on:change={e=>onchange({...m,customTruss:e.currentTarget.value.trim()})}/></label>
    <label>Santvaros svoris, kg/m<input type="number" min="0.001" max="1000" step="any" value={m.customTrussKg??''} on:change={e=>setLength(e.currentTarget,'customTrussKg')}/></label>
   {/if}
   {#if m.customSlingM}
    <label>Vieno stropo svoris, kg<input type="number" min="0.001" max="1000" step="any" value={m.customSlingKg??''} on:change={e=>setLength(e.currentTarget,'customSlingKg')}/></label>
   {/if}
  </div>
 {/if}
{/if}
<style>
 .bar,.bar div{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
 .bar{justify-content:space-between;margin:.5rem 0 1rem}
 .bar div{padding:3px;border:1px solid #3c5262;border-radius:8px;background:#111922;gap:3px}
 button[aria-pressed]{font-size:.84rem;padding:.54rem .95rem;border:0;border-radius:5px}
 button[aria-pressed=false]{background:transparent;color:#cedae4}
 button[aria-pressed=true]{background:#98e7d9;color:#10242e}
 .controls,dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));gap:.65rem 1rem;margin:.75rem 0}
 label,dt,p,small{font-size:.8rem;color:#b9c6d3;margin:0;min-width:0}
 label select,label input{font-size:.86rem;margin-top:.3rem;width:100%;min-width:0}
 dd{margin:.25rem 0;font-size:1rem;font-weight:650}dd,small{overflow-wrap:anywhere}
 .note{color:#ffca7c}
 p{margin-block:.75rem}summary{cursor:pointer;color:#98e7d9;font-size:.85rem;padding:.65rem 0}
</style>
