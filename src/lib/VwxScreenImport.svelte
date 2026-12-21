<script lang="ts">
 import {vwxExportScreens} from './vwx-drawing-export';
 import type {DrawingField} from './drawing-project';
 import type {VwxPanel} from './vwx-types';
 import type {Panel,Screen} from './project';
 import type {VwxScene} from './vwx-types';
 import {alreadyImported,createVwxScreen,detectVwxScreens,initialVwxScreenSelection,matchingVwxModels,previousRiserFaces,solidPanelGrid,suggestedVwxModel,vwxScreenLayers,withRingSeam,type VwxScreenGroup} from './vwx-screens';
 import VwxRingStart from './VwxRingStart.svelte';
 export let scene:VwxScene;
 export let catalog:Panel[];
 export let screens:Screen[];
 export let oncreate:(screens:Screen[],merged?:Map<string,string>)=>void;
 let included:Record<string,boolean>={},names:Record<string,string>={},chosenModels:Record<string,string>={},message='';
 let overrides:Record<string,Record<string,string>>={};
 let starts:Record<string,number>={};
 let importPanel:HTMLDetailsElement;
 export function openScreens(){
  if(!importPanel)return false;
  importPanel.open=true;
  importPanel.scrollIntoView({block:'start'});
  importPanel.querySelector('summary')?.focus({preventScroll:true});
  return true;
 }
 $: groups=detectVwxScreens(scene);
 $: layers=vwxScreenLayers(scene,groups);
 $: models=[...new Map(groups.flatMap(g=>g.models).map(m=>[m.key,m])).values()];
 $: mapping=Object.fromEntries(models.map(m=>{
  const choice=chosenModels[m.key];
  return [m.key,choice===''||matchingVwxModels(m,catalog).some(p=>p.name===choice)?choice:suggestedVwxModel(m,catalog)];
 }));
 $: { included=initialVwxScreenSelection(layers);names=Object.fromEntries(groups.map(g=>[g.id,g.name]));overrides={};chosenModels={};starts={};message=''; }
 $: layouts=groups.map(g=>withRingSeam(g,starts[g.id]??0));
 $: oldFaces=new Map(groups.map(g=>[g.id,previousRiserFaces(g,screens)]));
 $: selectedGroups=layouts.filter(g=>included[g.id]&&!g.issue&&!alreadyImported(g,screens));
 $: pending=selectedGroups.filter(g=>!oldFaces.get(g.id)?.length);
 $: toMerge=selectedGroups.filter(g=>oldFaces.get(g.id)?.length);
 const metres=(n:number)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3}).format(n/1000);
 function selectLayer(available:VwxScreenGroup[],checked:boolean){
  included={...included,...Object.fromEntries(available.map(g=>[g.id,checked]))};
 }
 export function getExportScreens(panels:VwxPanel[],fields:DrawingField[]){
  return vwxExportScreens(panels,layouts,screens,catalog,names,mapping,overrides,fields);
 }
 function merge(){
  try{
   const ids=new Map<string,string>();
   const combined=toMerge.map(g=>{
    const parts=oldFaces.get(g.id)!, model=g.models[0];
    const choice=overrides[g.id]?.[model.key]||mapping[model.key];
    const saved=parts[0].panel;
    const common=parts.every(s=>s.panel.name===saved.name&&s.panel.widthM===saved.widthM&&s.panel.heightM===saved.heightM&&s.panel.resX===saved.resX&&s.panel.resY===saved.resY);
    if(!choice&&!common)throw Error(names[g.id]+' – parinkite bendrą pakylos panelės modelį.');
    const next=createVwxScreen(g,names[g.id],{[model.key]:choice||saved.name},choice?catalog:[saved]);
    next.id=parts[0].id;
    for(const part of parts)ids.set(part.id,next.id);
    return next;
   });
   if(combined.length)oncreate(combined,ids);
  }catch(e){message=e instanceof Error?e.message:'Nepavyko sujungti sienelių.';}
 }
 function create(){
  try{
   if(screens.length+pending.length>50)throw Error('Projektas gali turėti iki 50 ekranų. Pažymėkite mažiau ekranų.');
   const items=pending.map(g=>{
    try{return createVwxScreen(g,names[g.id],{...mapping,...overrides[g.id]},catalog);}
    catch(error){throw Error((names[g.id]||g.name)+' · '+(error instanceof Error?error.message:'Nepavyko sukurti ekrano.'));}
   });
   if(items.length){oncreate(items);message='Ekranai pridėti prie projekto.';}
  }catch(e){message=e instanceof Error?e.message:'Nepavyko sukurti ekranų.';}
 }
