<script lang="ts">
 import type {Screen} from './project';
 import type {DrawingProject} from './drawing-project';
 import {enteredSlingWeight,type DrawingMount,type Mounting,type hangingPlan} from './mounting';
 import {mountScreen,withMountSource} from './drawing-mount';
 import type {readMountView} from './vwx-mounting';
 import {detectVwxScreens} from './vwx-screens';
 export let screen:Screen;
 export let m:Mounting;
 export let drawings:DrawingProject|undefined;
 export let view:Awaited<ReturnType<typeof readMountView>>;
 export let info:DrawingMount;
 export let plan:ReturnType<typeof hangingPlan>;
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
  onchange(withMountSource({...screen,mounting:m},source,file).mounting!);
 }
 function linkGroup(id:string){
  const g=groups.find(item=>item.id===id);
  if(!hash)return;
  const selections={...m.vwxTrusses};
  delete selections[hash];
  onchange({...m,drawingHash:hash,drawingWall:g?{layerId:g.layerId,wallIds:g.wallIds,folded:g.folded}:undefined,
   vwxTrusses:selections,drawingSlingM:undefined,drawingSlingWeight:undefined,drawingSupportCount:undefined});
 }
 function setLength(input:HTMLInputElement,key:'manualTrussM'|'customTrussKg'|'drawingSlingM'|'customSlingM'){
  if(!input.reportValidity()){
   input.value=String((key==='customSlingM'||key==='drawingSlingM'?info.sling:m[key])??'');
   return;
  }
  const value=input.value===''?undefined:input.valueAsNumber;
  if(key==='customSlingM'&&value!==undefined){
   const next={...m,customSlingKg:undefined};
   if(value===1||value===2||value===3)onchange({...next,customSlingM:undefined,slingLength:value});
   else onchange({...next,customSlingM:value});
  }else if(key==='drawingSlingM')onchange({...m,drawingHash:hash,drawingSlingM:value});
  else onchange({...m,[key]:value});
 }
 function setSlingWeight(input:HTMLInputElement){
  if(info.sling===null)return;
  if(!input.reportValidity()){input.value=String(enteredSlingWeight(m,info.sling)??'');return;}
  const kg=input.value===''?undefined:input.valueAsNumber;
  if(fromDrawing)onchange({...m,drawingHash:hash,drawingSlingWeight:kg?{metres:info.sling,kg}:undefined});
  else onchange({...m,customSlingKg:kg});
 }
 function setTruss(key:string){
  if(key==='custom')onchange({...m,customTruss:''});
  else if(key==='truss30'||key==='trussF45')onchange({...m,truss:key,customTruss:undefined,customTrussKg:undefined});
 }
 const quantities=[['slingCount','Stropų kiekis, vnt.'],['shackleCount','Šekelių kiekis, vnt.']] as const;
 function setCount(input:HTMLInputElement,key:'slingCount'|'shackleCount'){
  if(!input.reportValidity()){input.value=String(plan[key]);return;}
  const value=input.value===''?undefined:input.valueAsNumber;
  if(value===undefined)input.value=plan.supported?String(plan.attachments):'';
  if(m[key]!==value)onchange({...m,[key]:value});
 }
 function commitOnEnter(e:KeyboardEvent&{currentTarget:HTMLInputElement}){
  if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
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
    {/if}
   </dl>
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
  {#if info.shared}
   <div><small>Santvara · riggingas</small><strong>{info.run} · {info.trussName||'Tikslinti'}</strong></div>
  {:else if m.mode==='hanging'}
   <label>Santvaros tipas<select value={m.customTruss!==undefined?'custom':m.truss} on:change={e=>setTruss(e.currentTarget.value)}>
    <option value="trussF45">Global Truss F45</option><option value="truss30">Prolyte H30V</option><option value="custom">Kita santvara</option>
   </select></label>
   <label>Santvaros ilgis, m<input type="number" min="0.001" max="1000" step="any" placeholder="Pagal ekrano plotį" value={m.manualTrussM??''} on:change={e=>setLength(e.currentTarget,'manualTrussM')}/></label>
  {/if}
 </div>
 {#if m.mode==='hanging'&&!info.shared&&m.customTruss!==undefined}
  <div class="controls">
    <label>Santvaros modelis<input type="text" maxlength="100" placeholder="Pvz., Global Truss F44P" value={m.customTruss} on:change={e=>onchange({...m,customTruss:e.currentTarget.value.trim()})}/></label>
    <label>Santvaros svoris, kg/m<input type="number" min="0.001" max="1000" step="any" value={m.customTrussKg??''} on:change={e=>setLength(e.currentTarget,'customTrussKg')}/></label>
  </div>
 {/if}
{/if}
{#if info.mode==='hanging'&&!loading}
 <h3>Nuo santvaros iki ekrano</h3>
 <div class="controls">
  <div>
   <label>Stropų ilgis, m<input type="number" required={!fromDrawing} min="0.001" max="1000" step="any" placeholder="Tikslinti" value={info.sling??''} on:keydown={commitOnEnter}
    on:change={e=>setLength(e.currentTarget,fromDrawing?'drawingSlingM':'customSlingM')}/></label>
   {#if fromDrawing&&m.drawingSlingM}
    <button type="button" class="reset" on:click={()=>onchange({...m,drawingSlingM:undefined})}>↶ Grąžinti pagal brėžinį</button>
   {:else if fromDrawing&&info.sling!==null}<small>Pagal brėžinį</small>{/if}
  </div>
  {#each quantities as [key,label]}
   <div>
    <label>{label}<input type="number" inputmode="numeric" min="0" max="10000" step="1" placeholder="Tikslinti"
     value={plan.supported||m[key]!==undefined?plan[key]:''} on:change={e=>setCount(e.currentTarget,key)} on:keydown={commitOnEnter}/></label>
    {#if m[key]!==undefined}
     <button type="button" class="reset" aria-label={'Grąžinti automatinį kiekį · '+label} on:click={()=>onchange({...m,[key]:undefined})}>↶ {plan.supported?'Pagal plotį · '+plan.attachments:'Išvalyti'}</button>
    {:else if plan.supported}<small>1 vnt. kas 0,5 m</small>{/if}
   </div>
  {/each}
  {#if info.sling!==null&&![1,2,3].includes(info.sling)&&plan.slingCount}
   <label>Vieno stropo svoris, kg<input type="number" min="0.001" max="1000" step="any" placeholder="Nežinomas" value={enteredSlingWeight(m,info.sling)??''} on:keydown={commitOnEnter} on:change={e=>setSlingWeight(e.currentTarget)}/></label>
  {/if}
 </div>
 {#if fromDrawing&&info.sling===null&&plan.slingCount}
  <div class="bar">
   <small class="note">{info.slingNote||'Patikslinkite stropų ilgį.'}</small>
   {#if info.proposedSling}
    <button type="button" class="secondary" on:click={()=>onchange({...m,drawingHash:hash,drawingSlingM:info.proposedSling})}>Patvirtinti {f(info.proposedSling)} m visam ekranui</button>
   {:else}
    <button type="button" class="secondary" on:click={()=>onchange({...m,drawingHash:hash,drawingSlingM:.5})}>Naudoti 0,5 m</button>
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
 p{margin-block:.75rem}h3{margin:1rem 0 .45rem;font-size:.86rem;color:#cddbe6;font-weight:600}
 .controls strong{display:block;overflow-wrap:anywhere;font-size:.9rem;margin-top:.6rem}
 .reset{border:0;background:transparent;font-size:.79rem;padding:.2rem 0;color:#98e7d9}
 .reset:hover{text-decoration:underline}
</style>