</script>

{#if groups.length}
 <details class="vwx-import" bind:this={importPanel}>
  <summary>Ekranai projekte <small>· {groups.length}</small></summary>
  {#if models.some(m=>m.unidentified&&!m.surface)}<p>VWX tinklelis nurodo panelių matmenis ir kiekį. Raiškai, galiai ir svoriui parinkite savo katalogo modelį.</p>{/if}
  {#if models.some(m=>m.surface)}<p>Vientisos LED sienelės rodomos pagal brėžinio matmenis. Parinkite panelės modelį, kad sukurtumėte ekraną ir apskaičiuotumėte jo raišką.</p>{/if}
  <div class="models">
   {#each models as m (m.key)}
    <label><span>{m.surface?m.name:m.unidentified?'Bendras katalogo modelis':m.name} · {metres(m.width)} × {metres(m.height)} m</span>
     <select value={mapping[m.key]} on:change={e=>chosenModels={...chosenModels,[m.key]:e.currentTarget.value}} aria-label={'Katalogo modelis: '+m.name}>
      <option value="">Pasirinkti katalogo modelį</option>
      {#each matchingVwxModels(m,catalog) as p}<option value={p.name}>{p.name}</option>{/each}
     </select>
    </label>
   {/each}
  </div>
  <div class="groups">
   {#each layers as layer (layer.id)}
    {@const available=layer.groups.filter(g=>!g.issue&&!alreadyImported(g,screens))}
    {@const selected=available.filter(g=>included[g.id]).length}
    <section class="layer" aria-label={'Sluoksnis '+layer.name}>
     <label class="layer-heading">
      <input type="checkbox" aria-label={'Pažymėti sluoksnio „'+layer.name.trim()+'“ ekranus'} disabled={!available.length}
       checked={selected>0&&selected===available.length} indeterminate={selected>0&&selected<available.length}
       on:change={e=>selectLayer(available,e.currentTarget.checked)} />
      <strong>{layer.name}</strong>
      {#if layer.nativeVisibility==='hidden'}<small>Paslėptas VWX faile</small>{/if}
     </label>
     {#each layer.groups as g (g.id)}
      {@const exists=alreadyImported(g,screens)}
      <div class="group">
       <input type="checkbox" aria-label={'Kurti '+names[g.id]} checked={!!included[g.id]&&!exists} disabled={exists||!!g.issue}
        on:change={e=>included={...included,[g.id]:e.currentTarget.checked}}/>
       <input type="text" aria-label="Ekrano pavadinimas" bind:value={names[g.id]} disabled={exists} />
       {#if g.models[0].surface}
        {@const face=g.models[0]}
        {@const selectedModel=catalog.find(p=>p.name===(overrides[g.id]?.[face.key]??mapping[face.key]))}
        {@const grid=selectedModel&&solidPanelGrid(face,selectedModel)}
        <span>{face.sectionWidths?'Išklotinė · ':''}{metres(face.width)} × {metres(face.height)} m{#if grid} · {grid.cols} × {grid.rows} panel.{/if}</span>
       {:else}<span>{g.count} panel. {#if g.cols}· {metres(g.cols*g.models[0].width)} × {metres(g.rows*g.models[0].height)} m {g.folded?'(išklotinė)':''}{/if}</span>{/if}
       {#if g.hiddenByClass}<small>VWX faile paslėpta panelių klasė</small>{/if}
       {#if !exists&&!g.issue}
        {#each g.models.filter(m=>m.unidentified) as m (m.key)}
         <label class="per-screen"><span>Šio ekrano modelis</span>
          <select value={overrides[g.id]?.[m.key]??''} aria-label={names[g.id]+' · '+m.name}
           on:change={e=>{
            const chosen={...overrides[g.id]};
            if(e.currentTarget.value)chosen[m.key]=e.currentTarget.value;else delete chosen[m.key];
            overrides={...overrides,[g.id]:chosen};
           }}>
           <option value="">{mapping[m.key]?'Bendras · '+mapping[m.key]:'Pasirinkti katalogo modelį'}</option>
           {#each matchingVwxModels(m,catalog) as p}<option value={p.name}>{p.name}</option>{/each}
          </select>
         </label>
        {/each}
       {/if}
       {#if g.issue}<span class="note">{g.issue}</span>{:else if exists}<span>Jau projekte</span>{/if}
       {#if g.ring&&!g.issue}
        {@const saved=screens.find(s=>alreadyImported(g,[s]))?.vwxSource?.ringSeam}
        <div class="ring-start">
         <VwxRingStart ring={g.ring} name={names[g.id]||g.name} column={saved??starts[g.id]??0}
          locked={exists} onpick={column=>starts={...starts,[g.id]:column}}/>
        </div>
       {/if}
      </div>
     {/each}
    </section>
   {/each}
  </div>
  <details class="coordinates">
   <summary>Ekranų gabaritų centrai 3D modelyje</summary>
   <table><thead><tr><th>Ekranas</th><th>X, m</th><th>Y, m</th><th>Z, m</th></tr></thead>
    <tbody>{#each groups as g (g.id)}<tr><th>{names[g.id]||g.name}</th>{#each g.centre as coordinate}<td>{metres(coordinate)}</td>{/each}</tr>{/each}</tbody>
   </table>
  </details>
  <button type="button" class="secondary drawing-action" on:click={create} disabled={!pending.length}>Sukurti pažymėtus ekranus{pending.length?' ('+pending.length+')':''}</button>
  {#if toMerge.length}
   <p>Sujungtos pakylos turės bendrą panelių tinklelį. Atskirų sienelių komutaciją ir „Pixel Map“ išdėstymą reikės parinkti iš naujo. Sujungimą galima atšaukti.</p>
   <button type="button" class="secondary drawing-action" on:click={merge}>Sujungti pakylų sieneles ({toMerge.length})</button>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
 </details>
{/if}

<style>
 .vwx-import{border-top:1px solid var(--line,#334150);margin-top:1rem;padding:1rem 0}
 summary{cursor:pointer;font-weight:700}
 .models,.groups{display:grid;gap:.5rem;margin:.8rem 0}
 .models{grid-template-columns:repeat(auto-fit,minmax(min(18rem,100%),1fr))}
 label{display:grid;gap:.3rem;font-size:.8rem;color:var(--muted,#adb9c4)}
 input[type="text"],select{width:100%;min-width:0}
 .layer{display:grid;gap:.4rem;padding:.5rem 0;border-top:1px solid var(--line,#334150)}
 .layer-heading{display:flex;align-items:center;gap:.6rem;width:fit-content;cursor:pointer}
 .layer-heading strong{color:var(--text,#e5eef8)}.layer small{color:var(--muted,#adb9c4)}
 .group{display:grid;grid-template-columns:auto minmax(7rem,14rem) minmax(8rem,auto) auto;align-items:center;gap:.6rem}
 .per-screen{grid-column:2/-1;max-width:26rem}.group span,p{font-size:.83rem}.note{color:#f8bd75}
 .ring-start{grid-column:2/-1;min-width:0}
 .coordinates{font-size:.82rem;margin:.6rem 0 1rem}.coordinates table{border-collapse:collapse}.coordinates th,.coordinates td{padding:.35rem .75rem;text-align:right}.coordinates th:first-child{text-align:left}
 @media(max-width:750px){.group{grid-template-columns:auto minmax(7rem,1fr)}.group span{grid-column:2}}
</style>
